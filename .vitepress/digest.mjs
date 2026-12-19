import { readFileSync, writeFileSync } from 'node:fs'
const source = readFileSync('src/index.md','utf8')
import { entriesFromHome } from './home-articles.mjs'
const items = entriesFromHome(source.split('## トピック記事').at(-1)).map(({title, date, slug, field}) =>
  ({title, path:'/'+slug, detail:date.replace(/^### /,'').replace(/更新$/,'')+' ・ '+field.name}))
if (!items.length) throw new Error('ダイジェストの項目がありません')
writeFileSync('src/public/digest.json',JSON.stringify(items.slice(0,30),null,2)+'\n')
