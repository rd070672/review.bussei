import {classify} from './research.mjs'
import points from './key-points.json' with {type:'json'}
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
  return { slug, title, primary, journal, references, fields, weights, keywords, topics:classify(source) }
}

// Describe the relationship or the main finding, never a mid-paragraph sentence.
function excerpt(article,other){
 const finding=points[article.slug]?.[0]
 if(finding&&finding.length<=100)return finding
 const {material,method,quantity}=article.topics
 const shared=[...material,...method,...quantity].filter(k=>Object.values(other.topics).some(v=>Array.isArray(v)&&v.includes(k)))
 if(shared.length)return '共通のテーマ　'+[...new Set(shared)].slice(0,3).join('・')
 const items=[material[0],method[0],quantity[0]].filter(Boolean)
 if(items.length)return '対象と手法　'+items.join('・')
 const fields=articleFields(article.slug).map(f=>f.name)
 return '関連分野　'+fields.join('・')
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
