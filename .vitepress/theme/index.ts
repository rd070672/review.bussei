// https://vitepress.dev/guide/custom-theme
import { h, onBeforeMount, onMounted, watch } from 'vue'
import { useRouter } from 'vitepress'
import { loadArticleAds } from './article-ads.mjs'
import { useData, type Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import ArticleHeart from './components/ArticleHeart.vue'
import PageScroll from './components/PageScroll.vue'
import './style.css'

import Bussei from './Bussei.vue'
import './accent.css'
import './editorial.css'
import './brand.css'
import './english/english.css'

export default {
  extends: DefaultTheme,
  setup() {
    if (typeof window === 'undefined') return
    const { page } = useData()
    const router = useRouter()
    onMounted(() => watch(page, current => loadArticleAds(current, router, document, window.location),
      { immediate: true, flush: 'post' }))
    const locale = (window as any).__BUSSEI_EN__
    if (!locale) return
    onBeforeMount(() => locale.prepare())
    onMounted(() => locale.finish())
  },
  Layout: () => {
    const { page } = useData()
    return h(DefaultTheme.Layout, null, {
      'layout-top': () => h(Bussei, {area:'top'}),
      'not-found': () => h(Bussei, {area:'404'}),
      'doc-before': () => h(Bussei, {area:'trail'}),
      'doc-after': () => h(Bussei, {area:'related'}),
      'page-bottom': () => h(Bussei, {area:'related'}),
      'doc-footer-before': () => {
        const path = page.value.relativePath.replace(/^en\//, '')
        const review = page.value.relativePath.startsWith('en/') ? null : page.value.editorialReview
        return /^(topic|focus)\//.test(path)
          ? [
              review ? h('section', {class:'review-evidence', 'aria-label':'原論文の確認と考察'}, [
                h('h2', '原論文の確認と考察'),
                h('p', [review.reviewer, ' · 最終確認 ', h('time', {datetime:review.date}, review.date)]),
                h('dl', [['原論文の根拠', review.source], ['条件をそろえた比較', review.comparison],
                  ['解釈の限界', review.limit], ['次に検証すること', review.test]]
                  .flatMap(([label, text]) => [h('dt', label), h('dd', text)]))
              ]) : null,
              h(ArticleHeart, { key: path, bottom: true }),
              page.value.frontmatter.reviewUpdated
                ? h('p', {class:'article-updated'}, ['最終更新日 ', h('time', {dateTime:page.value.frontmatter.reviewUpdated}, page.value.frontmatter.reviewUpdated)])
                : null,
              h('p', {class:'editorial-links'}, [
                h('a', {href:'/about#editorial'}, '記事の作成方法'),
                ' · ', h('a', {href:'/changelog#corrections'}, '訂正履歴'),
                ' · ', h('a', {href:'https://bussei.jp/contact'}, '訂正のご連絡')
              ])
            ]
          : null
      },
      'layout-bottom': () => {
        const path = page.value.relativePath.replace(/^en\//, '')
        return [h(Bussei, {area:'footer'}), path === 'index.md' || /^(topic|focus)\//.test(path)
          ? h(PageScroll, { key: path })
          : null]
      }
    })
  },
  enhanceApp({ app }) {
    app.component('ArticleHeart', ArticleHeart)
    if (typeof document !== 'undefined') {
      document.addEventListener('click', event => {
        const link = (event.target as Element)?.closest?.('a')
        if (link?.hash === '#recent') {
          document.querySelector<HTMLDetailsElement>('details#recent')?.setAttribute('open', '')
        }
      }, true)
    }
  }
} satisfies Theme
