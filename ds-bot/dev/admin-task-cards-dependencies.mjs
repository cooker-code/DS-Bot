// Reuse an existing dependency installation without installing or changing it.
// DS_BOT_DEPENDENCIES points to its package.json; only missing package imports
// fall back there. Harness public API packages still use harness-resolve.mjs.
import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
const anchor = pathToFileURL(process.env.DS_BOT_DEPENDENCIES).href
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) }
    catch (error) {
      if (error.code !== 'ERR_MODULE_NOT_FOUND' || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('@deepseek-ai/')) throw error
      return nextResolve(specifier, { ...context, parentURL: anchor })
    }
  },
})
