// File links in a Bot's text, read as DSH's chat reads them: a Markdown link (or image) to
// a path, with an optional #L12 or #L12-L20. A relative path names a file in the folder of
// the Session that wrote it, and DSH opens it from the folder of the Session that shows it.
// Text that goes on to another Session (a group, another Bot) may land in another folder,
// so its relative file links are made absolute first.
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'

// Code is left as written: a link there is an example, not a link.
const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/g
const LINK = /(!?\[[^\]\n]*\]\()(<[^<>\n]*>|[^\s()<>]+)((?:\s+"[^"\n]*")?\))/g
const ABSOLUTE = /^(?:\/|[A-Za-z]:[\\/])/
const SCHEME = /^[a-z][a-z\d+.-]*:/i
const existsFileTarget = path => existsSync(path) || existsSync(path.replace(/:\d+(?::\d+)?$/, ''))

function fileTarget(destination, folder) {
  destination = destination.startsWith('<') ? destination.slice(1, -1) : destination
  const hash = destination.indexOf('#')
  const target = hash < 0 ? destination : destination.slice(0, hash)
  const fragment = hash < 0 ? '' : destination.slice(hash)
  if (target === '' || target.includes('?') || (fragment !== '' && !/^#L[1-9]\d*(?:-L[1-9]\d*)?$/.test(fragment))) return undefined
  let path
  try {
    // A model can write an existing filesystem path with a literal %2F.
    // Preserve that exact file before treating the destination as URL encoding.
    path = target.includes('%') && (ABSOLUTE.test(target) || folder) && existsFileTarget(ABSOLUTE.test(target) ? target : resolve(folder, target))
      ? target : decodeURIComponent(target)
  } catch {
    return undefined
  }
  const control = [...path].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  if (control || /^[\\/]{2}/.test(path) || (!ABSOLUTE.test(path) && SCHEME.test(path))) return undefined
  return { path, fragment }
}

// File checks read the same decoded destination that the chat opens.
export function fileLinks(text) {
  return text.split(CODE).flatMap((part, index) => index % 2 === 1 ? [] :
    [...part.matchAll(LINK)].map(match => fileTarget(match[2])?.path).filter(path => path !== undefined))
}

// DSH decodes the link back to the path, so `%` and what would end the link are escaped.
// `#` and `?` end the path part in `fileTarget` above (a fragment, a query), so a file
// whose name contains either has to be encoded here: this function writes the destination
// that `fileTarget` later reads, and an unencoded `#` or `?` turned a link that worked
// before it was made absolute into one that no longer resolves at all.
const href = path => path.replace(/\\/g, '/').replace(/[%\s()<>#?]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)

export function absoluteLinks(text, folder) {
  if (typeof text !== 'string' || !folder || !text.includes('](')) return text
  return text.split(CODE).map((part, index) => (index % 2 === 1 ? part : part.replace(LINK, (whole, open, destination, close) => {
    const file = fileTarget(destination, folder)
    if (!file || file.path.startsWith('~')) return whole
    if (ABSOLUTE.test(file.path)) {
      const raw = destination.startsWith('<') ? destination.slice(1, -1) : destination
      return raw.includes('%') && existsFileTarget(file.path) ? `${open}${href(file.path)}${file.fragment}${close}` : whole
    }
    return `${open}${href(resolve(folder, file.path))}${file.fragment}${close}`
  }))).join('')
}
