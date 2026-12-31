import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assigned from './article-fields.json' with { type: 'json' }
import journals from './journals.json' with { type: 'json' }
import arxivDates from './arxiv-dates.json' with { type: 'json' }

import published from './published.json' with { type: 'json' }
import points from './key-points.json' with { type: 'json' }

export const siteOrigin = 'https://review.bussei.jp'

// IDs stay stable in URLs, while names are shared by menus and badges.
export const fields = [
  ['magnetism', '磁性', /磁性|磁気|磁化|スピン|マグノン|磁壁|磁場|磁石|強磁|反強磁|磁歪/g],
  ['superconductivity', '超伝導', /超伝導|クーパー対|ジョセフソン|超流動|ニッケレート|BCS/g],
  ['quantum', '量子物性', /量子|電子|バンド|励起子|絶縁体|トポロジ|軌道|強相関|半導体|分極|光学/g],
  ['materials', '材料科学', /材料|合金|結晶|金属|構造|界面|酸化物|薄膜|電池|触媒|弾性|転位|ガラス|塑性|合成/g],
  ['transport', '熱・輸送', /熱|輸送|拡散|伝導率|電流|フォノン|格子振動|電気抵抗|流体|流れ/g],
  ['measurement', '計測', /計測|測定|観測|分光|顕微鏡|回折|光電子|中性子|X線|散乱|実験|検出|ARPES/g],
  ['learning', '機械学習', /機械学習|深層学習|ニューラル|強化学習|生成モデル|情報学|AI|MLIP|GNN|LLM|予測|学習/g],
  ['statistical', '統計物理', /統計|揺らぎ|ゆらぎ|相転移|臨界|集団|非平衡|エントロピー|動力学|細胞|緩和|確率|乱雑|モンテカルロ|ソフトマター/g]
].map(([id, name, match]) => ({ id, name, match }))

const byName = new Map(fields.map(field => [field.name, field]))
const cache = new Map()
export function articleFields(slug, source) {
  const names = assigned[slug]
  if (names) {
    if (names.length !== 3 || new Set(names).size !== 3 || names.some(name => !byName.has(name))) {
      throw new Error('分野ラベルを確認してください ' + slug)
    }
    return names.map(name => byName.get(name))
  }
  if (source === undefined) {
    if (cache.has(slug)) return cache.get(slug)
    if (!/^(topic|focus)\/[\w./-]+$/.test(slug) || slug.includes('..')) {
      throw new Error('記事パスを確認してください ' + slug)
    }
    source = readFileSync(resolve('src', slug + '.md'), 'utf8')
  }
  // New articles, including handwritten ones, get labels without a database on CI.
  const title = source.match(/^# (.+)$/m)?.[1] ?? ''
  const tags = source.split('\n', 35).filter(l => /タグ|トピック|分野/.test(l)).join(' ')
  // A technique or a probe does not determine the subject of a paper.
  const context = text => text
    .replace(/(?:ヘリウム|中性子|核)?スピンエコー(?:分光)?/g, '分光')
  const scores = fields.map(field => {
    const hits = text => new Set(context(text).match(field.match)).size
    return { field, score: 12 * hits(title) + 5 * hits(tags) + hits(source.slice(0, 4500)) }
  })
  // In sparse metadata, prefer broad fields to a highly specific subject.
  for (const [index, bonus] of [[3, .3], [7, .2], [2, .1]]) scores[index].score += bonus
  const result = scores.sort((a,b) => b.score - a.score).slice(0,3).map(x => x.field)
  cache.set(slug, result)
  return result
}

export function badge(field, secondary = false) {
  return '<span class="field-badge field-' + field.id + (secondary ? ' secondary' : '') + '">' + field.name + '</span>'
}

// Limit punctuation changes to known opening fields. A value can itself
// contain colons, Markdown emphasis, arXiv IDs and URLs.
const headerField = /^(\s*(?:[-*] )?)(?:\*\*)?(執筆日|作成日|対象期間|注目論文|主論文|アンカー論文|anchor ?論文|DOI(?:（掲載誌）)?|ライセンス|掲載誌|著者名?|タグ|トピック|参照論文数?|参照関連論文数|関連論文数|分野|対象分野|公開形態|図の出典|要旨|この記事の中心的な問い|main-area|sub-area|method-tag)(?:\*\*)?(?:[　 ]*[：:][　 ]*|[　 ]+|$)/
const legacyTags = /^- (?:AI-for-science|materials-informatics|Materials Synthesis and Processing|Computation and Theory|Devices and Functional Materials|Superconductivity and Strongly Correlated Systems|Phonons and Thermal Properties|Multiphysics and Coupled Phenomena|Electronic Structure)[, /]/

function formatHeaderLine(line) {
  if (legacyTags.test(line)) return '- タグ：' + line.slice(2)
  return line
    .replace(/^([-*] )\*\*([^*：:]+)[：:]\*\*/, '$1**$2**：')
    .replace(/^((?:[-*] )?(?:\*\*)?)DOI（arXiv版）/, '$1DOI')
    .replace(/^([-*] )ライセンス（(?:\[arXiv:[\d.v]+\]\(https:\/\/arxiv\.org\/abs\/[\d.v]+\)|掲載誌版)）/, '$1ライセンス')
    .replace(headerField, '$1$2：')
    .replace(/^([-*] ライセンス：\[(?:\*\*)?)arXiv (?=非独占的配信許諾)/, '$1')
}

function articleHeader(lines) {
  const top = lines.map(formatHeaderLine).filter(line =>
    !/^[-*] トピック：/.test(line) &&
    !/^\s*(?:[-*] )?(?:参照論文数?|参照関連論文数|関連論文数)：/.test(line) &&
    !/^[-*] 掲載誌：(?:情報なし|不明|未掲載|未確認|なし|N\/A|-)?\s*$/i.test(line)
  )
  const start = top.findIndex(line => /^[-*] (?:掲載誌|DOI（掲載誌）)：/.test(line))
  if (start < 0) return top

  // Keep the journal and its DOI together at the end of the same metadata list.
  let end = start
  while (end < top.length && /^[-*] /.test(top[end])) end++
  const block = top.slice(start, end)
  const journal = block.find(line => /^[-*] 掲載誌：/.test(line))
  const link = block.find(line => /^[-*] DOI（掲載誌）：/.test(line))
  const doi = link?.match(/\[(10\.[^\]]+)\]/)?.[1]
  const name = doi && journals[doi.toLowerCase()]
  const rest = block.filter(line => line !== journal && line !== link)
  if (journal) rest.push(journal)
  else if (name) rest.push('- 掲載誌：' + name)
  if (link) rest.push(link)
  top.splice(start, block.length, ...rest)
  return top
}

export function labelArticle(source, slug) {
  const row = 'ラベル：' + articleFields(slug, source)
    .map(field => '[' + badge(field) + '](/fields/' + field.id + ')').join(' ')
  const body = source.split(/\r?\n/)
  const firstSection = body.findIndex(l => l.startsWith('## '))
  const top = articleHeader(body.splice(0, firstSection < 0 ? 36 : firstSection))
  const lines = top.concat(body)
  const author = top.findIndex(l => /^[-*] 著者名?：/.test(l))
  const tag = top.findIndex(l => /^(?:[-*] )?タグ：/.test(l))
  if (author >= 0) {
    if (tag >= 0 && tag < author) {
      const [original] = lines.splice(tag, 1)
      lines.splice(author, 0, '- ' + row, '- ' + original.replace(/^[-*] /,''))
    } else {
      lines.splice(author+1, 0, '- ' + row)
    }
  } else if (tag >= 0) {
    lines.splice(tag, 0, '- ' + row)
  } else {
    const meta = top.findIndex(l => /^(?:[-*] )?(?:\*\*)?(執筆日|作成日|対象期間)/.test(l))
    const bullet = lines[meta]?.match(/^[-*] /)?.[0]
    if (bullet) lines.splice(meta+1, 0, bullet + row)
    else lines.splice(meta >= 0 ? meta+1 : Math.max(0, top.findIndex(l => l.startsWith('# '))+1), 0, '', row, '')
  }
  const heading = lines.findIndex(line => line.startsWith('# '))
  lines.splice(heading + 1, 0, '', '<ArticleHeart />', '')
  return lines.join('\n')
}

function shareOnX(title, slug) {
  const intent = new URL('https://x.com/intent/tweet')
  intent.searchParams.set('text', title)
  intent.searchParams.set('url', new URL('/' + slug, siteOrigin).href)
  return `<a class="article-share-x no-icon" href="${intent.href.replaceAll('&', '&amp;')}"`
    + ' target="_blank" rel="noopener noreferrer" aria-label="Xで共有" title="Xの投稿画面を新しいタブで開く">'
    + '<span class="vpi-social-x" aria-hidden="true"></span>で共有</a>'
}

// Show the review date under the title, separately from the paper's submission date.
export function renderArticle(source, slug) {
  // arXiv reference titles are HTML-escaped. Convert only unambiguous
  // notation in link labels. Never decode arbitrary entities as markup.
  const article = labelArticle(source, slug).replace(/\[[^\]\n]+?\]\(https:\/\/(?:arxiv\.org|doi\.org)\//g,
    label => label.replace(/&#36;(&#95;(\d+)|s&#95;&#92;pm|[A-Za-zα-ω])&#36;/g,
      (_, token, digits) => digits ? digits.replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[d]) : token === 's&#95;&#92;pm' ? 's±' : token))
  const section = article.search(/^## /m)
  const header = article.slice(0, section < 0 ? article.length : section)
  const written = /^([-*] )?執筆日：(\d{4})[-年](\d{1,2})[-月](\d{1,2})日?[ \t]*$/m.exec(header)
  const id = header.match(/^(?:[-*] )?DOI：.*?10\.48550\/arXiv\.(\d{4}\.\d{4,5})/im)?.[1]
  const submitted = id && arxivDates[id]
  const title = header.match(/^# (.+)$/m)?.[1].trim()
  let date = ''
  let content = article
  if (written) {
    const [, bullet, year, month, day] = written
    const iso = published[slug] || [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
    // arXiv dates are UTC. Never substitute the review date for a missing submission date.
    content = submitted
      ? article.replace(written[0], (bullet ?? '') + 'arXiv 投稿日：' + submitted + (bullet ? '' : '  '))
      : article.replace(written[0] + '\n', '')
    date = `<span class="article-written">${published[slug] ? '記事公開日' : '執筆日'}：<time datetime="${iso}">${iso}</time></span>`
  }
  const byline = `<div class="article-byline">${date}${title ? shareOnX(title, slug) : ''}</div>`
  const rows = points[slug] ?? conclusionLines(source)
  const summary = rows.length ? '\n\n<aside class="findings">\n\n**この記事でわかること**\n\n' +
    rows.map(line => '- ' + line).join('\n') + '\n\n</aside>\n' : ''
  return content.replace('<ArticleHeart />', byline + '\n\n<ArticleHeart />' + summary)
}

// Use the opening sentence of each of the three conclusion paragraphs.
function conclusionLines(source) {
  const section = source.split(/^## (?:\d+[.．]\s*)?(?:総括|まとめ|結論)[^\n]*$/m)[1]?.split(/^## /m)[0]
  if (!section) return []
  const rows = section.trim().split(/\n\s*\n/).map(p => p.trim().split(/(?<=。)/)[0])
    .filter(line => /^[\p{L}0-9「]/u.test(line) && line.endsWith('。') && !/[\n<>$*\[\]#]/.test(line))
  if (rows.length === 3 && rows.every(line => {
    const length = Array.from(line).length
    return length >= 14 && length <= 36
  })) return rows
  // Preserve the summaries of older reviews written under the previous limits.
  const legacy = rows.filter(line => line.length >= 18 && line.length <= 110)
  return legacy.length >= 3 ? legacy.slice(0, 3) : []
}
