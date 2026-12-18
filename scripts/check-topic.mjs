import { readFileSync } from 'node:fs'
import { createMarkdownRenderer } from 'vitepress'

const source = readFileSync(0, 'utf8')
const md = await createMarkdownRenderer(process.cwd() + '/src', { math: true }, '/')
const html = md.render(source, { path: 'src/topic/preview.md', relativePath: 'topic/preview.md' })
function badMath(markdown, rendered) {
  return /data-mjx-error|<merror\b/.test(rendered) ||
    (rendered.match(/<mjx-container\b/g) || []).length < (markdown.match(/\${1,2}/g) || []).length / 2
}

const sections = html.split(/<h2\b/)
const count = (html.match(/<img\b/g) || []).length
const images = [...source.matchAll(/^!\[.*?\]\((figures\/[^)]+)\)$/gm)].map(match => match[1])
if (sections.length !== 11 || count < 2 || count > 4 || count !== images.length ||
    new Set(images).size !== count) {
  console.error('記事の構成または図の描画を確認してください')
  process.exitCode = 1
} else if (badMath(source, html)) {
  // Only request a rewrite if the failing formula can be tied to an editable field.
  const markdown = source.split(/^## /m)
  const fields = ['summary_ja', 'section1', 'section2', 'section3', 'section4',
    'section5', 'section6', 'section7', 'glossary', 'conclusion', null]
  const index = markdown.length === sections.length
    ? sections.findIndex((part, i) => badMath(markdown[i], part)) : -1
  if (fields[index]) {
    console.log(fields[index])
    process.exitCode = 2
  } else {
    console.error('数式の描画を確認してください')
    process.exitCode = 1
  }
}
