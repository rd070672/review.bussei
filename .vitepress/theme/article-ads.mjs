// Restrict AdSense to the production host and an eligible Japanese article.
// A script cannot be unloaded by removing its tag after a client-side route change.
export function eligible(page, url) {
  const meta = page.frontmatter || {}
  const path = page.relativePath || ''
  if (url.origin !== 'https://review.bussei.jp' || page.isNotFound || meta.draft ||
      meta.ads === false || meta.noindex || meta.layout && meta.layout !== 'doc' ||
      /^en\//.test(path) || (meta.head || []).some(([tag, attrs]) =>
        tag === 'meta' && attrs?.name === 'robots' && /noindex/i.test(attrs.content))) return false
  if (!page.editorialReview || !/^(topic|focus)\/.+\.md$/.test(path)) return false
  const target = '/' + path.slice(0, -3)
  return url.pathname === target || url.pathname === target + '.html'
}

export function loadArticleAds(page, router, doc, location) {
  if (!eligible(page, location) || doc.querySelector('script[data-bussei-ads]')) return
  const path = location.pathname
  const previous = router.onBeforePageLoad
  router.onBeforePageLoad = async href => {
    if (previous && await previous(href) === false) return false
    if (new URL(href, location.href).pathname !== path) {
      // VitePress updates history before this hook, including on back/forward.
      location.reload()
      return false
    }
  }
  const script = doc.createElement('script')
  script.dataset.busseiAds = 'article'
  script.async = true
  script.crossOrigin = 'anonymous'
  script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7426633673243107'
  doc.head.append(script)
}
