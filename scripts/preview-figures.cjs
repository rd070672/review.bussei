// Only render the locally generated, validated SVG or a captured PNG. No network access.
const { readFileSync } = require('node:fs')
const { homedir } = require('node:os')
const { join } = require('node:path')
const runtime = join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')
const { chromium } = require(require.resolve('playwright', { paths: [runtime, __dirname] }))

async function main() {
  const figures = JSON.parse(readFileSync(0, 'utf8'))
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } })
    await page.route(/^https?:/, route => route.abort())
    await page.setContent('<!doctype html><style>body{margin:0;display:flex;gap:20px;align-items:flex-start}img{height:auto}</style><img width="736"><img width="344">')
    for (const [index, figure] of figures.entries()) {
      const src = figure.startsWith('data:image/png;base64,') ? figure
        : 'data:image/svg+xml;base64,' + Buffer.from(figure).toString('base64')
      await page.evaluate(url => Promise.all(Array.from(document.images, img => {
        img.src = url
        return img.decode()
      })), src)
      await page.locator('body').screenshot({ path: `figure${index + 1}.png` })
    }
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
