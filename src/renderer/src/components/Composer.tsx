import { useEffect, useRef, useState, type DragEvent, type JSX, type KeyboardEvent } from 'react'
import { Icon } from './Icon'
import { FileIcon } from './FileIcon'
import { ProviderSelect, type ProviderSelectOption } from './ProviderSelect'
import { OmniModelPicker } from './OmniModelPicker'
import { LmStudioControls } from './LmStudioControls'
import { GigachatControls } from './GigachatControls'
import { AntLingControls } from './AntLingControls'
import { useApp, type AgentMode, type AppLanguage } from '@/state/store'
import { api } from '@/lib/api'
import { tr, type TranslationKey } from '@/language'
import type { ComputerSupport } from '@shared/computer'
import {
  DEFAULT_LLM_CONFIG,
  WPROVIDER_SERVICE_INFO,
  WPROVIDER_SERVICES,
  isOpenRouterFreeModel,
  isSshCapableProvider,
  CODEX_REASONING_LEVELS,
  COPILOT_PERMISSION_MODES,
  COPILOT_REASONING_LEVELS,
  CLAUDE_EFFORT_LEVELS,
  CLAUDE_MODEL_LABEL,
  CLAUDE_MODEL_PRESETS,
  CLAUDE_PERMISSION_MODES,
  GEMINI_APPROVAL_MODES,
  GROK_PERMISSION_MODES,
  GROK_REASONING_LEVELS,
  GLM_MODES,
  GIGACHAT_MODELS,
  ANT_LING_MODELS,
  type LlmProvider,
  type CodexReasoning,
  type CodexSandbox,
  type CopilotPermissionMode,
  type CopilotReasoning,
  type ClaudeEffort,
  type ClaudePermissionMode,
  type GeminiApprovalMode,
  type GrokPermissionMode,
  type GrokReasoning,
  type GlmMode,
  type AntigravityModel,
  type AntigravityReasoning,
  antigravityReasoningLevels,
  type AttachmentFile,
  type WProviderService
} from '@shared/ipc'

export const MODE_LABEL_KEY: Record<AgentMode, TranslationKey> = {
  ask: 'composer.mode.ask',
  auto: 'composer.mode.auto'
}

/** Short access labels for the Codex sandbox selector in the composer. */
export const SANDBOX_SHORT: Record<CodexSandbox, string> = {
  'read-only': 'Restricted',
  'workspace-write': 'Auto (sandboxed)',
  'danger-full-access': 'Full access'
}
export const SANDBOX_SHORT_KEY: Record<CodexSandbox, TranslationKey> = {
  'read-only': 'composer.sandbox.restricted',
  'workspace-write': 'composer.sandbox.auto',
  'danger-full-access': 'composer.permission.fullAccess'
}

/** Short access labels for the Claude permission-mode selector. */
export const PERMISSION_SHORT: Record<ClaudePermissionMode, string> = {
  plan: 'Plan only',
  default: 'Ask',
  acceptEdits: 'Auto-edit',
  bypassPermissions: 'Full access'
}
export const PERMISSION_SHORT_KEY: Record<ClaudePermissionMode, TranslationKey> = {
  plan: 'composer.permission.claude.planMode',
  default: 'composer.permission.claude.manual',
  acceptEdits: 'composer.permission.claude.editAuto',
  bypassPermissions: 'composer.permission.claude.auto'
}

/** Short access labels for the GLM / ZCode permission-mode selector. */
export const GLM_MODE_SHORT: Record<GlmMode, string> = {
  plan: 'Plan only',
  build: 'Build',
  edit: 'Auto-edit',
  yolo: 'Full access'
}
export const GLM_MODE_SHORT_KEY: Record<GlmMode, TranslationKey> = {
  plan: 'composer.permission.planOnly',
  build: 'composer.permission.build',
  edit: 'composer.permission.autoEdit',
  yolo: 'composer.permission.fullAccess'
}

/** Short access labels for the GitHub Copilot CLI permission selector. */
export const COPILOT_PERMISSION_SHORT: Record<CopilotPermissionMode, string> = {
  plan: 'Plan only',
  workspace: 'Workspace',
  full: 'Full access'
}
export const COPILOT_PERMISSION_SHORT_KEY: Record<CopilotPermissionMode, TranslationKey> = {
  plan: 'composer.permission.planOnly',
  workspace: 'composer.permission.workspace',
  full: 'composer.permission.fullAccess'
}

/** Short access labels for the Gemini CLI approval selector. */
export const GEMINI_PERMISSION_SHORT: Record<GeminiApprovalMode, string> = {
  plan: 'Plan only',
  default: 'Ask',
  auto_edit: 'Auto-edit',
  yolo: 'Full access'
}
export const GEMINI_PERMISSION_SHORT_KEY: Record<GeminiApprovalMode, TranslationKey> = {
  plan: 'composer.permission.planOnly',
  default: 'composer.permission.ask',
  auto_edit: 'composer.permission.autoEdit',
  yolo: 'composer.permission.fullAccess'
}

/** Short access labels for the Grok Build CLI permission selector. */
export const GROK_PERMISSION_SHORT: Record<GrokPermissionMode, string> = {
  plan: 'Plan only',
  default: 'Ask',
  acceptEdits: 'Auto-edit',
  auto: 'Auto',
  dontAsk: "Don't ask",
  bypassPermissions: 'Full access'
}
export const GROK_PERMISSION_SHORT_KEY: Record<GrokPermissionMode, TranslationKey> = {
  plan: 'composer.permission.planOnly',
  default: 'composer.permission.ask',
  acceptEdits: 'composer.permission.autoEdit',
  auto: 'composer.permission.auto',
  dontAsk: 'composer.permission.dontAsk',
  bypassPermissions: 'composer.permission.fullAccess'
}

/**
 * Suggested Codex models, checked against https://learn.chatgpt.com/docs/models
 * on 2026-11-11. GPT-6 Sol remains available as a previous-generation option.
 * An empty value uses Codex's own config.toml; any valid id can still be entered
 * in connection settings. Availability depends on the account and CLI version.
 */
export const CODEX_MODEL_PRESETS = [
  'gpt-6.1-sol',
  'gpt-6-astra',
  'gpt-6.1-terra',
  'gpt-6-luna',
  'gpt-6-sol'
]

export const COPILOT_MODEL_PRESETS = [
  'auto',
  'claude-sonnet-4.6',
  'gpt-5.4',
  'claude-haiku-4.5',
  'gpt-5.3-codex',
  'gemini-3.1-pro-preview'
]

export const GEMINI_MODEL_PRESETS = [
  'gemini-3-pro-preview',
  'gemini-3-flash-preview',
  'gemini-2.5-pro',
  'gemini-2.5-flash'
]

export const GROK_MODEL_PRESETS = ['grok-4.5']

export const REASONING_LABEL: Record<CodexReasoning, string> = {
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Very high'
}
export const REASONING_LABEL_KEY: Record<CodexReasoning, TranslationKey> = {
  minimal: 'composer.reasoning.minimal',
  low: 'composer.reasoning.low',
  medium: 'composer.reasoning.medium',
  high: 'composer.reasoning.high',
  xhigh: 'composer.reasoning.veryHigh'
}

export const COPILOT_REASONING_LABEL: Record<CopilotReasoning, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Very high',
  max: 'Max'
}
export const COPILOT_REASONING_LABEL_KEY: Record<CopilotReasoning, TranslationKey> = {
  low: 'composer.reasoning.low',
  medium: 'composer.reasoning.medium',
  high: 'composer.reasoning.high',
  xhigh: 'composer.reasoning.veryHigh',
  max: 'composer.reasoning.max'
}

/** Claude's `--effort` shares Copilot's level names, so the labels are reused. */
export const CLAUDE_EFFORT_LABEL_KEY: Record<ClaudeEffort, TranslationKey> =
  COPILOT_REASONING_LABEL_KEY

/** Grok's reasoning effort uses low/medium/high — reuse the shared vocabulary. */
export const GROK_REASONING_LABEL_KEY: Record<GrokReasoning, TranslationKey> = {
  low: 'composer.reasoning.low',
  medium: 'composer.reasoning.medium',
  high: 'composer.reasoning.high'
}

export function openRouterModelOptions(models: string[], selectedModel: string): string[] {
  const seen = new Set<string>()
  return [selectedModel, DEFAULT_LLM_CONFIG.openRouterModel, ...models]
    .map((m) => m.trim())
    .filter((m) => {
      if (!m || seen.has(m)) return false
      seen.add(m)
      return true
    })
}

export { isOpenRouterFreeModel }

/** Free models come first (router, then by name); the rest keep the API order. */
export function openRouterModelGroups(options: string[]): { free: string[]; other: string[] } {
  const free = options.filter(isOpenRouterFreeModel)
    .sort((a, b) => (a === 'openrouter/free' ? -1 : b === 'openrouter/free' ? 1 : a.localeCompare(b)))
  return { free, other: options.filter((id) => !isOpenRouterFreeModel(id)) }
}

/** `<option>` list for an OpenRouter `<select>`, with free models in their own
 * group; with `freeOnly`, the paid models are left out entirely. */
export function OpenRouterModelOptions({ options, freeOnly = false }: { options: string[]; freeOnly?: boolean }): JSX.Element {
  const language = useApp((s) => s.appLanguage)
  const { free, other } = openRouterModelGroups(options)
  const render = (ids: string[]): JSX.Element[] => ids.map((id) => <option key={id} value={id}>{id}</option>)
  if (freeOnly) return <>{render(free)}</>
  if (free.length === 0) return <>{render(other)}</>
  return (
    <>
      <optgroup label={tr(language, 'composer.modelGroupFree')}>{render(free)}</optgroup>
      {other.length > 0 && <optgroup label={tr(language, 'composer.modelGroupAll')}>{render(other)}</optgroup>}
    </>
  )
}

function hasDraggedFiles(dataTransfer: DataTransfer): boolean {
  return (
    Array.from(dataTransfer.types).includes('Files') ||
    Array.from(dataTransfer.items).some((item) => item.kind === 'file')
  )
}

function droppedFilePath(file: File): string {
  try {
    const path = api.system.filePath(file)
    if (path) return path
  } catch {
    // Fall back to older Electron builds that exposed File.path directly.
  }
  return (file as File & { path?: string }).path ?? ''
}

function droppedFilePaths(files: FileList): string[] {
  const direct = Array.from(files).map(droppedFilePath).filter(Boolean)
  const fallback = api.system.lastDroppedFilePaths()
  return [...new Set([...direct, ...fallback])]
}

function attachmentSourceKey(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  return api.system.platform === 'win32' ? normalized.toLowerCase() : normalized
}

function attachmentBlock(files: AttachmentFile[], language: AppLanguage): string {
  const title = files.length === 1
    ? tr(language, 'composer.attachedFile')
    : tr(language, 'composer.attachedFiles')
  return [title, ...files.map((file) => `- @${file.path}`)].join('\n')
}

function promptWithAttachments(text: string, files: AttachmentFile[], language: AppLanguage): string {
  const blocks = [text.trim(), files.length > 0 ? attachmentBlock(files, language) : '']
  return blocks.filter(Boolean).join('\n\n')
}

export function Composer({ showFolder = true }: { showFolder?: boolean }): JSX.Element {
  const active = useApp((s) => s.active)
  const archivedTaskId = useApp((s) => s.archivedTaskId)
  const activeTaskId = useApp((s) => s.activeTaskId)
  const activeSsh = useApp((s) => s.activeSsh)
  const provider = useApp((s) => s.provider)
  const setProvider = useApp((s) => s.setProvider)
  const model = useApp((s) => s.model)
  const baseUrl = useApp((s) => s.baseUrl)
  const computerUse = useApp((s) => s.computerUse)
  const setComputerUse = useApp((s) => s.setComputerUse)
  const models = useApp((s) => s.models)
  const setModel = useApp((s) => s.setModel)
  const ollamaModel = useApp((s) => s.ollamaModel)
  const setOllamaModel = useApp((s) => s.setOllamaModel)
  const unslothModel = useApp((s) => s.unslothModel)
  const setUnslothModel = useApp((s) => s.setUnslothModel)
  const lmStudioReachable = useApp((s) => s.lmStudioReachable)
  const ollamaReachable = useApp((s) => s.ollamaReachable)
  const providerVisibility = useApp((s) => s.providerVisibility)
  const openSettings = useApp((s) => s.openSettings)
  const openRouterModel = useApp((s) => s.openRouterModel)
  const setOpenRouterModel = useApp((s) => s.setOpenRouterModel)
  const openRouterApiKeys = useApp((s) => s.openRouterApiKeys)
  const openRouterActiveKeyId = useApp((s) => s.openRouterActiveKeyId)
  const setOpenRouterActiveKeyId = useApp((s) => s.setOpenRouterActiveKeyId)
  const openRouterFreeOnly = useApp((s) => s.openRouterFreeOnly)
  const setOpenRouterFreeOnly = useApp((s) => s.setOpenRouterFreeOnly)
  // A chat saved with a paid model may be reopened while "free only" is on: show
  // and keep a free selection instead of a value the filtered list cannot hold.
  useEffect(() => {
    if (provider === 'openrouter' && openRouterFreeOnly && openRouterModel && !isOpenRouterFreeModel(openRouterModel)) {
      setOpenRouterModel(DEFAULT_LLM_CONFIG.openRouterModel)
    }
  }, [provider, openRouterFreeOnly, openRouterModel, setOpenRouterModel])
  const codexModel = useApp((s) => s.codexModel)
  const setCodexModel = useApp((s) => s.setCodexModel)
  const codexReasoning = useApp((s) => s.codexReasoning)
  const setCodexReasoning = useApp((s) => s.setCodexReasoning)
  const codexSandbox = useApp((s) => s.codexSandbox)
  const setCodexSandbox = useApp((s) => s.setCodexSandbox)
  const copilotModel = useApp((s) => s.copilotModel)
  const setCopilotModel = useApp((s) => s.setCopilotModel)
  const copilotPermission = useApp((s) => s.copilotPermission)
  const setCopilotPermission = useApp((s) => s.setCopilotPermission)
  const copilotReasoning = useApp((s) => s.copilotReasoning)
  const setCopilotReasoning = useApp((s) => s.setCopilotReasoning)
  const claudeModel = useApp((s) => s.claudeModel)
  const setClaudeModel = useApp((s) => s.setClaudeModel)
  const claudePermission = useApp((s) => s.claudePermission)
  const setClaudePermission = useApp((s) => s.setClaudePermission)
  const claudeEffort = useApp((s) => s.claudeEffort)
  const setClaudeEffort = useApp((s) => s.setClaudeEffort)
  const grokModel = useApp((s) => s.grokModel)
  const setGrokModel = useApp((s) => s.setGrokModel)
  const grokPermission = useApp((s) => s.grokPermission)
  const setGrokPermission = useApp((s) => s.setGrokPermission)
  const grokReasoning = useApp((s) => s.grokReasoning)
  const setGrokReasoning = useApp((s) => s.setGrokReasoning)
  const claudeThinking = useApp((s) => s.claudeThinking)
  const setClaudeThinking = useApp((s) => s.setClaudeThinking)
  const geminiModel = useApp((s) => s.geminiModel)
  const setGeminiModel = useApp((s) => s.setGeminiModel)
  const geminiPermission = useApp((s) => s.geminiPermission)
  const setGeminiPermission = useApp((s) => s.setGeminiPermission)
  const glmMode = useApp((s) => s.glmMode)
  const setGlmMode = useApp((s) => s.setGlmMode)
  const antigravityModel = useApp((s) => s.antigravityModel)
  const setAntigravityModel = useApp((s) => s.setAntigravityModel)
  const antigravityReasoning = useApp((s) => s.antigravityReasoning)
  const setAntigravityReasoning = useApp((s) => s.setAntigravityReasoning)
  const wproviderService = useApp((s) => s.wproviderService)
  const setWProviderService = useApp((s) => s.setWProviderService)
  const wproviderChecks = useApp((s) => s.wproviderChecks)
  const wproviderChecking = useApp((s) => s.wproviderChecking)
  const wproviderLoggingIn = useApp((s) => s.wproviderLoggingIn)
  const omnirouteModel = useApp((s) => s.omnirouteModel)
  const setOmnirouteModel = useApp((s) => s.setOmnirouteModel)
  const antlingModel = useApp((s) => s.antlingModel)
  const setAntLingModel = useApp((s) => s.setAntLingModel)
  const antlingApiKey = useApp((s) => s.antlingApiKey)
  const gigachatModel = useApp((s) => s.gigachatModel)
  const setGigachatModel = useApp((s) => s.setGigachatModel)
  const gigachatAuthKey = useApp((s) => s.gigachatAuthKey)
  const omnirouteStatus = useApp((s) => s.omnirouteStatus)
  const openOmniroutePage = useApp((s) => s.openOmniroutePage)
  const mode = useApp((s) => s.mode)
  const setMode = useApp((s) => s.setMode)
  const submitTask = useApp((s) => s.submitTask)
  const stopStreaming = useApp((s) => s.stopStreaming)
  const streaming = useApp((s) => s.streaming)
  const openFolder = useApp((s) => s.openFolder)
  const refreshDirectory = useApp((s) => s.refreshDirectory)
  const appLanguage = useApp((s) => s.appLanguage)
  const t = (key: TranslationKey, values?: Record<string, string | number>): string =>
    tr(appLanguage, key, values)
  const omniRu = appLanguage === 'ru' || appLanguage === 'uk'

  const [text, setText] = useState('')
  const [computerSupport, setComputerSupport] = useState<ComputerSupport | null>(null)
  useEffect(() => {
    let cancelled = false
    setComputerSupport(null)
    if (provider !== 'lmstudio' || activeSsh || !model) return
    void api.computer.check(model).then((result) => {
      if (cancelled) return
      setComputerSupport(result)
      if (!result.available) setComputerUse(false)
    }).catch(() => { if (!cancelled) setComputerSupport({ available: false, reason: 'unknown' }) })
    return () => { cancelled = true }
  }, [provider, model, baseUrl, activeSsh, lmStudioReachable, setComputerUse])
  const computerHint = computerUse ? t('composer.computerActive')
    : !computerSupport ? t('composer.computerChecking')
      : computerSupport.available ? t('composer.computerHint')
        : computerSupport.reason === 'platform' ? t('composer.computerPlatform')
          : computerSupport.reason === 'model' ? t('composer.computerModel')
            : t('composer.computerUnknown')
  const [attachments, setAttachments] = useState<AttachmentFile[]>([])
  const [draggingFiles, setDraggingFiles] = useState(false)
  const [attaching, setAttaching] = useState(false)
  const [attachStatus, setAttachStatus] = useState<{
    kind: 'ok' | 'error'
    text: string
  } | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const attachStatusTimer = useRef<number | null>(null)
  const attachmentImportRef = useRef<symbol | null>(null)
  const attachmentPathsRef = useRef(new Set<string>())
  const attachmentSourcesRef = useRef(new Set<string>())

  const lmStudioUnavailable = !lmStudioReachable
  const ollamaUnavailable = !ollamaReachable
  const cantWorkFromSsh = t('composer.cantWorkFromSsh')
  const blockedBySsh = (next: LlmProvider): boolean =>
    !!activeSsh && !isSshCapableProvider(next)
  const sshBlockedTitle = (next: LlmProvider): string | undefined =>
    blockedBySsh(next) ? cantWorkFromSsh : undefined
  const providerOptions: ProviderSelectOption[] = [
    {
      value: 'lmstudio',
      label: 'LM Studio',
      disabled: lmStudioUnavailable,
      tooltip: lmStudioUnavailable ? t('composer.lmStudioNotRunning') : undefined
    },
    {
      value: 'ollama',
      label: 'Ollama',
      disabled: ollamaUnavailable || blockedBySsh('ollama'),
      tooltip: sshBlockedTitle('ollama') ?? (ollamaUnavailable ? t('composer.ollamaNotRunning') : undefined)
    },
    { value: 'unsloth', label: 'Unsloth', disabled: blockedBySsh('unsloth'), tooltip: sshBlockedTitle('unsloth') },
    { value: 'openrouter', label: 'OpenRouter', disabled: blockedBySsh('openrouter'), tooltip: sshBlockedTitle('openrouter') },
    { value: 'antling', label: 'Ant Ling', disabled: blockedBySsh('antling'), tooltip: sshBlockedTitle('antling') },
    { value: 'omniroute', label: 'OmniRoute' },
    { value: 'gigachat', label: 'GigaChat (Sber)' },
    {
      value: 'codex',
      label: 'Codex',
      disabled: blockedBySsh('codex'),
      tooltip: sshBlockedTitle('codex')
    },
    {
      value: 'copilot',
      label: 'GitHub Copilot',
      disabled: blockedBySsh('copilot'),
      tooltip: sshBlockedTitle('copilot')
    },
    {
      value: 'claude',
      label: 'Claude',
      disabled: blockedBySsh('claude'),
      tooltip: sshBlockedTitle('claude')
    },
    {
      value: 'gemini',
      label: 'Gemini CLI',
      disabled: blockedBySsh('gemini'),
      tooltip: sshBlockedTitle('gemini')
    },
    {
      value: 'grok',
      label: 'Grok CLI',
      disabled: blockedBySsh('grok'),
      tooltip: sshBlockedTitle('grok')
    },
    {
      value: 'glm',
      label: 'GLM (ZCode)',
      disabled: blockedBySsh('glm'),
      tooltip: sshBlockedTitle('glm')
    },
    {
      value: 'antigravity',
      label: 'Antigravity (Google)',
      disabled: blockedBySsh('antigravity'),
      tooltip: sshBlockedTitle('antigravity')
    },
    { value: 'wprovider', label: 'Ascora WProvider' }
  ]
  const selectedLocalModel =
    provider === 'unsloth' ? unslothModel : provider === 'ollama' ? ollamaModel : provider === 'omniroute' ? omnirouteModel : provider === 'gigachat' ? gigachatModel : provider === 'antling' ? antlingModel : model
  const modelOptions =
    provider === 'openrouter'
      ? openRouterModelOptions(models, openRouterModel)
      : provider === 'antling'
        ? [...new Set([...ANT_LING_MODELS, ...(antlingModel ? [antlingModel] : [])])]
      : provider === 'gigachat'
        ? (models.length > 0 ? models : [...GIGACHAT_MODELS])
        : models.length > 0
          ? models
          : [selectedLocalModel || (provider === 'unsloth' ? '' : provider === 'ollama' ? 'ollama' : 'local-model')]
  const readOnly = !!activeTaskId && archivedTaskId === activeTaskId
  const canSend =
    (text.trim().length > 0 || attachments.length > 0) &&
    !!active &&
    !streaming &&
    !attaching &&
    !(provider === 'omniroute' && omnirouteStatus.state !== 'ready') &&
    !(provider === 'gigachat' && !gigachatAuthKey) &&
    !(provider === 'antling' && !antlingApiKey) &&
    !readOnly
  const canAttach = !!active && !activeSsh && !attaching && !readOnly

  const grow = (): void => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }

  const showAttachStatus = (kind: 'ok' | 'error', statusText: string): void => {
    if (attachStatusTimer.current !== null) window.clearTimeout(attachStatusTimer.current)
    setAttachStatus({ kind, text: statusText })
    attachStatusTimer.current = window.setTimeout(() => setAttachStatus(null), 2600)
  }

  useEffect(
    () => () => {
      if (attachStatusTimer.current !== null) window.clearTimeout(attachStatusTimer.current)
    },
    []
  )

  useEffect(() => {
    attachmentImportRef.current = null
    attachmentPathsRef.current.clear()
    attachmentSourcesRef.current.clear()
    setAttaching(false)
    setAttachments([])
    setDraggingFiles(false)
  }, [active?.id, activeSsh, activeTaskId])

  const insertAttachments = (files: AttachmentFile[]): void => {
    const added = files.filter((file) => {
      const sourceKey = attachmentSourceKey(file.sourcePath ?? file.absolutePath)
      if (attachmentPathsRef.current.has(file.path) || attachmentSourcesRef.current.has(sourceKey)) return false
      attachmentPathsRef.current.add(file.path)
      attachmentSourcesRef.current.add(sourceKey)
      return true
    })
    if (added.length > 0) setAttachments((current) => [...current, ...added])
    ref.current?.focus()
  }

  const attachFiles = async (filePaths: string[]): Promise<void> => {
    const root = active?.path
    const taskId = activeTaskId
    const selectedPaths = [...new Set(filePaths.map((path) => path.trim()).filter(Boolean))]
    const paths = selectedPaths.filter((path) => !attachmentSourcesRef.current.has(attachmentSourceKey(path)))
    if (attachmentImportRef.current) return
    if (selectedPaths.length === 0) {
      showAttachStatus('error', t('composer.readFilePathsError'))
      return
    }
    if (paths.length === 0) return
    if (!root) {
      showAttachStatus('error', t('composer.openFolderBeforeAttach'))
      return
    }
    if (activeSsh) {
      showAttachStatus('error', t('composer.attachLocalOnly'))
      return
    }
    const currentContext = useApp.getState()
    if (
      currentContext.active?.path !== root ||
      currentContext.activeTaskId !== taskId ||
      currentContext.activeSsh
    ) {
      return
    }

    const importToken = Symbol('attachment-import')
    attachmentImportRef.current = importToken
    setAttaching(true)
    const isCurrentImport = (): boolean => {
      const context = useApp.getState()
      return (
        attachmentImportRef.current === importToken &&
        context.active?.path === root &&
        context.activeTaskId === taskId &&
        !context.activeSsh
      )
    }
    try {
      const result = await api.fs.importFiles(root, paths)
      if (!isCurrentImport()) return
      if (!result.ok) {
        showAttachStatus('error', result.error ?? t('composer.attachFailed'))
        return
      }
      const files = result.files ?? []
      if (files.length === 0) return
      insertAttachments(files)
      showAttachStatus('ok', t('composer.attachedCount', { count: files.length }))
      void refreshDirectory(root)
    } catch (err) {
      if (isCurrentImport()) {
        showAttachStatus('error', err instanceof Error ? err.message : t('composer.attachFailed'))
      }
    } finally {
      if (attachmentImportRef.current === importToken) {
        attachmentImportRef.current = null
        setAttaching(false)
      }
    }
  }

  const openAttachmentPicker = async (): Promise<void> => {
    if (!canAttach) return
    const paths = await api.dialog.openFiles()
    if (paths?.length) await attachFiles(paths)
  }

  const send = (): void => {
    if (!canSend || attachmentImportRef.current) return
    const prompt = promptWithAttachments(text, attachments, appLanguage)
    void submitTask(prompt, {
      text,
      attachments: attachments.map(({ name, previewDataUrl }) => ({
        name,
        ...(previewDataUrl ? { previewDataUrl } : {})
      }))
    })
    attachmentPathsRef.current.clear()
    attachmentSourcesRef.current.clear()
    setText('')
    setAttachments([])
    if (ref.current) ref.current.style.height = 'auto'
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const onDragEnter = (e: DragEvent<HTMLTextAreaElement>): void => {
    if (!hasDraggedFiles(e.dataTransfer)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    setDraggingFiles(true)
  }

  const onDragOver = (e: DragEvent<HTMLTextAreaElement>): void => {
    if (!hasDraggedFiles(e.dataTransfer)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (!draggingFiles) setDraggingFiles(true)
  }

  const onDragLeave = (e: DragEvent<HTMLTextAreaElement>): void => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setDraggingFiles(false)
  }

  const onDrop = (e: DragEvent<HTMLTextAreaElement>): void => {
    if (!hasDraggedFiles(e.dataTransfer)) return
    e.preventDefault()
    setDraggingFiles(false)
    void attachFiles(droppedFilePaths(e.dataTransfer.files))
  }

  return (
    <div className={`composer${draggingFiles ? ' dragging-files' : ''}${computerUse ? ' computer-enabled' : ''}`}>
      {showFolder && (
        <button className="composer-folder" onClick={openFolder} title={t('composer.changeFolder')}>
          <Icon name="folder" size={15} />
          {active ? active.name : t('composer.openFolder')}
          <Icon name="chevronDown" size={13} />
          <span className="chev" />
        </button>
      )}

      {attachments.length > 0 && (
        <div className="composer-attachments" role="list">
          {attachments.map((file) => (
            <div
              key={file.path}
              className={`composer-attachment ${file.previewDataUrl ? 'image' : 'file'}`}
              role="listitem"
              title={file.name}
            >
              {file.previewDataUrl ? (
                <img src={file.previewDataUrl} alt={file.name} draggable={false} />
              ) : (
                <>
                  <FileIcon name={file.name} size={17} />
                  <span className="composer-attachment-name">{file.name}</span>
                </>
              )}
              <button
                type="button"
                className="composer-attachment-remove"
                title={`${t('common.delete')}: ${file.name}`}
                aria-label={`${t('common.delete')}: ${file.name}`}
                onClick={() => {
                  attachmentPathsRef.current.delete(file.path)
                  attachmentSourcesRef.current.delete(attachmentSourceKey(file.sourcePath ?? file.absolutePath))
                  setAttachments((current) => current.filter((item) => item.path !== file.path))
                }}
              >
                <Icon name="x" size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      <textarea
        ref={ref}
        className="composer-input"
        placeholder={t('composer.placeholderShort')}
        aria-label={t('composer.placeholderShort')}
        disabled={readOnly}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          grow()
        }}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        rows={1}
      />

      <div className="composer-toolbar">
        <div className="composer-actions">
        <button
          type="button"
          className="composer-tool icon-only"
          title={activeSsh ? t('composer.attachLocalWorkspaces') : t('composer.attachFiles')}
          aria-label={t('composer.attachFiles')}
          disabled={!canAttach}
          onClick={() => void openAttachmentPicker()}
        >
          <Icon name="plus" size={16} />
        </button>
        {attachStatus && (
          <span className={`composer-attach-status ${attachStatus.kind}`}>{attachStatus.text}</span>
        )}
        {provider === 'codex' ? (
          <div className="composer-tool" title={t('composer.codexAccess')}>
            <Icon name="hand" size={15} />
            <select
              className="composer-tool-select"
              value={codexSandbox}
              onChange={(e) => setCodexSandbox(e.target.value as CodexSandbox)}
            >
              {(Object.keys(SANDBOX_SHORT) as CodexSandbox[]).map((s) => (
                <option key={s} value={s}>
                  {t(SANDBOX_SHORT_KEY[s])}
                </option>
              ))}
            </select>
          </div>
        ) : provider === 'copilot' ? (
          <div className="composer-tool" title={t('composer.copilotPermission')}>
            <Icon name="hand" size={15} />
            <select
              className="composer-tool-select"
              value={copilotPermission}
              onChange={(e) => setCopilotPermission(e.target.value as CopilotPermissionMode)}
            >
              {COPILOT_PERMISSION_MODES.map((p) => (
                <option key={p} value={p}>
                  {t(COPILOT_PERMISSION_SHORT_KEY[p])}
                </option>
              ))}
            </select>
          </div>
        ) : provider === 'claude' ? (
          <>
            <div className="composer-tool" title={t('composer.claudePermission')}>
              <Icon name="hand" size={15} />
              <select
                className="composer-tool-select"
                value={claudePermission}
                onChange={(e) => setClaudePermission(e.target.value as ClaudePermissionMode)}
              >
                {CLAUDE_PERMISSION_MODES.map((p) => (
                  <option key={p} value={p}>
                    {t(PERMISSION_SHORT_KEY[p])}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className={`composer-tool${claudeThinking ? ' active' : ''}`}
              title={t('composer.thinkingHint')}
              aria-pressed={claudeThinking}
              onClick={() => setClaudeThinking(!claudeThinking)}
            >
              <Icon name="bulb" size={15} />
              {t('composer.thinking')}
            </button>
          </>
        ) : provider === 'gemini' ? (
          <div className="composer-tool" title={t('composer.geminiApproval')}>
            <Icon name="hand" size={15} />
            <select
              className="composer-tool-select"
              value={geminiPermission}
              onChange={(e) => setGeminiPermission(e.target.value as GeminiApprovalMode)}
            >
              {GEMINI_APPROVAL_MODES.map((p) => (
                <option key={p} value={p}>
                  {t(GEMINI_PERMISSION_SHORT_KEY[p])}
                </option>
              ))}
            </select>
          </div>
        ) : provider === 'grok' ? (
          <div className="composer-tool" title={t('composer.grokPermission')}>
            <Icon name="hand" size={15} />
            <select
              className="composer-tool-select"
              value={grokPermission}
              onChange={(e) => setGrokPermission(e.target.value as GrokPermissionMode)}
            >
              {GROK_PERMISSION_MODES.map((p) => (
                <option key={p} value={p}>
                  {t(GROK_PERMISSION_SHORT_KEY[p])}
                </option>
              ))}
            </select>
          </div>
        ) : provider === 'glm' ? (
          <div className="composer-tool" title={t('composer.glmPermission')}>
            <Icon name="hand" size={15} />
            <select
              className="composer-tool-select"
              value={glmMode}
              onChange={(e) => setGlmMode(e.target.value as GlmMode)}
            >
              {GLM_MODES.map((m) => (
                <option key={m} value={m}>
                  {t(GLM_MODE_SHORT_KEY[m])}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <button
            className="composer-tool"
            title={t('composer.togglePermissionMode')}
            onClick={() => setMode(mode === 'ask' ? 'auto' : 'ask')}
          >
            <Icon name="hand" size={15} />
            <span>{t(mode === 'ask' ? 'composer.askShort' : 'composer.autoShort')}</span>
            <Icon name="chevronDown" size={13} />
          </button>
        )}
        {provider === 'lmstudio' && !activeSsh && (
          <span className="computer-toggle-wrap" title={computerHint}>
            <button type="button" className={`composer-tool computer-toggle${computerUse ? ' active' : ''}`}
              aria-label={t('composer.computer')} aria-pressed={computerUse}
              disabled={!computerUse && (!computerSupport?.available || streaming || readOnly)}
              onClick={() => setComputerUse(!computerUse)}>
              <Icon name="monitor" size={15} />
              <span>{t('composer.computer')}</span>
              {computerUse && <i className="computer-status-dot" />}
            </button>
          </span>
        )}
        </div>
        <div className="composer-model-controls">
        {provider === 'lmstudio' && <LmStudioControls disabled={streaming || readOnly} />}
        {provider === 'gigachat' && <GigachatControls disabled={streaming || readOnly} />}
        {provider === 'antling' && <AntLingControls disabled={streaming || readOnly} />}
        <ProviderSelect
          value={provider}
          options={providerOptions.filter((option) => providerVisibility[option.value] !== false)}
          onChange={(next) => {
            if (blockedBySsh(next)) return
            if (next === 'lmstudio' && lmStudioUnavailable) return
            if (next === 'ollama' && ollamaUnavailable) return
            if (next === 'unsloth' && !useApp.getState().unslothApiKey.trim()) {
              openSettings('providers', next)
              return
            }
            if (next === 'openrouter' && (!useApp.getState().openRouterEnabled || !useApp.getState().openRouterApiKey.trim())) {
              openSettings('providers', next)
              return
            }
            void setProvider(next)
          }}
          className="composer-select"
          ariaLabel={t('composer.agentBackend')}
          placement="top"
        />

        {provider === 'codex' ? (
          <>
            <select
              className="composer-select"
              value={codexReasoning}
              onChange={(e) => setCodexReasoning(e.target.value as CodexReasoning | '')}
              title={t('composer.reasoningEffort')}
            >
              <option value="">{t('composer.reasoningAuto')}</option>
              {CODEX_REASONING_LEVELS.map((r) => (
                <option key={r} value={r}>
                  {t(REASONING_LABEL_KEY[r])}
                </option>
              ))}
            </select>
            <select
              className="composer-select"
              value={codexModel}
              onChange={(e) => setCodexModel(e.target.value)}
              title={t('composer.codexModel')}
            >
              <option value="">{t('composer.codexDefault')}</option>
              {CODEX_MODEL_PRESETS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
              {codexModel && !CODEX_MODEL_PRESETS.includes(codexModel) && (
                <option value={codexModel}>{codexModel}</option>
              )}
            </select>
          </>
        ) : provider === 'copilot' ? (
          <>
            <select
              className="composer-select"
              value={copilotReasoning}
              onChange={(e) => setCopilotReasoning(e.target.value as CopilotReasoning | '')}
              title={t('composer.copilotReasoning')}
            >
              <option value="">{t('composer.reasoningAuto')}</option>
              {COPILOT_REASONING_LEVELS.map((r) => (
                <option key={r} value={r}>
                  {t(COPILOT_REASONING_LABEL_KEY[r])}
                </option>
              ))}
            </select>
            <select
              className="composer-select"
              value={copilotModel}
              onChange={(e) => setCopilotModel(e.target.value)}
              title={t('composer.copilotModel')}
            >
              <option value="">{t('composer.copilotDefault')}</option>
              {COPILOT_MODEL_PRESETS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
              {copilotModel && !COPILOT_MODEL_PRESETS.includes(copilotModel) && (
                <option value={copilotModel}>{copilotModel}</option>
              )}
            </select>
          </>
        ) : provider === 'claude' ? (
          <>
            <select
              className="composer-select"
              value={claudeEffort}
              onChange={(e) => setClaudeEffort(e.target.value as ClaudeEffort | '')}
              title={t('composer.claudeEffort')}
            >
              <option value="">{t('composer.reasoningAuto')}</option>
              {CLAUDE_EFFORT_LEVELS.map((r) => (
                <option key={r} value={r}>
                  {t(CLAUDE_EFFORT_LABEL_KEY[r])}
                </option>
              ))}
            </select>
            <select
              className="composer-select"
              value={claudeModel || 'default'}
              onChange={(e) => setClaudeModel(e.target.value === 'default' ? '' : e.target.value)}
              title={t('composer.claudeModel')}
            >
              {CLAUDE_MODEL_PRESETS.map((m) => (
                <option key={m} value={m}>
                  {m === 'default' ? t('composer.claudeDefault') : (CLAUDE_MODEL_LABEL[m] ?? m)}
                </option>
              ))}
              {claudeModel && !CLAUDE_MODEL_PRESETS.includes(claudeModel) && (
                <option value={claudeModel}>{claudeModel}</option>
              )}
            </select>
          </>
        ) : provider === 'gemini' ? (
          <select
            className="composer-select"
            value={geminiModel}
            onChange={(e) => setGeminiModel(e.target.value)}
            title={t('composer.geminiModel')}
          >
            <option value="">{t('composer.geminiDefault')}</option>
            {GEMINI_MODEL_PRESETS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
            {geminiModel && !GEMINI_MODEL_PRESETS.includes(geminiModel) && (
              <option value={geminiModel}>{geminiModel}</option>
            )}
          </select>
        ) : provider === 'grok' ? (
          <>
            <select
              className="composer-select"
              value={grokReasoning}
              onChange={(e) => setGrokReasoning(e.target.value as GrokReasoning | '')}
              title={t('composer.grokReasoning')}
            >
              <option value="">{t('composer.reasoningAuto')}</option>
              {GROK_REASONING_LEVELS.map((r) => (
                <option key={r} value={r}>
                  {t(GROK_REASONING_LABEL_KEY[r])}
                </option>
              ))}
            </select>
            <select
              className="composer-select"
              value={grokModel}
              onChange={(e) => setGrokModel(e.target.value)}
              title={t('composer.grokModel')}
            >
              <option value="">{t('composer.grokDefault')}</option>
              {GROK_MODEL_PRESETS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
              {grokModel && !GROK_MODEL_PRESETS.includes(grokModel) && (
                <option value={grokModel}>{grokModel}</option>
              )}
            </select>
          </>
        ) : provider === 'glm' ? (
          <select
            className="composer-select"
            value="glm"
            disabled
            title={t('composer.glmModelHint')}
          >
            <option value="glm">GLM · ZCode</option>
          </select>
        ) : provider === 'antigravity' ? (
          <>
          <select
            className="composer-select"
            value={antigravityModel || 'flash'}
            onChange={(e) => setAntigravityModel(e.target.value as AntigravityModel)}
            title="Antigravity model"
          >
            <optgroup label="Gemini">
              <option value="flash_lite">Gemini 3.8 Flash</option>
              <option value="flash">Gemini 3.7 Flash</option>
              <option value="flash_36">Gemini 3.6 Flash</option>
              <option value="pro">Gemini 3.1 Pro</option>
            </optgroup>
            <optgroup label="Claude">
              <option value="claude_sonnet">Claude Sonnet 4.6</option>
              <option value="claude_opus">Claude Opus 4.6</option>
            </optgroup>
            <optgroup label="GPT">
              <option value="gpt_oss">GPT-OSS-120B</option>
            </optgroup>
          </select>
          {antigravityReasoningLevels(antigravityModel).length > 0 && <select
            className="composer-select antigravity-reasoning-select"
            value={antigravityReasoning}
            onChange={(e) => setAntigravityReasoning(e.target.value as AntigravityReasoning)}
            title="Antigravity reasoning level" aria-label="Antigravity reasoning level"
          >{antigravityReasoningLevels(antigravityModel).map((level) => <option key={level} value={level}>{level[0].toUpperCase() + level.slice(1)}</option>)}</select>}
          </>
        ) : provider === 'wprovider' ? (
          <select
            className="composer-select"
            value={wproviderService}
            disabled={wproviderChecking || wproviderLoggingIn}
            onChange={(e) => void setWProviderService(e.target.value as WProviderService)}
            title={t('composer.wproviderModelHint')}
          >
            {WPROVIDER_SERVICES.map((service) => {
              const result = wproviderChecks[service]
              // Only grey out services we've actually probed and found signed-out;
              // leave un-probed ones selectable so picking one runs its own check.
              const knownSignedOut = result?.ok === true && !result.loggedIn
              return (
                <option
                  key={service}
                  value={service}
                  disabled={knownSignedOut}
                  title={knownSignedOut ? t('composer.wproviderNotSignedIn', { name: WPROVIDER_SERVICE_INFO[service].label }) : undefined}
                >
                  {WPROVIDER_SERVICE_INFO[service].label} · Web{knownSignedOut ? ` — ${t('status.signInNeeded')}` : ''}
                </option>
              )
            })}
          </select>
        ) : provider === 'omniroute' ? (
          <OmniModelPicker
            value={omnirouteModel}
            runtimeModels={models}
            onChange={(id) => setOmnirouteModel(id)}
            onConnect={() => openOmniroutePage('/dashboard/providers')}
            className="composer-select"
            ariaLabel={t('composer.modelOmniroute')}
            placement="top"
            disabled={omnirouteStatus.state !== 'ready'}
            connectLabel={omniRu ? 'Открыть Провайдеры' : 'Open Providers'}
            searchPlaceholder={omniRu ? 'Поиск по моделям…' : 'Search models…'}
            emptyLabel={omniRu ? 'Модели недоступны.' : 'No models available.'}
          />
        ) : provider === 'openrouter' ? (
          <>
            <label
              className={`composer-tool composer-check${openRouterFreeOnly ? ' active' : ''}`}
              title={t('composer.openRouterFreeOnlyHint')}
            >
              <input
                type="checkbox"
                className="openrouter-free-only"
                checked={openRouterFreeOnly}
                onChange={(e) => setOpenRouterFreeOnly(e.target.checked)}
              />
              {t('composer.openRouterFreeOnly')}
            </label>
            <select
              className="composer-select"
              value={openRouterModel || modelOptions[0]}
              onChange={(e) => setOpenRouterModel(e.target.value)}
              title={t('composer.modelOpenRouter')}
            >
              <OpenRouterModelOptions options={modelOptions} freeOnly={openRouterFreeOnly} />
            </select>
            {openRouterApiKeys.length > 1 && <select
              className="composer-select"
              value={openRouterActiveKeyId || openRouterApiKeys[0].id}
              onChange={(e) => void setOpenRouterActiveKeyId(e.target.value)}
              title={t('composer.openRouterKey')}
              aria-label={t('composer.openRouterKey')}
            >
              {openRouterApiKeys.map((key) => <option key={key.id} value={key.id}>{key.label}</option>)}
            </select>}
          </>
        ) : provider === 'antling' ? (
          <select
            className="composer-select"
            value={antlingModel || DEFAULT_LLM_CONFIG.antlingModel}
            onChange={(e) => setAntLingModel(e.target.value)}
            title="Ant Ling model"
          >
            {modelOptions.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        ) : provider === 'gigachat' ? (
          <select
            className="composer-select"
            value={gigachatModel || modelOptions[0]}
            onChange={(e) => setGigachatModel(e.target.value)}
            title={t('composer.modelGigachat')}
          >
            {modelOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : provider === 'unsloth' ? (
          <select className="composer-select" value={unslothModel || ''} title="Unsloth model"
            disabled={!models.length} onChange={(event) => setUnslothModel(event.target.value)}>
            {modelOptions.map((id) => <option key={id} value={id}>{id || t('settings.noModels')}</option>)}
          </select>
        ) : provider === 'ollama' ? (
          <select
            className="composer-select"
            value={ollamaModel || modelOptions[0]}
            onChange={(e) => setOllamaModel(e.target.value)}
            title={t('composer.modelOllama')}
          >
            {modelOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <select
            className="composer-select"
            value={model || modelOptions[0]}
            onChange={(e) => setModel(e.target.value)}
            title={t('composer.modelLmStudio')}
          >
            {modelOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}
        </div>
        {streaming ? (
          <button className="send-btn stopping" onClick={() => stopStreaming()} title={t('common.stop')} aria-label={t('common.stop')}>
            <Icon name="stop" size={14} />
          </button>
        ) : (
          <button className="send-btn" disabled={!canSend} onClick={send} title={t('composer.send')} aria-label={t('composer.send')}>
            <Icon name="arrowUp" size={18} />
          </button>
        )}
      </div>
      <div className={`composer-footnote${computerUse ? ' computer-notice' : ''}`}>
        {computerUse ? <><Icon name="monitor" size={12} /><span>{t('composer.computerActive')}</span><kbd>Ctrl+Alt+Esc</kbd></>
          : <><span>@</span><span>/</span><span>$</span><span>#</span><span className="composer-key-hint">{t('composer.enterHint')}</span></>}
      </div>
    </div>
  )
}
