import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// 旧記事を検索・目次・サイトマップに残さず、保存済みのURLだけを維持する。
export const mergedArticles = {
  "focus/mbn_0/2026-05_mbn-domain-wall-dynamics": "focus/mbn/2026-05_MBN-DomainWall",
  "topic/2605/2026-05-10_composition-SR": "topic/2605/2026-05-07_symbolic-regression-materials",
  "topic/2606/2026-06-01_kappa-surrogate": "topic/2605/2026-05-15_kappa-lat-surrogate-benchmark",
  "topic/2605/2026-05_altermagnetism_quantum_geometry": "topic/2605/2026-05_altermagnet-quantum-geometry"
}

export function redirectMergedArticles(outDir) {
  for (const [from, to] of Object.entries(mergedArticles)) {
    for (const prefix of ['', 'en/']) {
      const target = '/' + prefix + to
      const file = join(outDir, prefix + from + '.html')
      if (!existsSync(join(outDir, prefix + to + '.html'))) {
        if (prefix) continue // 英語版に未収録のページ
        throw new Error('統合先がありません ' + target)
      }
      const label = prefix ? 'Read the merged article' : '統合先の記事を読む'
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, `<!doctype html><html lang="${prefix ? 'en' : 'ja'}"><meta charset="utf-8">
<title>${label}</title><meta name="robots" content="noindex">
<link rel="canonical" href="https://review.bussei.jp${target}">
<script>location.replace("${target}"+location.search+location.hash)</script>
<meta http-equiv="refresh" content="0;url=${target}">
<a href="${target}">${label}</a></html>`)
    }
  }
}
