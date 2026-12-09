import { ipcMain } from 'electron'
import {
  IPC,
  DEFAULT_LLM_CONFIG,
  WPROVIDER_SERVICES,
  normalizeGigachatAuthKey,
  normalizeOpenRouterApiKey,
  normalizeOpenRouterApiKeys,
  type ChatParams,
  type ChatResult,
  type PromptProgress,
  type ClaudeEffort,
  type ClaudePermissionMode,
  type CopilotPermissionMode,
  type CopilotReasoning,
  type GeminiApprovalMode,
  type GrokPermissionMode,
  type GrokReasoning,
  type CodexReasoning,
  type CodexSandbox,
  type GlmMode,
  type AntigravityModel,
  type AntigravityReasoning,
  type LlmConfig,
  type LlmProvider,
  type ListModelsResult,
  type OpenRouterApiKey,
  type WProviderService
} from '@shared/ipc'
import { getStore, type Store } from '../store'
import { LmStudioClient, LmStudioError } from '../llm/client'
import { watchPromptProgress } from '../llm/prompt-progress'
import { normalizeUnslothApiKey, normalizeUnslothBaseUrl } from '@shared/unsloth'
import { getOmnirouteBaseUrl, startOmniroute } from '../omniroute/runner'

let client: LmStudioClient | null = null
/** In-flight chat requests, keyed by the renderer-supplied request id. */
const aborters = new Map<string, AbortController>()

/** Read the new named-key setting, falling back to installations saved before
 * multiple OpenRouter keys were supported. */
function storedOpenRouterApiKeys(store: Store): OpenRouterApiKey[] {
  const raw = store.getSetting<unknown>('openrouter.apiKeys')
  const keys = normalizeOpenRouterApiKeys(raw)
  if (Array.isArray(raw)) return keys
  const legacyApiKey = normalizeOpenRouterApiKey(
    store.getSetting<string>('openrouter.apiKey') ?? DEFAULT_LLM_CONFIG.openRouterApiKey
  )
  return legacyApiKey
    ? [{ id: 'legacy', label: 'Key 1', apiKey: legacyApiKey }]
    : keys
}

function selectOpenRouterKey(
  keys: OpenRouterApiKey[],
  requestedId: string | undefined
): OpenRouterApiKey | undefined {
  return keys.find((key) => key.id === requestedId) ?? keys[0]
}

/** Use the saved key a request names; an unknown or missing id keeps the active key. */
function withOpenRouterKey(config: LlmConfig, keyId: string | undefined): LlmConfig {
  const key = keyId ? config.openRouterApiKeys.find((entry) => entry.id === keyId) : undefined
  return key ? { ...config, openRouterApiKey: key.apiKey, openRouterActiveKeyId: key.id } : config
}

function saveOpenRouterApiKeys(
  store: Store,
  keys: OpenRouterApiKey[],
  requestedId?: string
): void {
  const active = selectOpenRouterKey(keys, requestedId)
  store.setSetting('openrouter.apiKeys', keys)
  store.setSetting('openrouter.activeKeyId', active?.id ?? '')
  // Keep the old setting in sync for a safe downgrade and existing local data.
  store.setSetting('openrouter.apiKey', active?.apiKey ?? '')
}

/** Chat can arrive while the shared sidecar is still prewarming. Keep the
 * request's settings snapshot, but obtain its URL only after startup finishes.
 * Cancelling one chat must not stop startup for other chats/admin pages. */
async function readyConfig(config: LlmConfig, signal?: AbortSignal): Promise<LlmConfig> {
  if (config.provider !== 'omniroute') return config
  if (signal?.aborted) throw new LmStudioError('Request aborted', 'aborted')
  const status = await new Promise<Awaited<ReturnType<typeof startOmniroute>>>((resolve, reject) => {
    const abort = (): void => reject(new LmStudioError('Request aborted', 'aborted'))
    signal?.addEventListener('abort', abort, { once: true })
    startOmniroute().then(resolve, reject).finally(() => signal?.removeEventListener('abort', abort))
  })
  if (signal?.aborted) throw new LmStudioError('Request aborted', 'aborted')
  if (status.state !== 'ready' || !status.baseUrl) {
    throw new LmStudioError(status.error || 'OmniRoute could not start. Check its status and logs in provider settings.', 'connection')
  }
  return { ...config, omnirouteBaseUrl: status.baseUrl }
}

export function readConfig(): LlmConfig {
  const store = getStore()
  const openRouterEnabled =
    store.getSetting<boolean>('openrouter.enabled') ?? DEFAULT_LLM_CONFIG.openRouterEnabled
  const openRouterApiKeys = storedOpenRouterApiKeys(store)
  const activeOpenRouterKey = selectOpenRouterKey(
    openRouterApiKeys,
    store.getSetting<string>('openrouter.activeKeyId')
  )
  const openRouterApiKey = activeOpenRouterKey?.apiKey ?? ''
  const openRouterActiveKeyId = activeOpenRouterKey?.id ?? ''
  const savedProvider = store.getSetting<LlmProvider>('llm.provider') ?? DEFAULT_LLM_CONFIG.provider
  const provider =
    savedProvider === 'openrouter' && (!openRouterEnabled || !openRouterApiKey.trim())
      ? DEFAULT_LLM_CONFIG.provider
      : savedProvider
  const savedWProviderService = store.getSetting<WProviderService>('wprovider.service')
  return {
    provider,
    baseUrl: store.getSetting<string>('llm.baseUrl') ?? DEFAULT_LLM_CONFIG.baseUrl,
    model: store.getSetting<string>('llm.model') ?? DEFAULT_LLM_CONFIG.model,
    lmStudioReasoning: store.getSetting<LlmConfig['lmStudioReasoning']>('llm.reasoning') ?? '',
    lmStudioAutoCompact: store.getSetting<boolean>('llm.autoCompact') === true,
    ollamaBaseUrl:
      store.getSetting<string>('ollama.baseUrl') ?? DEFAULT_LLM_CONFIG.ollamaBaseUrl,
    ollamaModel: store.getSetting<string>('ollama.model') ?? DEFAULT_LLM_CONFIG.ollamaModel,
    unslothBaseUrl: store.getSetting<string>('unsloth.baseUrl') ?? DEFAULT_LLM_CONFIG.unslothBaseUrl,
    unslothApiKey: normalizeUnslothApiKey(store.getSetting<string>('unsloth.apiKey') ?? ''),
    unslothModel: store.getSetting<string>('unsloth.model') ?? DEFAULT_LLM_CONFIG.unslothModel,
    openRouterEnabled,
    openRouterApiKey,
    openRouterApiKeys,
    openRouterActiveKeyId,
    openRouterModel:
      store.getSetting<string>('openrouter.model') ?? DEFAULT_LLM_CONFIG.openRouterModel,
    openRouterFreeOnly:
      store.getSetting<boolean>('openrouter.freeOnly') ?? DEFAULT_LLM_CONFIG.openRouterFreeOnly,
    antlingApiKey: normalizeOpenRouterApiKey(
      store.getSetting<string>('antling.apiKey') ?? DEFAULT_LLM_CONFIG.antlingApiKey
    ),
    antlingModel:
      store.getSetting<string>('antling.model')?.trim() || DEFAULT_LLM_CONFIG.antlingModel,
    antlingReasoning:
      store.getSetting<LlmConfig['antlingReasoning']>('antling.reasoning') ?? DEFAULT_LLM_CONFIG.antlingReasoning,
    antlingTemperature:
      store.getSetting<LlmConfig['antlingTemperature']>('antling.temperature') ?? DEFAULT_LLM_CONFIG.antlingTemperature,
    gigachatClientId:
      store.getSetting<string>('gigachat.clientId') ?? DEFAULT_LLM_CONFIG.gigachatClientId,
    gigachatScope: store.getSetting<string>('gigachat.scope') ?? DEFAULT_LLM_CONFIG.gigachatScope,
    gigachatAuthKey: normalizeGigachatAuthKey(
      store.getSetting<string>('gigachat.authKey') ?? DEFAULT_LLM_CONFIG.gigachatAuthKey
    ),
    gigachatModel: store.getSetting<string>('gigachat.model') ?? DEFAULT_LLM_CONFIG.gigachatModel,
    gigachatReasoning:
      store.getSetting<LlmConfig['gigachatReasoning']>('gigachat.reasoning') ?? '',
    codexPath: store.getSetting<string>('codex.path') ?? DEFAULT_LLM_CONFIG.codexPath,
    codexModel: store.getSetting<string>('codex.model') ?? DEFAULT_LLM_CONFIG.codexModel,
    codexSandbox: store.getSetting<CodexSandbox>('codex.sandbox') ?? DEFAULT_LLM_CONFIG.codexSandbox,
    codexReasoning:
      store.getSetting<CodexReasoning | ''>('codex.reasoning') ?? DEFAULT_LLM_CONFIG.codexReasoning,
    copilotPath: store.getSetting<string>('copilot.path') ?? DEFAULT_LLM_CONFIG.copilotPath,
    copilotModel: store.getSetting<string>('copilot.model') ?? DEFAULT_LLM_CONFIG.copilotModel,
    copilotPermission:
      store.getSetting<CopilotPermissionMode>('copilot.permission') ?? DEFAULT_LLM_CONFIG.copilotPermission,
    copilotReasoning:
      store.getSetting<CopilotReasoning | ''>('copilot.reasoning') ?? DEFAULT_LLM_CONFIG.copilotReasoning,
    claudePath: store.getSetting<string>('claude.path') ?? DEFAULT_LLM_CONFIG.claudePath,
    claudeModel: store.getSetting<string>('claude.model') ?? DEFAULT_LLM_CONFIG.claudeModel,
    claudePermission:
      store.getSetting<ClaudePermissionMode>('claude.permission') ?? DEFAULT_LLM_CONFIG.claudePermission,
    claudeEffort:
      store.getSetting<ClaudeEffort | ''>('claude.effort') ?? DEFAULT_LLM_CONFIG.claudeEffort,
    claudeThinking:
      store.getSetting<boolean>('claude.thinking') ?? DEFAULT_LLM_CONFIG.claudeThinking,
    geminiPath: store.getSetting<string>('gemini.path') ?? DEFAULT_LLM_CONFIG.geminiPath,
    geminiModel: store.getSetting<string>('gemini.model') ?? DEFAULT_LLM_CONFIG.geminiModel,
    geminiPermission:
      store.getSetting<GeminiApprovalMode>('gemini.permission') ?? DEFAULT_LLM_CONFIG.geminiPermission,
    grokPath: store.getSetting<string>('grok.path') ?? DEFAULT_LLM_CONFIG.grokPath,
    grokModel: store.getSetting<string>('grok.model') ?? DEFAULT_LLM_CONFIG.grokModel,
    grokPermission:
      store.getSetting<GrokPermissionMode>('grok.permission') ?? DEFAULT_LLM_CONFIG.grokPermission,
    grokReasoning:
      store.getSetting<GrokReasoning | ''>('grok.reasoning') ?? DEFAULT_LLM_CONFIG.grokReasoning,
    glmPath: store.getSetting<string>('glm.path') ?? DEFAULT_LLM_CONFIG.glmPath,
    glmMode: store.getSetting<GlmMode>('glm.mode') ?? DEFAULT_LLM_CONFIG.glmMode,
    antigravityPath:
      store.getSetting<string>('antigravity.path') ?? DEFAULT_LLM_CONFIG.antigravityPath,
    antigravityModel:
      store.getSetting<AntigravityModel>('antigravity.model') ?? DEFAULT_LLM_CONFIG.antigravityModel,
    antigravityReasoning:
      store.getSetting<AntigravityReasoning>('antigravity.reasoning') ?? DEFAULT_LLM_CONFIG.antigravityReasoning,
    wproviderService:
      savedWProviderService && WPROVIDER_SERVICES.includes(savedWProviderService)
        ? savedWProviderService
        : DEFAULT_LLM_CONFIG.wproviderService,
    omnirouteModel:
      store.getSetting<string>('omniroute.model') ?? DEFAULT_LLM_CONFIG.omnirouteModel,
    // Runtime-only: never persist a stale port/base URL.
    omnirouteBaseUrl: getOmnirouteBaseUrl()
  }
}

function getClient(): LmStudioClient {
  const config = readConfig()
  if (!client) client = new LmStudioClient(config)
  else client.update(config)
  return client
}

function errorMessage(err: unknown): string {
  if (err instanceof LmStudioError) return err.message
  return err instanceof Error ? err.message : String(err)
}

export function registerLlmHandlers(): void {
  ipcMain.handle(IPC.llm.config, (): LlmConfig => readConfig())

  ipcMain.handle(IPC.llm.setConfig, (_e, patch: Partial<LlmConfig>) => {
    const store = getStore()
    // Validate before writing any part of the connection settings.
    const unslothBaseUrl = typeof patch.unslothBaseUrl === 'string' ? normalizeUnslothBaseUrl(patch.unslothBaseUrl) : undefined
    if (typeof patch.provider === 'string') {
      store.setSetting('llm.provider', patch.provider)
      if (patch.provider === 'omniroute') {
        void startOmniroute().catch(() => {
          /* the sidecar status carries the failure */
        })
      }
    }
    if (typeof patch.baseUrl === 'string') store.setSetting('llm.baseUrl', patch.baseUrl.trim())
    if (typeof patch.model === 'string') store.setSetting('llm.model', patch.model)
    if (typeof patch.lmStudioAutoCompact === 'boolean') store.setSetting('llm.autoCompact', patch.lmStudioAutoCompact)
    if (typeof patch.lmStudioReasoning === 'string' && ['', 'off', 'on', 'minimal', 'low', 'medium', 'high', 'xhigh'].includes(patch.lmStudioReasoning)) {
      store.setSetting('llm.reasoning', patch.lmStudioReasoning)
    }
    if (typeof patch.ollamaBaseUrl === 'string') {
      store.setSetting('ollama.baseUrl', patch.ollamaBaseUrl.trim())
    }
    if (typeof patch.ollamaModel === 'string') store.setSetting('ollama.model', patch.ollamaModel.trim())
    if (unslothBaseUrl !== undefined) store.setSetting('unsloth.baseUrl', unslothBaseUrl)
    if (typeof patch.unslothApiKey === 'string') store.setSetting('unsloth.apiKey', normalizeUnslothApiKey(patch.unslothApiKey))
    if (typeof patch.unslothModel === 'string') store.setSetting('unsloth.model', patch.unslothModel.trim())
    if (typeof patch.openRouterEnabled === 'boolean') {
      store.setSetting('openrouter.enabled', patch.openRouterEnabled)
    }
    if (patch.openRouterApiKeys !== undefined) {
      const keys = normalizeOpenRouterApiKeys(patch.openRouterApiKeys)
      const requestedId = typeof patch.openRouterActiveKeyId === 'string'
        ? patch.openRouterActiveKeyId
        : store.getSetting<string>('openrouter.activeKeyId')
      saveOpenRouterApiKeys(store, keys, requestedId)
    } else if (typeof patch.openRouterApiKey === 'string') {
      // Compatibility for callers that still save one unlabelled key.
      const apiKey = normalizeOpenRouterApiKey(patch.openRouterApiKey)
      const keys = storedOpenRouterApiKeys(store)
      const active = selectOpenRouterKey(keys, store.getSetting<string>('openrouter.activeKeyId'))
      const next = apiKey
        ? active
          ? keys.map((key) => key.id === active.id ? { ...key, apiKey } : key)
          : [{ id: 'legacy', label: 'Key 1', apiKey }]
        : active
          ? keys.filter((key) => key.id !== active.id)
          : keys
      saveOpenRouterApiKeys(store, next, active?.id)
    } else if (typeof patch.openRouterActiveKeyId === 'string') {
      saveOpenRouterApiKeys(
        store,
        storedOpenRouterApiKeys(store),
        patch.openRouterActiveKeyId
      )
    }
    if (typeof patch.openRouterFreeOnly === 'boolean') {
      store.setSetting('openrouter.freeOnly', patch.openRouterFreeOnly)
    }
    if (typeof patch.openRouterModel === 'string') {
      store.setSetting('openrouter.model', patch.openRouterModel.trim())
    }
    if (typeof patch.antlingApiKey === 'string') {
      store.setSetting('antling.apiKey', normalizeOpenRouterApiKey(patch.antlingApiKey))
    }
    if (typeof patch.antlingModel === 'string') {
      store.setSetting('antling.model', patch.antlingModel.trim() || DEFAULT_LLM_CONFIG.antlingModel)
    }
    if (typeof patch.antlingReasoning === 'string' && ['', 'off', 'on'].includes(patch.antlingReasoning)) {
      store.setSetting('antling.reasoning', patch.antlingReasoning)
    }
    if (patch.antlingTemperature === null || (typeof patch.antlingTemperature === 'number' &&
        Number.isFinite(patch.antlingTemperature) && patch.antlingTemperature >= 0 && patch.antlingTemperature <= 1)) {
      store.setSetting('antling.temperature', patch.antlingTemperature)
    }
    if (typeof patch.gigachatClientId === 'string') {
      store.setSetting('gigachat.clientId', patch.gigachatClientId.trim())
    }
    if (typeof patch.gigachatScope === 'string') {
      store.setSetting('gigachat.scope', patch.gigachatScope.trim())
    }
    if (typeof patch.gigachatAuthKey === 'string') {
      store.setSetting('gigachat.authKey', normalizeGigachatAuthKey(patch.gigachatAuthKey))
    }
    if (typeof patch.gigachatModel === 'string') {
      store.setSetting('gigachat.model', patch.gigachatModel.trim())
    }
    if (typeof patch.gigachatReasoning === 'string' && ['', 'low', 'medium', 'high'].includes(patch.gigachatReasoning)) {
      store.setSetting('gigachat.reasoning', patch.gigachatReasoning)
    }
    if (typeof patch.codexPath === 'string') store.setSetting('codex.path', patch.codexPath.trim())
    if (typeof patch.codexModel === 'string') store.setSetting('codex.model', patch.codexModel.trim())
    if (typeof patch.codexSandbox === 'string') store.setSetting('codex.sandbox', patch.codexSandbox)
    if (typeof patch.codexReasoning === 'string') store.setSetting('codex.reasoning', patch.codexReasoning)
    if (typeof patch.copilotPath === 'string') store.setSetting('copilot.path', patch.copilotPath.trim())
    if (typeof patch.copilotModel === 'string') store.setSetting('copilot.model', patch.copilotModel.trim())
    if (typeof patch.copilotPermission === 'string') store.setSetting('copilot.permission', patch.copilotPermission)
    if (typeof patch.copilotReasoning === 'string') store.setSetting('copilot.reasoning', patch.copilotReasoning)
    if (typeof patch.claudePath === 'string') store.setSetting('claude.path', patch.claudePath.trim())
    if (typeof patch.claudeModel === 'string') store.setSetting('claude.model', patch.claudeModel.trim())
    if (typeof patch.claudePermission === 'string') store.setSetting('claude.permission', patch.claudePermission)
    if (typeof patch.claudeEffort === 'string') store.setSetting('claude.effort', patch.claudeEffort)
    if (typeof patch.claudeThinking === 'boolean') store.setSetting('claude.thinking', patch.claudeThinking)
    if (typeof patch.geminiPath === 'string') store.setSetting('gemini.path', patch.geminiPath.trim())
    if (typeof patch.geminiModel === 'string') store.setSetting('gemini.model', patch.geminiModel.trim())
    if (typeof patch.geminiPermission === 'string') store.setSetting('gemini.permission', patch.geminiPermission)
    if (typeof patch.grokPath === 'string') store.setSetting('grok.path', patch.grokPath.trim())
    if (typeof patch.grokModel === 'string') store.setSetting('grok.model', patch.grokModel.trim())
    if (typeof patch.grokPermission === 'string') store.setSetting('grok.permission', patch.grokPermission)
    if (typeof patch.grokReasoning === 'string') store.setSetting('grok.reasoning', patch.grokReasoning)
    if (typeof patch.glmPath === 'string') store.setSetting('glm.path', patch.glmPath.trim())
    if (typeof patch.glmMode === 'string') store.setSetting('glm.mode', patch.glmMode)
    if (typeof patch.antigravityPath === 'string') store.setSetting('antigravity.path', patch.antigravityPath.trim())
    if (typeof patch.antigravityModel === 'string') store.setSetting('antigravity.model', patch.antigravityModel)
    if (patch.antigravityReasoning && ['low', 'medium', 'high'].includes(patch.antigravityReasoning)) store.setSetting('antigravity.reasoning', patch.antigravityReasoning)
    if (typeof patch.wproviderService === 'string' && WPROVIDER_SERVICES.includes(patch.wproviderService)) {
      store.setSetting('wprovider.service', patch.wproviderService)
    }
    if (typeof patch.omnirouteModel === 'string') {
      store.setSetting('omniroute.model', patch.omnirouteModel.trim())
    }
    getClient() // refresh the cached client with the new config
  })

  ipcMain.handle(IPC.llm.listModels, async (_event, provider?: LlmProvider): Promise<ListModelsResult> => {
    try {
      if (provider && !['lmstudio', 'ollama', 'unsloth', 'openrouter', 'antling', 'omniroute', 'gigachat'].includes(provider)) throw new Error('Unsupported model provider')
      const config = readConfig()
      const selectedProvider = provider ?? config.provider
      const probe = new LmStudioClient(await readyConfig({ ...config, provider: selectedProvider }))
      const models = await probe.listModels(AbortSignal.timeout(15_000))
      return { ok: true, models, source: selectedProvider === 'antling' ? 'preset' : 'api' }
    } catch (err) {
      return { ok: false, error: errorMessage(err) }
    }
  })

  // Probe LM Studio specifically (provider forced) so the renderer can tell
  // whether the local server is up even while another backend is active. Uses a
  // throwaway client and a short timeout so a down server fails fast.
  ipcMain.handle(IPC.llm.checkLmStudio, async (): Promise<boolean> => {
    const probe = new LmStudioClient({ ...readConfig(), provider: 'lmstudio' })
    try {
      await probe.listModels(AbortSignal.timeout(2500))
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle(IPC.llm.contextLength, (_e, model: string): Promise<number | null> =>
    new LmStudioClient({ ...readConfig(), provider: 'lmstudio' }).contextLength(model, AbortSignal.timeout(2500)))

  ipcMain.handle(IPC.llm.modelInfo, (_e, model: string) =>
    new LmStudioClient({ ...readConfig(), provider: 'lmstudio' }).modelInfo(model, AbortSignal.timeout(2500)))

  // Same probe for the local Ollama server.
  ipcMain.handle(IPC.llm.checkOllama, async (): Promise<boolean> => {
    const probe = new LmStudioClient({ ...readConfig(), provider: 'ollama' })
    try {
      await probe.listModels(AbortSignal.timeout(2500))
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle(
    IPC.llm.chat,
    async (e, id: string, params: ChatParams): Promise<ChatResult> => {
      const controller = new AbortController()
      aborters.set(id, controller)
      let content = ''
      let thinking = ''
      let thinkingStartedAt: number | undefined
      let thinkingMs = 0
      let pendingContent = ''
      let pendingThinking = false
      let pendingProgress: PromptProgress | null | undefined
      let progressActive = false
      let stopProgress = (): void => {}
      let chunkTimer: NodeJS.Timeout | undefined
      const flushChunks = (): void => {
        if (chunkTimer) clearTimeout(chunkTimer)
        chunkTimer = undefined
        if (!e.sender.isDestroyed() && (pendingContent || pendingThinking || pendingProgress !== undefined)) {
          e.sender.send(IPC.llm.chunk, { id, delta: pendingContent, ...(pendingThinking ? { thinking } : {}),
            ...(pendingProgress !== undefined ? { promptProgress: pendingProgress } : {}) })
        }
        pendingContent = ''
        pendingThinking = false
        pendingProgress = undefined
      }
      const scheduleChunks = (): void => {
        // Full reasoning snapshots on every token can flood Electron's IPC
        // queue. Coalesce display updates while retaining all generated text.
        chunkTimer ??= setTimeout(flushChunks, 100)
      }
      const finishProgress = (): void => {
        if (!progressActive) return
        progressActive = false
        stopProgress()
        pendingProgress = null
        scheduleChunks()
      }
      const ownerDestroyed = (): void => { controller.abort() }
      e.sender.once('destroyed', ownerDestroyed)
      try {
        // Iterate manually so we can read the generator's *return* value, which
        // carries the assembled native tool calls + finish reason.
        // Keep URL, credentials and provider fixed for the whole request even
        // if settings change while it is streaming or negotiating tool support.
        const config = readConfig()
        const provider = params.provider ?? config.provider
        if (provider === 'lmstudio') {
          progressActive = true
          pendingProgress = { phase: 'waiting' }
          scheduleChunks()
          stopProgress = await watchPromptProgress(config.baseUrl, params.model || config.model, params.messages.length,
            controller.signal, progress => {
              if (!progressActive || controller.signal.aborted) return
              pendingProgress = progress
              scheduleChunks()
            })
        }
        // A chat keeps the OpenRouter key it started with, even if another chat
        // selects a different key while this one is still working.
        const keyedConfig = provider === 'openrouter' ? withOpenRouterKey(config, params.openRouterKeyId) : config
        const requestConfig = await readyConfig({ ...keyedConfig, provider }, controller.signal)
        const gen = new LmStudioClient(requestConfig).streamChat(params, controller.signal, (delta) => {
          finishProgress()
          thinkingStartedAt ??= Date.now()
          thinkingMs = Date.now() - thinkingStartedAt
          thinking += delta
          pendingThinking = true
          scheduleChunks()
        })
        for (;;) {
          const { value, done } = await gen.next()
          if (done) {
            const contentFiltered = provider === 'antling' && value.finishReason === 'content_filter'
            return {
              ok: !contentFiltered,
              ...(contentFiltered ? { error: 'Ant Ling blocked this response with its content filter (content_filter). Contact Ant Ling support if an ordinary request is blocked.' } : {}),
              content,
              toolCalls: value.toolCalls,
              finishReason: value.finishReason,
              usage: value.usage,
              thinking: value.thinking,
              thinkingMs: value.thinkingMs
            }
          }
          finishProgress()
          content += value
          pendingContent += value
          scheduleChunks()
        }
      } catch (err) {
        if (err instanceof LmStudioError && err.kind === 'aborted') {
          return { ok: true, content, thinking, thinkingMs, aborted: true }
        }
        return { ok: false, content, thinking, thinkingMs, error: errorMessage(err) }
      } finally {
        finishProgress()
        stopProgress()
        flushChunks()
        e.sender.removeListener('destroyed', ownerDestroyed)
        aborters.delete(id)
      }
    }
  )

  ipcMain.handle(IPC.llm.abort, (_e, id: string) => {
    aborters.get(id)?.abort()
  })
}
