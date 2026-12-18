import { readFileSync } from 'node:fs'
import { entriesFromHome } from './home-articles.mjs'
import { articleFields } from './fields.mjs'
import editorial from './related-picks.json' with { type: 'json' }

function terms(text) {
  const tokens = text.normalize('NFKC').toLowerCase().match(/[一-龯々]{2,}|[ァ-ヺー]{2,}|[a-z][a-z0-9]{1,}/g) ?? []
  const result = []
  for (const token of tokens) {
    result.push(token)
    if (/^[ァ-ヺー]/.test(token) && token.length > 5) {
      for (let i = 5; i <= token.length; i++) result.push(token.slice(i-5, i))
    }
    // Compound words such as 格子熱伝導率 and 熱伝導 share shorter terms.
    if (/^[一-龯]/.test(token) && token.length > 2) {
      for (let i = 1; i < token.length; i++) result.push(token.slice(i-1, i+1))
      for (let i = 3; i <= token.length; i++) result.push(token.slice(i-3, i))
    }
  }
  return result
}

function describe({ slug, title, source }) {
  const header = source.split(/^## /m, 1)[0]
  const primary = header.match(/10\.48550\/arxiv\.(\d{4}\.\d{4,5})/i)?.[1]
  const journal = header.match(/DOI（掲載誌）.*?\[(10\.[^\]]+)\]/)?.[1]?.toLowerCase()
  const references = new Set(Array.from(source.matchAll(/(?:arxiv\.org\/(?:abs|pdf|html)\/|arxiv[:.])(\d{4}\.\d{4,5})/gi), m => m[1]))
  const tags = header.split('\n').filter(line => /^[-*] (?:\*\*)?(?:タグ|トピック|分野)/.test(line)).join(' ')
  const heading = source.match(/^# (.+)$/m)?.[1] ?? title
  const prose = source.split(/^## (?:参考|文献)/m, 1)[0].slice(0, 6500)
    .replace(/\[([^\]\n]*)\]\([^)]+\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/^(?:図|表|模式図|概念図)\s*[\d０-９　].*$/gm, '')
    .split(/\r?\n/).filter(line => /^[一-龯ァ-ヺA-Za-z0-9「『]/.test(line) && line.includes('。'))
    .join('\n')
  const weights = new Map()
  function add(text, weight) {
    for (const term of new Set(terms(text))) weights.set(term, (weights.get(term) ?? 0) + weight)
  }
  add(title + ' ' + heading, 6)
  add(tags.replace(/[a-z]+( [a-z]+)+/gi, ''), 5)
  const keywords = new Set(weights.keys())
  for (const term of terms(prose)) weights.set(term, Math.min(12, (weights.get(term) ?? 0) + 1))
  const fields = articleFields(slug, source).map(field => field.id)
  return { slug, title, primary, journal, references, fields, weights, keywords, prose }
}

// Extract a complete sentence that uses the terms shared by the two reviews.
function excerpt(article, other) {
  let best = '', score = -1
  const titleTerms = new Set(terms(article.title))
  for (const [sentence] of article.prose.matchAll(/[^。\n]+。/g)) {
    if (sentence.length < 28 || sentence.length > 96 || /[<>{}$\\|\x60#*]|[\[\]：]|^\d{4}\.\d{4}|https?:|図\s*\d|表\s*\d|arXiv:|Fig\.|この|その|彼ら|上記|以下|前述|本論文|本研究|同図|[?？]/i.test(sentence)) continue
    if (/^(?:特に|結果|こうした|他方|最後に|[ (（]|図|表\s|模式図|第[一二三四五六七八九十0-9]|すなわち|これ|それ|この|その|そこ|ここ|さらに|また|しかし|つまり|一方|したがって|例えば|たとえば|ただし|だが|ところが|次に|本稿|本記事|彼ら|注目論文|主論文|前者|後者|」|）|、)/.test(sentence)) continue
    if (['「」', '（）', '()'].some(([l, r]) => sentence.split(l).length !== sentence.split(r).length)) continue
    let value = 0
    for (const word of new Set(terms(sentence))) {
      if (titleTerms.has(word)) value += 2
      value += 18 * (other.weights.get(word) ?? 0)
    }
    value /= Math.sqrt(sentence.length)
    if (value > score) {
      best = sentence
      score = value
    }
  }
  return best
}

export function selectRelated(entries, { links = {}, summaries = {} } = {}) {
  const articles = entries.map(describe)
  // TF-IDF cosine similarity. Downweight terms that appear in many reviews.
  const frequency = new Map()
  for (const { weights } of articles) {
    for (const term of weights.keys()) frequency.set(term, (frequency.get(term) ?? 0) + 1)
  }
  for (const { weights } of articles) {
    let sum = 0
    for (const [term, tf] of weights) {
      const weight = tf * Math.log(articles.length / frequency.get(term))
      weights.set(term, weight)
      sum += weight ** 2
    }
    const norm = Math.sqrt(sum) || 1
    for (const [term, value] of weights) weights.set(term, value / norm)
  }

  // Accumulate only shared terms. Compute similarities once for the entire build.
  const postings = new Map()
  for (const article of articles) {
    for (const [term, value] of article.weights) {
      if (frequency.get(term) < 2) continue
      if (!postings.has(term)) postings.set(term, [])
      postings.get(term).push([article, value])
    }
  }
  const choices = new Map()
  for (const a of articles) {
    const matches = new Map()
    for (const [term, weight] of a.weights) {
      for (const [b, value] of postings.get(term) ?? []) {
        const bonus = a.keywords.has(term) && b.keywords.has(term) ? 2 : 1
        matches.set(b, (matches.get(b) ?? 0) + weight * value * bonus)
      }
    }
    let best, high = -1
    for (const b of articles) {
      if (a.slug === b.slug || (a.primary && a.primary === b.primary) || (a.journal && a.journal === b.journal)) continue
      if (links[a.slug] === b.slug) {
        best = b
        break
      }
      let score = matches.get(b) ?? 0
      if (a.fields[0] === b.fields[0]) score += 0.018
      for (const field of a.fields) if (b.fields.includes(field)) score += 0.005
      for (const id of a.references) {
        if (b.references.has(id)) score += id === a.primary || id === b.primary ? 0.45 : 0.04
      }
      if (score > high) {
        high = score
        best = b
      }
    }
    if (!best) continue
    const description = summaries[best.slug] || excerpt(best, a)
    choices.set(a.slug, { slug: best.slug, title: best.title, description })
  }
  return choices
}

let related
export function relatedArticles() {
  if (!related) {
    const home = readFileSync('src/index.md', 'utf8').split('## トピック記事').at(-1)
    const entries = entriesFromHome(home).filter(({ slug }) => /^(topic|focus)\/[\w/-]+$/.test(slug))
    related = selectRelated(entries.map(({ slug, title }) => ({
      slug, title, source: readFileSync('src/' + slug + '.md', 'utf8')
    })), editorial)
  }
  return related
}

function escapeText(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('{', '&#123;').replaceAll('}', '&#125;')
}

export function addRelated(article, target) {
  if (!target) return article
  const title = escapeText(target.title)
  const path = '/' + target.slug
  const card = '<div class="related-card"><a href="' + path + '">'
    + '<span class="related-caption">関連記事</span>'
    + '<span class="related-title">' + title + '</span>'
    + (target.description ? '<span class="related-description">' + escapeText(target.description) + '</span>' : '')
    + '<span class="related-arrow" aria-hidden="true">→</span></a></div>'
  // Older reviews separate the paper details from chapter 1 with a rule.
  // Replace only that rule, leaving the chapter text and later rules intact.
  const start = article.search(/^##[ \t]+/m)
  if (start < 0) return article + '\n\n' + card
  const intro = article.slice(0, start).trimEnd().replace(/\n---$/, '').trimEnd()
  return intro + '\n\n' + card + '\n\n' + article.slice(start)
}
