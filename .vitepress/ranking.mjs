import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

// Keep the namespace and hash identical to ArticleHeart.vue. Never increment here.
export async function readLikes(slug, request = fetch) {
  const key = createHash('sha256').update(slug).digest('hex')
  const response = await request('https://abacus.jasoncameron.dev/get/bussei.jp-hearts/' + key, {
    signal: AbortSignal.timeout(8000)
  })
  if (response.status === 429) throw Object.assign(new Error('Rate limited'), { status: 429 })
  const data = await response.json()
  if (response.status === 404 && data?.error === 'Key not found') return 0
  if (!response.ok || !Number.isSafeInteger(data?.value) || data.value < 0) {
    throw new Error('Invalid response for ' + slug + ' (' + response.status + ')')
  }
  return data.value
}

export async function collect(articles, read = readLikes, pause = sleep) {
  const counts = {}
  let pending = articles.map(article => article.slug)
  for (let pass = 0; pass < 3 && pending.length; pass++) {
    if (pass) await pause(12000)
    const failed = []
    // The counter's reset window slides with each request. Leave a full
    // idle window after each group, and back off immediately on throttling.
    for (let i = 0; i < pending.length; i += 4) {
      if (i && i % 24 === 0) await pause(12000)
      let throttled = false
      await Promise.all(pending.slice(i, i + 4).map(async slug => {
        try {
          const count = await read(slug)
          if (count > 0) counts[slug] = count
        } catch (error) {
          if (error.status === 429) throttled = true
          failed.push(slug)
        }
      }))
      if (failed.length >= 12) throw new Error('Counter service unavailable')
      if (throttled) await pause(12000)
    }
    pending = failed
  }
  if (pending.length) throw new Error('Incomplete count for ' + pending.length + ' articles')
  return { updatedAt: new Date().toISOString(), counts }
}

export function rankArticles(articles, counts) {
  // The catalog is newest first. A stable sort preserves that order within ties.
  const rows = articles.map(article => ({ ...article, likes: counts[article.slug] }))
    .filter(row => Number.isSafeInteger(row.likes) && row.likes > 0)
    .sort((a, b) => b.likes - a.likes)
  let rank = 0
  return rows.map((row, i) => {
    if (row.likes !== rows[i - 1]?.likes) rank = i + 1
    return { ...row, rank }
  })
}
