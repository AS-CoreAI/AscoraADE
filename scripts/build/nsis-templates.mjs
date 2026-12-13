// Patches electron-builder's NSIS templates before it reads them for each target.
// electron-builder has no option for either behaviour and its macros cannot be
// redefined from `nsis.include`, so the stock text is replaced in place. Every
// replacement is exact and count-checked: a template that changed upstream fails
// the build instead of being patched blindly. Re-running is a no-op.
//
// 1. Installer: the stock `extractUsing7za` unpacks the whole app (~140,000 files,
//    mostly the bundled OmniRoute) into a temporary folder without any progress,
//    then copies it again with `CopyFiles /SILENT`, so the progress bar stood still
//    for minutes. One visible pass extracts straight into the destination with a
//    live percentage, and a missing main executable stops with an error.
// 2. Portable: use the per-user cache in portable-cache.nsh for the x64 archive.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const MARK = '; Ascora ADE patch:'

const STOCK_EXTRACT = `!macro extractUsing7za FILE
  Push $OUTDIR
  CreateDirectory "$PLUGINSDIR\\7z-out"
  ClearErrors
  SetOutPath "$PLUGINSDIR\\7z-out"
  Nsis7z::Extract "\${FILE}"
  Pop $R0
  SetOutPath $R0

  # Retry counter
  StrCpy $R1 0

  LoopExtract7za:
    IntOp $R1 $R1 + 1

    # Attempt to copy files in atomic way
    CopyFiles /SILENT "$PLUGINSDIR\\7z-out\\*" $OUTDIR
    IfErrors 0 DoneExtract7za

    DetailPrint \`Can't modify "\${PRODUCT_NAME}"'s files.\`
    \${if} $R1 < 5
      # Try copying a few times before asking for a user action.
      Goto RetryExtract7za
    \${else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDRETRY IDCANCEL AbortExtract7za
    \${endIf}

    # As an absolutely last resort after a few automatic attempts and user
    # intervention - we will just overwrite everything with \`Nsis7z::Extract\`
    # even though it is not atomic and will ignore errors.

    # Clear the temporary folder first to make sure we don't use twice as
    # much disk space.
    RMDir /r "$PLUGINSDIR\\7z-out"

    Nsis7z::Extract "\${FILE}"
    Goto DoneExtract7za

  AbortExtract7za:
    Quit

  RetryExtract7za:
    Sleep 1000
    Goto LoopExtract7za

  DoneExtract7za:
!macroend`

const VISIBLE_EXTRACT = `!macro extractUsing7za FILE
  ${MARK} one visible pass straight into the destination (scripts/build/nsis-templates.mjs).
  # The running app was already closed by CHECK_APP_RUNNING. ExtractWithDetails
  # moves the progress bar and shows the percentage while ~140,000 files unpack.
  DetailPrint "\${PRODUCT_NAME}: $OUTDIR"
  Nsis7z::ExtractWithDetails "\${FILE}" "\${PRODUCT_NAME}: %s"
  IfFileExists "$OUTDIR\\\${APP_EXECUTABLE_FILENAME}" DoneExtract7za
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(decompressionFailed)" /SD IDOK
    Quit
  DoneExtract7za:
!macroend`

const STOCK_PORTABLE_START = `  StrCpy $INSTDIR "$PLUGINSDIR\\app"
  !ifdef UNPACK_DIR_NAME
    StrCpy $INSTDIR "$TEMP\\\${UNPACK_DIR_NAME}"
  !endif

  RMDir /r $INSTDIR
  SetOutPath $INSTDIR
`

const REUSING_PORTABLE_START = `  ${MARK} cache the embedded x64 package between launches.
  !ifdef UNPACK_DIR_NAME & APP_64_HASH
    !include "\${PROJECT_DIR}\\scripts\\build\\portable-cache.nsh"
  !else
${STOCK_PORTABLE_START}`

const STOCK_PORTABLE_READY = `  System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("PORTABLE_EXECUTABLE_DIR", "$EXEDIR").r0'`

const REUSING_PORTABLE_READY = `  !endif
${STOCK_PORTABLE_READY}`

const STOCK_PORTABLE_END = `\tExecWait "$INSTDIR\\\${APP_EXECUTABLE_FILENAME} $R0" $0
  SetErrorLevel $0

  SetOutPath $EXEDIR
\tRMDir /r $INSTDIR
SectionEnd`

const KEEPING_PORTABLE_END = `  ClearErrors
  ExecWait '"$INSTDIR\\\${APP_EXECUTABLE_FILENAME}" $R0' $0
  IfErrors 0 +2
    StrCpy $0 1
  SetErrorLevel $0

  SetOutPath $EXEDIR
  !ifdef UNPACK_DIR_NAME & APP_64_HASH
    FileClose $ascoraLease
  !else
    RMDir /r $INSTDIR
  !endif
SectionEnd`

export const TEMPLATE_PATCHES = [
  { file: join('include', 'extractAppPackage.nsh'), edits: [[STOCK_EXTRACT, VISIBLE_EXTRACT]] },
  {
    file: 'portable.nsi',
    edits: [
      [STOCK_PORTABLE_START, REUSING_PORTABLE_START],
      [STOCK_PORTABLE_READY, REUSING_PORTABLE_READY],
      [STOCK_PORTABLE_END, KEEPING_PORTABLE_END]
    ]
  }
]

/** Templates are LF in the package; keep whatever line endings the file has. */
function withEol(text, eol) {
  return eol === '\n' ? text : text.replace(/\n/g, eol)
}

/** Apply every patch to the NSIS template directory; returns the files changed. */
export function patchNsisTemplates(templatesDir, log = () => {}) {
  const changed = []
  for (const { file, edits } of TEMPLATE_PATCHES) {
    const path = join(templatesDir, file)
    const source = readFileSync(path, 'utf8')
    const eol = source.includes('\r\n') ? '\r\n' : '\n'
    if (source.includes(MARK)) {
      // Already patched: every replacement must be present, or the file is a mix.
      for (const [, to] of edits) {
        if (!source.includes(withEol(to, eol))) throw new Error(`${file} is partially patched; reinstall app-builder-lib and rebuild.`)
      }
      continue
    }
    let next = source
    for (const [from, to] of edits) {
      const stock = withEol(from, eol)
      const count = next.split(stock).length - 1
      if (count !== 1) {
        throw new Error(`${file}: expected the stock electron-builder text exactly once, found ${count}; review scripts/build/nsis-templates.mjs for this electron-builder version.`)
      }
      next = next.replace(stock, () => withEol(to, eol))
    }
    writeFileSync(path, next)
    changed.push(file)
    log(`patched ${file}`)
  }
  return changed
}

export function nsisTemplatesDir() {
  const require = createRequire(import.meta.url)
  return join(dirname(require.resolve('app-builder-lib/package.json')), 'templates', 'nsis')
}

// This hook also runs for direct electron-builder and --prepackaged builds.
export function artifactBuildStarted({ targetPresentableName }) {
  if (targetPresentableName !== 'portable' && targetPresentableName !== 'nsis') return
  patchNsisTemplates(nsisTemplatesDir(), message => console.log(`[nsis:patch] ${message}`))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const changed = patchNsisTemplates(nsisTemplatesDir(), (message) => console.log(`[nsis:patch] ${message}`))
    if (changed.length === 0) console.log('[nsis:patch] templates already patched')
  } catch (error) {
    console.error(`[nsis:patch] ERROR: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}
