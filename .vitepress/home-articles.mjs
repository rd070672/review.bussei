import { articleFields, badge } from './fields.mjs'

const RECENT_COUNT = 30

// Keep index.md as the single date-ordered list used by the publication scripts.
export function entriesFromHome(source) {
  const entries = []
  let date, month
  for (const line of source.trim().split(/\r?\n/)) {
    if (!line.trim() || line === '## トピック記事') continue
    const heading = /^### (\d{4}年\d{1,2}月)\d{1,2}日更新$/.exec(line)
    if (heading) {
      date = line
      month = heading[1]
      continue
    }
    const match = /^- \[(.+)\]\(([^)]+)\)$/.exec(line)
    if (!date || !match) throw new Error('ホームの記事一覧の形式を確認してください ' + line)
    const slug = match[2].replace(/^\//, '').replace(/\.md$/, '')
    entries.push({ date, month, title: match[1], slug, field: articleFields(slug)[0] })
  }
  return entries
}

export function renderLinks(entries) {
  return entries.map(({ date, title, slug, field }, i) => {
    const heading = entries[i-1]?.date === date ? '' : '\n' + date + '\n'
    return heading + '- [' + badge(field) + ' <span>' + title + '</span>](/' + slug + ')'
  }).join('\n')
}

export function groupHomeArticles(source, published = {}) {
  const entries = entriesFromHome(source).map(entry => {
    const first = published[entry.slug]
    if (!first) return entry
    const [year, month, day] = first.split('-').map(Number)
    const heading = year+'年'+month+'月'
    return {...entry, month:heading, date:'### '+heading+day+'日更新'}
  })
  const months = new Map()
  for (const entry of entries.slice(RECENT_COUNT)) {
    if (!months.has(entry.month)) months.set(entry.month, [])
    months.get(entry.month).push(entry)
  }
  const sections = [
    '<div class="explore-links"><a href="/explore">物質・手法・測定量で探す</a><a href="/explore#arxiv">arXiv 新着論文をすべて見る</a></div>\n',
    '<details id="recent" class="recent-articles" open>',
    '<summary>最新記事</summary>\n',
    renderLinks(entries.slice(0, RECENT_COUNT))
  ]
  sections.push('\n</details>\n')
  if (months.size) sections.push('## 過去の記事 {#articles}\n')
  for (const [month, entries] of months) {
    sections.push(`::: details ${month}`, renderLinks(entries), '\n:::\n')
  }
  return sections.join('\n')
}
