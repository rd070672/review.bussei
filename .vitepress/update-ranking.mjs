import { writeFileSync } from 'node:fs'
import catalog from '../src/articles.data.mjs'
import { collect } from './ranking.mjs'

async function publishedRanking() {
  const response = await fetch('https://review.bussei.jp/ranking.json', {
    cache: 'no-store', signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  const { updatedAt, counts } = await response.json()
  if (!Number.isFinite(Date.parse(updatedAt)) || !counts || typeof counts !== 'object' ||
      Array.isArray(counts) || !Object.values(counts).every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error('Invalid saved ranking')
  }
  return { updatedAt, counts }
}

let snapshot
if (!process.argv.includes('--reuse')) {
  try {
    const articles = catalog.load()
    console.log('Reading shared likes for', articles.length, 'articles')
    snapshot = await collect(articles)
  } catch (error) {
    console.warn('::warning::' + error.message + '. Keeping the last complete ranking.')
  }
}

// Pushes reuse the last complete count without changing its timestamp.
// On a failed refresh, prefer the published snapshot to the bundled one.
if (!snapshot) {
  try {
    snapshot = await publishedRanking()
  } catch (error) {
    console.warn('::warning::Using bundled ranking. ' + error.message)
  }
}
if (snapshot) {
  writeFileSync('src/public/ranking.json', JSON.stringify(snapshot, null, 2) + '\n')
  console.log(snapshot.updatedAt, Object.keys(snapshot.counts).length, 'articles with likes')
}
