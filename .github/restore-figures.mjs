// Read the sparse index rather than "git grep HEAD": the latter would
// download the large historical figures before we know which ones to use.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path/posix'

const files = execFileSync('git', ['ls-files', '-t', '-z'], {
  encoding: 'utf8', maxBuffer: 32 * 1024 * 1024
}).split('\0')
const candidates = []
const sources = []
for (const entry of files) {
  const file = entry.slice(2)
  if (entry.startsWith('S ') && /^src\/(topic|focus)\//.test(file)) {
    candidates.push(file)
  } else if (entry.startsWith('H ') && /^(src|\.vitepress)\/.*\.(md|vue|css|m?[jt]s|mts|html|json)$/i.test(file)) {
    if (!basename(file).startsWith('CLAUDE')) sources.push(readFileSync(file, 'utf8'))
  }
}

// Only legacy folders are sparse. Keep all new article assets by default.
// Include plain and URL-encoded references, even in HTML or CSS.
const references = sources.join('\n').replace(/(?:%[0-9a-f]{2})+/gi, value => {
  try { return decodeURIComponent(value) } catch { return value }
})
const include = candidates.filter(file => {
  const tail = file.includes('/figures/') ? file.slice(file.indexOf('figures/')) : basename(file)
  return references.includes(tail)
})
console.log('Legacy assets:', include.length, 'selected out of', candidates.length)
if (include.length) {
  const patterns = include.map(file => '/' + file.replace(/[\\*?[\]]/g, '\\$&'))
  execFileSync('git', ['sparse-checkout', 'add', '--stdin'], {
    input: patterns.join('\n') + '\n', stdio: ['pipe', 'inherit', 'inherit']
  })
}
