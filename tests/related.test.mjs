import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { renderArticle } from '../.vitepress/fields.mjs'
import { entriesFromHome } from '../.vitepress/home-articles.mjs'
import { addRelated, relatedArticles, selectRelated } from '../.vitepress/related.mjs'

test('each review keeps its title first and places one card between paper details and chapter 1', () => {
  const home = readFileSync('src/index.md', 'utf8').split('## トピック記事').at(-1)
  const items = entriesFromHome(home)
  const related = relatedArticles()
  assert.equal(related.size, items.length)
  for (const { slug } of items) {
    const target = related.get(slug)
    assert.notEqual(target.slug, slug)
    assert.ok(related.has(target.slug))
    assert.ok(target.description && target.description.length <= 100, slug)
    const page = renderArticle(readFileSync('src/' + slug + '.md', 'utf8'), slug)
    const result = addRelated(page, target)
    assert.doesNotMatch(result, /class="related-inline"/, slug)
    assert.equal(result.indexOf('# '), page.indexOf('# '), slug)
    assert.equal(result.match(/class="related-card"/g)?.length, 1, slug)
    const card = result.indexOf('<div class="related-card">')
    assert.ok(card > result.indexOf('<ArticleHeart />'), slug)
    assert.ok(!result.slice(0, card).trimEnd().endsWith('---'), slug)
    assert.match(result.slice(card), /^<div class="related-card"><a href="[^"]+"><span class="related-caption">関連記事<\/span><span class="related-title">.+?<\/span><span class="related-description">.+?<\/span>.*<\/a><\/div>\n\n## 1\. /)
    assert.equal(result.slice(result.search(/^## /m)), page.slice(page.search(/^## /m)), slug)
    assert.equal(result.split('href="/' + target.slug + '"').length, 2, slug)
    assert.equal(result.match(/<ArticleHeart/g).length, 1, slug)
  }
})

test('cards support new chapter titles and preserve later separators', () => {
  const target = { slug: 'topic/2612/example', title: '熱と電流', description: '熱と電流の関係を調べます。' }
  for (const separator of ['', '---\r\n\r\n']) {
    const intro = '# 熱輸送\r\n\r\n- 参照論文：5本\r\n\r\n'
    const body = '## 背景と動向\r\n\r\n本文\r\n\r\n---\r\n\r\n## 参考文献'
    const page = addRelated(intro + separator + body, target)
    assert.match(page, /参照論文：5本\n\n<div class="related-card">.*<\/div>\n\n## 背景と動向/)
    assert.ok(page.endsWith(body))
  }
})

test('a new review prefers a cited paper, skips itself and duplicate primary papers', () => {
  const entry = (slug, title, id, ref = '') => ({
    slug: 'topic/2701/' + slug, title, source: '# ' + title + '\n- DOI：10.48550/arXiv.' + id + '\n\n## 1. 背景\n' + ref
  })
  const articles = [
    entry('new', '結晶構造の探索', '2701.00101', 'https://arxiv.org/abs/2701.00202v3'),
    entry('dup', '結晶構造の探索', '2701.00101'),
    entry('old', '結晶生成と構造評価', '2701.00202'),
    entry('other', '磁壁の運動', '2701.00303')
  ]
  assert.equal(selectRelated(articles).get(articles[0].slug).slug, articles[2].slug)
  assert.equal(selectRelated(articles.slice(0, 2)).size, 0)
  assert.equal(addRelated('# 単独', undefined), '# 単独')
})
