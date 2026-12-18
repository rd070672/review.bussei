import { readFileSync } from 'node:fs'
import { entriesFromHome } from '../.vitepress/home-articles.mjs'

// Favorites and ranking use the same titles, fields and links as the home page.
export default {
  watch: ['./index.md'],
  load() {
    const source = readFileSync('src/index.md', 'utf8').split('## トピック記事').at(-1)
    return entriesFromHome(source).map(({ slug, title, field }) => ({
      slug, title, field: field.name
    }))
  }
}
