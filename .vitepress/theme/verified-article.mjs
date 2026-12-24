import {readFileSync, existsSync, realpathSync} from 'node:fs'
import {join, relative, resolve, sep} from 'node:path'
import {createHash} from 'node:crypto'

function digest(file, text) {
  const raw = readFileSync(file)
  return createHash('sha256').update(text ? raw.toString('utf8').replaceAll('\r\n','\n') : raw).digest('hex')
}

// Only the exact article and local figures seen by the reviewer are eligible.
export function verifiedArticle(root, path) {
  if (!/^(topic|focus)\/(?:[\w-]+\/)*[\w.-]+\.md$/.test(path)) return
  const file = join(root, '.vitepress/theme/reviews', path.slice(0,-3)+'.json')
  if (!existsSync(file)) return
  try {
    const record = JSON.parse(readFileSync(file, 'utf8'))
    const {date,body,figures} = record
    const fields = ['reviewer','source','comparison','limit','test']
    if (!fields.every(key => typeof record[key] === 'string' && record[key].trim()) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0,10) !== date ||
        date > new Date(Date.now()+9*3600000).toISOString().slice(0,10) ||
        !figures || Array.isArray(figures) || typeof figures !== 'object') return
    const src = realpathSync(resolve(root,'src'))
    if (digest(join(src,path),true) !== body) return
    for (const [name, hash] of Object.entries(figures)) {
      const asset = realpathSync(resolve(src,name))
      if (!asset.startsWith(src+sep) || relative(src,asset).split(sep).join('/') !== name ||
          digest(asset, name.toLowerCase().endsWith('.svg')) !== hash) return
    }
    return {date,...Object.fromEntries(fields.map(k => [k,record[k]]))}
  } catch (error) {
    console.warn('確認記録を利用できません', path, error.message)
  }
}
