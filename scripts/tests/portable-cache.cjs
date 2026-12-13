// node --test scripts/tests/portable-cache.cjs
// Build a small real NSIS executable. The bundled 7za stands in for Electron
// and checks that the launcher passes its arguments and working directory.
const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

test('Windows portable cache survives exit, repairs damage and distinguishes same-version builds',
  { skip: process.platform !== 'win32' }, (t) => {
    const root = path.resolve(__dirname, '../..')
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ascora-pack-'))
    const local = fs.mkdtempSync(path.join(process.env.LOCALAPPDATA, 'ascora-cache-test-'))
    t.after(() => {
      for (const dir of [work, local]) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
    })
    const input = path.join(work, 'fixture')
    const output = path.join(work, 'out')
    const cache = path.join(local, 'portable')
    const marker = path.join(cache, '.portable-build')
    const sentinel = path.join(cache, 'keep-on-hit')
    const resource = 'resources/omniroute/node_modules/omniroute/dist/server-ws.mjs'
    for (const name of ['icudtl.dat', 'resources.pak', 'resources/omniroute/VENDOR_MANIFEST.json',
      resource, 'resources/vpn/wireguard/wireguard.exe']) {
      const target = path.join(input, name)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, 'fixture')
    }
    fs.copyFileSync(require('7zip-bin').path7za, path.join(input, 'Ascora ADE.exe'))
    const exe = path.join(output, 'fixture.exe')
    const build = (content) => {
      fs.writeFileSync(path.join(input, 'resources/app.asar'), content)
      const env = { ...process.env }
      delete env.CSC_LINK
      delete env.WIN_CSC_LINK
      execFileSync(process.execPath, [
        require.resolve('electron-builder/cli.js'), '--win', 'portable', '--x64', '--publish', 'never',
        '--prepackaged', input, '-c.portable.artifactName=fixture.exe',
        // A separate app ID also isolates the named mutex from real launches.
        '-c.appId=com.ascora.ade.test.' + path.basename(local),
        '-c.directories.output=' + output, '-c.portable.unpackDirName=' + path.basename(local)
      ], { cwd: root, env, windowsHide: true, timeout: 120000 })
    }
    const run = (expected) => {
      const result = spawnSync(exe, ['h', 'resources.pak'], { windowsHide: true, timeout: 15000 })
      assert.equal(result.status, 0, String(result.error || result.stderr))
      assert.equal(fs.readFileSync(path.join(cache, 'resources/app.asar'), 'utf8'), expected)
      assert.ok(fs.existsSync(path.join(cache, resource)))
      const stamp = fs.readFileSync(marker, 'ascii')
      assert.match(stamp, /^[A-F0-9]{128}:[A-F0-9]{64}:[A-F0-9]{64}$/i)
      return stamp
    }

    build('build A')
    const first = run('build A')
    fs.writeFileSync(sentinel, 'keep')
    assert.equal(run('build A'), first)
    assert.ok(fs.existsSync(sentinel), 'a cache hit must not unpack')
    fs.writeFileSync(path.join(cache, 'resources/app.asar'), 'damaged')
    assert.equal(run('build A'), first)
    assert.ok(!fs.existsSync(sentinel))
    fs.unlinkSync(path.join(cache, resource))
    assert.equal(run('build A'), first)
    fs.writeFileSync(marker, first.slice(0, 60))
    assert.equal(run('build A'), first)
    build('build B')
    assert.notEqual(run('build B').slice(0, 128), first.slice(0, 128))
  })
