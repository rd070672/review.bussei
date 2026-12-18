import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { groupHomeArticles, entriesFromHome } from '../.vitepress/home-articles.mjs'
import { articleFields, fields, labelArticle } from '../.vitepress/fields.mjs'
import fieldPages from '../src/fields/[field].paths.mjs'

const source = readFileSync('src/index.md','utf8').split('## トピック記事').at(-1)
const entries = entriesFromHome(source)
const slugs = text => [...text.matchAll(/^\- \[.*?\]\(\/(.+?)\)$/gm)].map(m => m[1])

function checkHomeGroups(input, expected) {
  const page = groupHomeArticles(input)
  const [recent, older = ''] = page.split('## 過去の記事 {#articles}')
  const [initial, more = ''] = recent.split('<details class="more-articles">')
  assert.match(initial, /<details id="recent" class="recent-articles" open>/)
  assert.match(initial, /<summary>最新記事<\/summary>/)
  assert.deepEqual(slugs(initial), expected.slice(0, 12))
  assert.deepEqual(slugs(more), expected.slice(12, 30))
  assert.deepEqual(slugs(older), expected.slice(30))
  assert.equal(Boolean(more), expected.length > 12)
  assert.equal(Boolean(older), expected.length > 30)
  if (more) assert.ok(more.includes('<summary><span>さらに見る</span><span>折りたたむ</span></summary>'))
  return { more, older }
}

test('the home page shows 12 articles, expands to 30 and archives the rest', () => {
  checkHomeGroups(source, entries.map(e => e.slug))
})

test('adding a new article shifts both cutoffs and retains dates across groups', () => {
  const sample = entries.slice(0, 31).map(e => e.slug)
  const day = '### 2026年12月1日更新'
  const link = slug => '- [記事](' + slug + ')'
  const previous = [day, ...sample.slice(1).map(link)].join('\r\n')
  checkHomeGroups(previous, sample.slice(1))
  const updated = ['### 2027年1月1日更新', link(sample[0]), previous].join('\r\n')
  const { more, older } = checkHomeGroups(updated, sample)
  assert.ok(more.includes(day))
  assert.match(older, /::: details 2026年12月\s+### 2026年12月1日更新/)
})

test('short lists show only available articles and omit empty controls', () => {
  for (const count of [0, 1, 12, 13, 29]) {
    const sample = entries.slice(0, count).map(e => e.slug)
    const page = ['### 2026年12月1日更新', ...sample.map(slug => '- [記事](' + slug + ')')].join('\n')
    checkHomeGroups(page, sample)
  }
})

test('all articles have distinct labels and appear once under their primary field', () => {
  const pages = fieldPages.paths()
  assert.equal(pages.length,8)
  assert.equal(new Set(entries.map(e=>e.slug)).size, entries.length)
  for (const {params,content} of pages) {
    const expected = entries.filter(e=>e.field.id===params.field).map(e=>e.slug)
    assert.ok(expected.length)
    assert.deepEqual(slugs(content),expected)
  }
  for (const {slug,field} of entries) {
    const text = readFileSync('src/'+slug+'.md','utf8')
    const result = labelArticle(text,slug)
    assert.equal(result.split('<ArticleHeart />').length, 2, slug)
    const labels = articleFields(slug,text)
    assert.equal(new Set(labels).size,3)
    assert.equal(labels[0],field)
    assert.equal(result.split('class="field-badge ').length,4,slug)
    const metadata = result.split(/^## /m, 1)[0]
    assert.doesNotMatch(metadata, /参照論文数?|参照関連論文数|関連論文数/, slug)
    for (const line of metadata.split('\n').filter(line => /^\s*[-*] /.test(line))) {
      assert.match(line, /^\s*[-*] [^*：:　]+：(?:[^\s：:]|$)/, slug + ' ' + line.slice(0,32))
    }
    assert.doesNotMatch(metadata, /DOI（arXiv版）/,slug)
    if (text.includes('DOI（arXiv版）')) assert.match(metadata, /^- DOI：\[10\.48550\//m,slug)
    const author = metadata.search(/^- 著者(?:名)?[：:　 ]/m)
    const tags = metadata.search(/^- (?:\*\*)?タグ/m)
    const pos = metadata.indexOf('ラベル：')
    assert.doesNotMatch(metadata, /主要ラベル|副ラベル|field-badge [^"]*secondary|^- (?:\*\*)?トピック|^- 掲載誌：情報なし|^- ライセンス（/m,slug)
    if (metadata.includes('- DOI（掲載誌）')) assert.match(metadata, /^- 掲載誌：\S/m,slug)
    assert.ok(author < pos && (tags < 0 || tags > pos),slug)
  }
})

test('new articles use their own metadata without a manual assignment', () => {
  const slug = 'topic/2701/2027-01-01_new'
  const text = '# 超伝導のクーパー対\n\n- 著者　氏名\n- タグ　磁性、熱輸送'
  assert.deepEqual(articleFields(slug,text).map(f=>f.name), ['超伝導','熱・輸送','磁性'])
  assert.equal(fields.length,8)
  assert.match(labelArticle(text,slug), /著者[\s\S]*ラベル：[\s\S]*タグ/)
})

test('only the opening metadata is simplified, preserving figure credits and known journals', () => {
  const slug = 'topic/2701/2027-01-01_new'
  const ref = '[arXiv:2612.22296v1](https://arxiv.org/abs/2612.22296v1)'
  const header = '# 題名\n- トピック：テスト\n- ライセンス（' + ref + '）　[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)\n'
  const body = '\n## 図\n図1 ' + ref + '\n- トピック：本文\n- 参照論文：本文中の記述'
  const result = labelArticle(header + '- **参照論文数**: 5本\n- 掲載誌　情報なし' + body,slug)
  assert.ok(result.endsWith(body))
  assert.doesNotMatch(result,/情報なし|テスト|参照論文数/)
  assert.match(result,/- ライセンス：\[CC BY 4.0\]/)
  assert.match(labelArticle(header + '- 掲載誌　Nature Materials' + body,slug),/- 掲載誌：Nature Materials/)
})

test('normalize legacy metadata without changing the values or body', () => {
  const doi = '[10.48550/arXiv.2612.22296](https://doi.org/10.48550/arXiv.2612.22296)'
  const header = '# 題名\n- **執筆日:** 2026-12-16\n- **注目論文**: arXiv:2612.22296\n- DOI（arXiv版）　' + doi
  const body = '\n## 文献\n- DOI（arXiv版）　' + doi
  const result = labelArticle(header + '\n- 著者：**A. B.**\n- タグ:  結晶' + body,'topic/2612/example')
  assert.ok(result.includes('- 執筆日：2026-12-16\n- 注目論文：arXiv:2612.22296\n- DOI：' + doi))
  assert.ok(result.includes('- 著者：**A. B.**\n- ラベル：'))
  assert.ok(result.endsWith('- タグ：結晶' + body))
})
