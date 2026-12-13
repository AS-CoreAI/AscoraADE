// Windows installers copy files with MAX_PATH (260 characters) APIs: NSIS
// `CopyFiles` in the setup and the portable launcher's unpack both fail on longer
// paths, and they report it as "Ascora ADE cannot be closed". A per-user install
// lives in %LOCALAPPDATA%\Programs\Ascora ADE\resources\omniroute\…, so the
// vendored tree must keep its own paths short enough to fit under that prefix.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, renameSync, existsSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'

/**
 * Longest file path inside the vendored tree, relative to its root
 * (`resources/omniroute` in a build). 156 for omniroute@3.8.54 after shortening.
 * "C:\Users\<name>\AppData\Local\Programs\Ascora ADE\resources\omniroute\" takes
 * 64 characters plus the user name, so 170 still fits user names up to 25
 * characters under the 260-character limit.
 */
export const MAX_VENDOR_PATH = 170

// Store entries at or below this length are left as they are.
const SHORT_ENTRY = 24
const TEXT_FILE = /\.(?:[cm]?js|json|map|d\.[cm]?ts)$/

function walk(dir, onDir, onFile) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (onDir(path, entry.name) !== false) walk(path, onDir, onFile)
    } else if (entry.isFile()) onFile?.(path)
  }
}

/** The longest file path below `root`, measured with Windows separators. */
export function longestRelativePath(root) {
  let longest = { length: 0, path: '' }
  walk(root, () => true, (file) => {
    const path = relative(root, file)
    if (path.length > longest.length) longest = { length: path.length, path }
  })
  return longest
}

/**
 * Some packages publish a bundled pnpm virtual store
 * (`dist/node_modules/.pnpm/<name>@<version>_<peers>/node_modules/<name>/…`) whose
 * entry names alone exceed 70 characters. npm never creates `.pnpm`, so every such
 * directory below the top-level `node_modules` belongs to a published package.
 * Rename long entries to a short stable hash and rewrite the relative imports
 * that the package's own bundle uses to reach them. Idempotent.
 */
export function shortenBundledPnpmStores(root, log = () => {}) {
  const stores = []
  const topLevel = join(root, 'node_modules')
  walk(root, (path, name) => {
    if (name !== '.pnpm') return true
    const owner = dirname(path)
    if (basename(owner) === 'node_modules' && owner !== topLevel) stores.push(path)
    return false
  })
  const changes = []
  for (const store of stores) {
    const renamed = []
    for (const entry of readdirSync(store, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.length <= SHORT_ENTRY) continue
      const short = `p${createHash('sha1').update(entry.name).digest('hex').slice(0, 10)}`
      if (existsSync(join(store, short))) throw new Error(`Cannot shorten ${join(store, entry.name)}: ${short} already exists`)
      renameSync(join(store, entry.name), join(store, short))
      renamed.push({ from: entry.name, to: short })
    }
    if (renamed.length === 0) continue
    // The bundle that emitted `<dir>/node_modules/.pnpm` imports it from `<dir>`.
    const scope = dirname(dirname(store))
    let rewrites = 0
    walk(scope, () => true, (file) => {
      if (!TEXT_FILE.test(file)) return
      const source = readFileSync(file, 'utf8')
      let next = source
      for (const { from, to } of renamed) next = next.split(`.pnpm/${from}/`).join(`.pnpm/${to}/`)
      if (next !== source) { writeFileSync(file, next); rewrites += 1 }
    })
    for (const change of renamed) changes.push({ store: relative(root, store), ...change })
    log(`shortened ${renamed.length} bundled pnpm store entr${renamed.length === 1 ? 'y' : 'ies'} in ${relative(root, store)} (${rewrites} file${rewrites === 1 ? '' : 's'} rewritten)`)
  }
  return changes
}

/** Shorten bundled stores, then refuse a tree that still has an overlong path. */
export function enforceVendorPathLimit(root, log = () => {}) {
  shortenBundledPnpmStores(root, log)
  const longest = longestRelativePath(root)
  if (longest.length > MAX_VENDOR_PATH) {
    throw new Error(`Vendored path is ${longest.length} characters (limit ${MAX_VENDOR_PATH}); Windows installers cannot copy it into a per-user install: ${longest.path}`)
  }
  log(`longest vendored path: ${longest.length} characters (limit ${MAX_VENDOR_PATH})`)
  return longest
}
