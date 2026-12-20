import { readFileSync, writeFileSync } from 'node:fs'
const source = readFileSync('src/index.md','utf8')
import { entriesFromHome } from './home-articles.mjs'
// Persist the first listing date. Later edits must not move the publication date.
const file = '.vitepress/published.json'
const published = JSON.parse(readFileSync(file,'utf8'))
for(const {slug,date} of entriesFromHome(source.split('## トピック記事').at(-1))) {
  published[slug] ??= date.match(/\d+/g).map(n=>n.padStart(2,'0')).join('-')
}
const next = JSON.stringify(published,null,2)+'\n'
if(readFileSync(file,'utf8').replaceAll('\r\n','\n')!==next)writeFileSync(file,next)
const items = entriesFromHome(source.split('## トピック記事').at(-1)).map(({title, date, slug, field}) =>
  ({title, path:'/'+slug, detail:published[slug]+' ・ '+field.name}))
if (!items.length) throw new Error('ダイジェストの項目がありません')
writeFileSync('src/public/digest.json',JSON.stringify(items.slice(0,30),null,2)+'\n')
