import { readFileSync } from 'node:fs'
import { fields, badge } from '../../.vitepress/fields.mjs'
import { entriesFromHome, renderLinks } from '../../.vitepress/home-articles.mjs'

export default {
  paths() {
    const source = readFileSync('src/index.md', 'utf8').split('## トピック記事').at(-1)
    const entries = entriesFromHome(source)
    return fields.map(field => {
      const selected = entries.filter(entry => entry.field.id === field.id)
      const menu = fields.map(f => f === field ? badge(f) :
        '[' + badge(f, true) + '](/fields/' + f.id + ')').join(' ')
      return {
        params: { field: field.id },
        content: [
          '# ' + field.name,
          '分野別記事　' + selected.length + '件 ・ 新しい順',
          menu,
          renderLinks(selected)
        ].join('\n\n')
      }
    })
  }
}
