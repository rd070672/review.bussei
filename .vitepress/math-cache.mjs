import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

// A definition can affect later TeX in the same MathJax instance. Always execute
// labels and tags too, but they do not change unrelated, unnumbered expressions.
const definitions = /\\(?:[egx]?def|let|(?:re)?new(?:command|environment)|providecommand|DeclareMathOperator|require|setcounter|definecolor|newcolumntype|configmacros|DeclarePairedDelimiter)\b/
const references = /\\(?:label|(?:eq)?ref|tag|notag|nonumber)\b|\\begin\{(?:equation|align|gather|multline)\}/
const valid = html => typeof html === 'string' && html.startsWith('<mjx-container ') &&
  html.endsWith('</mjx-container>') && !/data-mjx-error|<merror\b/.test(html)

function load(file, fingerprint) {
  if (file && existsSync(file)) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'))
      if (saved.fingerprint === fingerprint && Array.isArray(saved.entries)) {
        const cache = new Map(saved.entries)
        for (const [key, html] of cache) {
          if (typeof key !== 'string' || !valid(html)) throw Error('invalid entry')
        }
        return cache
      }
    } catch (e) {
      console.warn('[math] ignoring unreadable cache:', e.message)
    }
  }
  return new Map()
}

export function mathRendering(mode = process.env.MATH_CACHE ?? 'disk') {
  if (mode === 'off' || process.env.NODE_ENV !== 'production') return {}
  const file = mode === 'disk' ? '.cache/mathjax.json' : null
  const fingerprint = file && createHash('sha256')
    .update(readFileSync('package-lock.json'))
    .update(readFileSync('.vitepress/math-cache.mjs')).digest('hex')
  const previous = load(file, fingerprint)
  const current = new Map()
  let rendered = 0, restored = 0, hits = 0, skipped = 0

  function config(md) {
    const rules = md.renderer.rules
    let contextual = false
    for (const name of ['math_inline', 'math_block']) {
      const render = rules[name]
      if (!render) continue
      rules[name] = function (tokens, index, ...args) {
        const tex = tokens[index].content
        if (definitions.test(tex)) contextual = true
        if (contextual || references.test(tex)) {
          skipped++
          return render.call(this, tokens, index, ...args)
        }
        const key = name + ':' + tex
        if (current.has(key)) {
          hits++
          return current.get(key)
        }
        let html = previous.get(key)
        if (html === undefined) {
          html = render.call(this, tokens, index, ...args)
          rendered++
          if (!valid(html)) return html
        } else {
          restored++
        }
        current.set(key, html)
        return html
      }
    }
  }

  function buildEnd() {
    console.info('[math] rendered=' + rendered + ' restored=' + restored +
      ' repeated=' + hits + ' unique=' + current.size + ' contextual=' + skipped)
    if (!file || (restored === previous.size && current.size === restored)) return
    // Only keep formulas present in this build. Never leave a half-written cache.
    try {
      mkdirSync(dirname(file), { recursive: true })
      const tmp = file + '.' + process.pid + '.tmp'
      writeFileSync(tmp, JSON.stringify({ fingerprint, entries: [...current] }))
      renameSync(tmp, file)
    } catch (e) {
      console.warn('[math] skipping cache save:', e.message)
    }
  }

  return { config, buildEnd }
}
