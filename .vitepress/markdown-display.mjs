// CommonMark can leave ** around Japanese text ending in punctuation.
// Pair only literal delimiters in prose. Preserve inline math and links.
export function articleEmphasis(md) {
  md.core.ruler.after('text_join', 'article-emphasis', state => {
    for (const block of state.tokens) {
      if (block.type !== 'inline' || !block.content.includes('**') || block.content.includes('\\*')) continue
      const parts = block.children
      const markers = parts.flatMap(t => t.type === 'text' ? t.content.match(/\*\*/g) || [] : [])
      if (!markers.length || markers.length % 2) continue
      let open = false
      const tokens = []
      let valid = true
      let level
      for (const t of parts) {
        if (t.type !== 'text' || !t.content.includes('**')) {
          tokens.push(t)
          continue
        }
        for (const [i, text] of t.content.split('**').entries()) {
          if (i) {
            if (open && t.level !== level) { valid = false; break }
            level = t.level
            const tag = new state.Token(open ? 'strong_close' : 'strong_open', 'strong', open ? -1 : 1)
            tag.markup = '**'
            tokens.push(tag)
            open = !open
          }
          if (text) tokens.push({ ...t, content: text })
        }
      }
      if (valid && !open) block.children = tokens
    }
  })
}

// Inspect actual Markdown links and embedded book cards, ignoring code samples.
export function flagAmazonLinks(md) {
  const affiliate = /^https?:\/\/(?:www\.)?amazon\.co\.jp\/[^\s]*[?&]tag=bussei-22(?:[&#]|$)/i
  function isPlacement(token) {
    if (token.type === 'link_open') return affiliate.test(token.attrGet('href') || '')
    if (token.type === 'inline') return token.children?.some(isPlacement)
    if (token.type !== 'html_block' && token.type !== 'html_inline') return false
    for (const [, href] of token.content.matchAll(/<a\s[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi)) {
      if (affiliate.test(href.replaceAll('&amp;', '&'))) return true
    }
    return false
  }
  md.core.ruler.after('inline', 'amazon-links', state => {
    if (state.env.frontmatter && state.tokens.some(isPlacement)) state.env.frontmatter.hasAmazonLink = true
  })
}
