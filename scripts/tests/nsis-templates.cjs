// node --test scripts/tests/nsis-templates.cjs
// The NSIS template patch must match this electron-builder exactly, apply once,
// and refuse templates it does not recognize.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const load = () => import('../build/nsis-templates.mjs')
const MARK = '; Ascora ADE patch:'

/** A temporary copy of the installed templates, restored to stock if a previous build patched them. */
async function stockCopy(t) {
  const { nsisTemplatesDir, TEMPLATE_PATCHES } = await load()
  const source = nsisTemplatesDir()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ascora-nsis-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const { file, edits } of TEMPLATE_PATCHES) {
    let text = fs.readFileSync(path.join(source, file), 'utf8').replace(/\r\n/g, '\n')
    if (text.includes(MARK)) for (const [from, to] of edits) text = text.replace(to, () => from)
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.writeFileSync(path.join(dir, file), text)
  }
  return dir
}

test('the installed electron-builder templates contain the exact stock text once', async (t) => {
  const { TEMPLATE_PATCHES } = await load()
  const dir = await stockCopy(t)
  for (const { file, edits } of TEMPLATE_PATCHES) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8')
    for (const [from] of edits) assert.equal(text.split(from).length - 1, 1, `${file}: ${from.split('\n')[0]}`)
  }
})

test('the installer extracts in one visible pass and checks the result', async (t) => {
  const { patchNsisTemplates } = await load()
  const dir = await stockCopy(t)
  assert.deepEqual(patchNsisTemplates(dir), [path.join('include', 'extractAppPackage.nsh'), 'portable.nsi'])
  const extract = fs.readFileSync(path.join(dir, 'include', 'extractAppPackage.nsh'), 'utf8')
  const macro = extract.slice(extract.indexOf('!macro extractUsing7za'), extract.indexOf('!macroend', extract.indexOf('!macro extractUsing7za')))
  assert.match(macro, /Nsis7z::ExtractWithDetails "\$\{FILE\}" "\$\{PRODUCT_NAME\}: %s"/)
  assert.match(macro, /IfFileExists "\$OUTDIR\\\$\{APP_EXECUTABLE_FILENAME\}" DoneExtract7za/)
  assert.doesNotMatch(macro, /CopyFiles|7z-out|Nsis7z::Extract "/, 'no hidden second copy pass')
  // The ZIP path and the rest of the file are untouched.
  assert.match(extract, /nsisunz::Unzip/)
})

test('portable reuses a complete, matching package and protects it through ExecWait', async (t) => {
  const { patchNsisTemplates } = await load()
  const dir = await stockCopy(t)
  patchNsisTemplates(dir)
  const portable = fs.readFileSync(path.join(dir, 'portable.nsi'), 'utf8')
  const cache = fs.readFileSync(path.join(__dirname, '../build/portable-cache.nsh'), 'utf8')
  assert.match(portable, /!ifdef UNPACK_DIR_NAME & APP_64_HASH\s+!include ".*portable-cache\.nsh"\s+!else/)
  assert.match(portable, /ExecWait '"\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}" \$R0'[\s\S]+FileClose \$ascoraLease\s+!else\s+RMDir/)
  assert.match(cache, /StrCpy \$INSTDIR "\$LOCALAPPDATA\\\$\{UNPACK_DIR_NAME\}\\portable"/)
  assert.doesNotMatch(cache, /CopyFiles|7z-out|!define \/date/)
  let position = -1
  for (const step of [
    'WaitForSingleObject', 'StrCmp $5 "${APP_64_HASH}"', '!insertmacro AscoraFingerprint AscoraUnpack',
    'StrCmp $4 $ascoraFingerprint AscoraReady', 'Delete "${ASCORA_MARKER}"', 'IfErrors AscoraBusy',
    'RMDir /r "$INSTDIR"', 'File /oname=', '"SHA2-512"', 'StrCmp $0 "${APP_64_HASH}" 0 AscoraFailed',
    'Nsis7z::Extract', '!insertmacro AscoraFingerprint AscoraFailed', 'FileWrite $0 $ascoraFingerprint',
    'AscoraReady:', 'FileOpen $ascoraLease', 'ReleaseMutex'
  ]) {
    const next = cache.indexOf(step, position + 1)
    assert.ok(next > position, 'missing or misplaced cache step ' + step)
    position = next
  }
})

test('patching is idempotent and refuses unknown templates', async (t) => {
  const { patchNsisTemplates } = await load()
  const dir = await stockCopy(t)
  patchNsisTemplates(dir)
  const once = fs.readFileSync(path.join(dir, 'portable.nsi'), 'utf8')
  assert.deepEqual(patchNsisTemplates(dir), [], 'a second run changes nothing')
  assert.equal(fs.readFileSync(path.join(dir, 'portable.nsi'), 'utf8'), once)

  const changed = await stockCopy(t)
  const file = path.join(changed, 'include', 'extractAppPackage.nsh')
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Nsis7z::Extract "${FILE}"\n  Pop $R0', 'Nsis7z::Extract "${FILE}" /changed\n  Pop $R0'))
  assert.throws(() => patchNsisTemplates(changed), /expected the stock electron-builder text exactly once, found 0/)

  // CRLF checkouts of the templates are handled too.
  const crlf = await stockCopy(t)
  for (const name of [path.join('include', 'extractAppPackage.nsh'), 'portable.nsi']) {
    const target = path.join(crlf, name)
    fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace(/\r?\n/g, '\r\n'))
  }
  assert.equal(patchNsisTemplates(crlf).length, 2)
  assert.match(fs.readFileSync(path.join(crlf, 'portable.nsi'), 'utf8'), /portable-cache\.nsh"\r\n/)
})
