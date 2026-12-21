import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import dates from '../.vitepress/arxiv-dates.json' with { type: 'json' }
import { renderArticle } from '../.vitepress/fields.mjs'
import { entriesFromHome } from '../.vitepress/home-articles.mjs'

test('show the review date below the title, separately from the submission date and both DOIs', () => {
  const slug = 'topic/2612/2026-12-17_identifying-layers-in-thermal-networks'
  const page = renderArticle(readFileSync('src/' + slug + '.md', 'utf8'), slug)
  const head = page.split(/^## /m)[0]
  assert.ok(head.includes('- arXiv 投稿日：' + dates['2612.27123']))
  assert.doesNotMatch(head, /- 執筆日|^- 公開日/m)
  assert.match(head, /- DOI：\[10\.48550\/arXiv\.2612\.27123\].*\n- ライセンス：\[非独占的配信許諾\]\(https:\/\/arxiv\.org\/licenses\/nonexclusive-distrib\/1\.0\/\)/)
  assert.match(head.trimEnd(), /- 掲載誌：IEEE Transactions on Power Electronics\n- DOI（掲載誌）：\[10\.1109\/TPEL\.2026\.3764583\].*$/)
  assert.match(head, /^# [^\n]+\s*<div class="article-byline"><span class="article-written">記事公開日：<time datetime="2026-12-17">2026-12-17<\/time><\/span><a class="article-share-x no-icon".*<\/a><\/div>\s*<ArticleHeart \/>/)
  assert.equal(page.match(/article-written/g)?.length, 1)
  // The second heart is in the theme footer, outside the Markdown content.
  assert.doesNotMatch(page, /<ArticleHeart bottom/)
})

test('a cited paper cannot supply a missing main paper date', () => {
  const body = '## 文献\n- DOI：[10.48550/arXiv.2612.27123](https://doi.org/10.48550/arXiv.2612.27123)'
  const article = '# 題名\n\n- **執筆日**: 2026年4月2日\n- 掲載誌　情報なし\n\n' + body
  const page = renderArticle(article, 'focus/example')
  assert.doesNotMatch(page, /投稿日：|公開日：|掲載誌：/)
  assert.ok(page.includes(body))
  assert.match(page, /執筆日：<time datetime="2026-04-02">2026-04-02<\/time>/)
})

test('each article shares its full title and canonical URL in a single X intent', () => {
  const home = readFileSync('src/index.md', 'utf8').split('## トピック記事').at(-1)
  for (const { slug } of entriesFromHome(home)) {
    const source = readFileSync('src/' + slug + '.md', 'utf8')
    const html = renderArticle(source, slug)
    const links = [...html.matchAll(/class="article-share-x no-icon" href="([^"]+)"/g)]
    assert.equal(links.length, 1, slug)
    const intent = new URL(links[0][1].replaceAll('&amp;', '&'))
    assert.equal(intent.origin + intent.pathname, 'https://x.com/intent/tweet')
    assert.equal(intent.searchParams.get('text'), source.match(/^# (.+)$/m)[1].trim())
    assert.equal(intent.searchParams.get('url'), 'https://review.bussei.jp/' + slug)
    assert.ok(html.indexOf('article-share-x') < html.indexOf('<ArticleHeart />'))
  }
})
