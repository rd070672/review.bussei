import { readFileSync } from 'node:fs'
import catalog from '../../src/articles.data.mjs'
import { rankArticles } from '../ranking.mjs'

export default {
  watch: ['../../src/index.md', '../../src/public/ranking.json'],
  load() {
    const { updatedAt, counts } = JSON.parse(readFileSync('src/public/ranking.json', 'utf8'))
    const date = new Intl.DateTimeFormat('ja-JP', {
      dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Tokyo'
    }).format(new Date(updatedAt))
    return { updatedAt, date, rows: rankArticles(catalog.load(), counts) }
  }
}
