// The page's script, with prismarine-viewer and its three.js from the checkout.
import { build, type Plugin } from 'esbuild'
import { join, relative, resolve } from 'node:path'
import { VIEWER } from './viewer.ts'

const WEB = join(import.meta.dirname, '../web')
const LIB = join(VIEWER, 'viewer/lib')

/** What the viewer's own webpack.config.js replaces for the browser. */
const viewer: Plugin = {
  name: 'viewer',
  setup (build) {
    build.onResolve({ filter: /^prismarine-viewer\// }, ({ path, kind }) => build.resolve(`./${path.slice('prismarine-viewer/'.length)}`, { kind, resolveDir: VIEWER }))
    // one copy for the page, the viewer and three's examples
    build.onResolve({ filter: /^three$/ }, ({ pluginData }) => pluginData === 'known' ? undefined : build.resolve('three', { kind: 'import-statement', resolveDir: VIEWER, pluginData: 'known' }))
    build.onResolve({ filter: /^\.{1,2}\/.*(utils|utils\.electron\.js|gamepad)$/ }, ({ path, resolveDir }) => {
      const module = relative(LIB, resolve(resolveDir, path))
      // it moves a bot of its own with the keys
      if (module === 'gamepad') return { path: module, namespace: 'none' }
      return module === 'utils' || module === 'utils.electron.js' ? { path: join(LIB, 'utils.web.js') } : undefined
    })
    build.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'exports.GamepadService = class { listen () {} }' }))
  }
}

export async function bundlePage (): Promise<Uint8Array> {
  const { outputFiles } = await build({
    entryPoints: [join(WEB, 'main.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    sourcemap: 'inline',
    logLevel: 'warning',
    define: { global: 'globalThis', __dirname: '"/"' },
    inject: [join(WEB, 'globals.ts')],
    // the viewer has no node_modules of its own for these
    nodePaths: [join(import.meta.dirname, '../node_modules')],
    plugins: [viewer]
  })
  return outputFiles[0]!.contents
}
