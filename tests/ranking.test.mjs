import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { collect, rankArticles, readLikes } from '../.vitepress/ranking.mjs'
import catalog from '../src/articles.data.mjs'

const articles = catalog.load()
const [a, b, c, d] = articles
const noWait = async () => {}

test('read the same counter as ArticleHeart without sending a vote', async () => {
  const key = createHash('sha256').update(a.slug).digest('hex')
  assert.equal(await readLikes(a.slug, async url => {
    assert.equal(url, 'https://abacus.jasoncameron.dev/get/bussei.jp-hearts/' + key)
    return Response.json({ value: 19 })
  }), 19)
  assert.equal(await readLikes(b.slug, async () =>
    Response.json({ error: 'Key not found' }, { status: 404 })), 0)
  for (const status of [404, 429, 500]) {
    await assert.rejects(readLikes(b.slug, async () => Response.json({}, { status })))
  }
  for (const value of [-1, null, 1.5, '2']) {
    await assert.rejects(readLikes(b.slug, async () => Response.json({ value })))
  }
})

test('rank positive likes only, retain catalog order on ties and skip shared places', () => {
  const rows = rankArticles(articles, {
    [a.slug]: 1, [b.slug]: 5, [c.slug]: 0, [d.slug]: 5, stale: 88
  })
  assert.deepEqual(rows, [
    { ...b, likes: 5, rank: 1 }, { ...d, likes: 5, rank: 1 }, { ...a, likes: 1, rank: 3 }
  ])
  assert.deepEqual(rankArticles(articles, {}), [])
})

test('allow a full idle window every 24 reads and retry only missing results', async () => {
  const waits = []
  const calls = []
  const snapshot = await collect(articles.slice(0, 49), async slug => {
    calls.push(slug)
    if (slug === a.slug && calls.length === 1) throw new Error('timeout')
    return slug === a.slug ? 8 : 0
  }, async ms => waits.push([calls.length, ms]))
  assert.deepEqual(waits, [[24, 12000], [48, 12000], [49, 12000]])
  assert.equal(calls.length, 50)
  assert.deepEqual(snapshot.counts, { [a.slug]: 8 })
})

test('throttle before more reads and never generate a partial snapshot', async () => {
  const waits = []
  await assert.rejects(collect([a,b,c,d], async slug => {
    if (slug === c.slug) throw Object.assign(new Error(), { status: 429 })
    return 5
  }, async ms => waits.push(ms)), /Incomplete count/)
  assert.ok(waits.includes(12000))
  await assert.rejects(collect(articles, async () => { throw new Error() }, noWait), /unavailable/)
})
