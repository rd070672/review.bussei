<script setup>
import Glossary from './english/Glossary.vue'
import { useData } from 'vitepress'
import { VPSocialLink } from 'vitepress/theme'
import { computed, onMounted, ref } from 'vue'
import links from './connections.json'
import articles from './english/articles.mjs'
const props = defineProps({ area: String })
const { site, page, frontmatter, theme, isDark } = useData()
// Apply the browser's saved preference after hydrating the static light-mode markup.
const mounted = ref(false)
onMounted(() => { mounted.value = true })
const darkActive = computed(() => mounted.value && isDark.value)
const locale = computed(() => page.value.relativePath.startsWith('en/'))
const switchPath = computed(() => {
  const path = '/' + page.value.relativePath.replace(/^(?:en\/)?/, '').replace(/(?:^|\/)index\.md$/, m => m.startsWith('/') ? '/' : '').replace(/\.md$/, '')
  const list = articles[address(current.value).slice(0, -1)]
  if (!locale.value && list && /^\/(?:topic|focus|calc|exp|sys|data|lab|elem|other)\//.test(path) && !list.includes(path)) return null
  return locale.value ? path : '/en' + path
})
function switchLanguage(event) {
  if (event.currentTarget) event.currentTarget.href = switchPath.value + location.search + location.hash
}
const primary = ['Bussei','Features','Review','Notes','Tools']
const more = ['Data & AI','LLM','Jobs','Statics']
const sites = [...primary, ...more]
const current = computed(() => site.value.title.split(' |')[0].replace(/^Bussei\.jp$/, 'Bussei'))
const section = computed(() => current.value === 'Bussei' && /^(?:en\/)?features\//.test(page.value.relativePath) ? 'Features' : current.value)
const address = name => name === 'Features' ? (current.value === 'Bussei' ? '/features/' : 'https://bussei.jp/features/') : 'https://' + (name === 'Bussei' ? '' : (name==='Data & AI'?'ai':name.toLowerCase())+'.') + 'bussei.jp/'
const slug = computed(() => frontmatter.value.articleLink || '/' + page.value.relativePath.replace(/^tool-/, 'tools/').replace(/\.md$/, ''))
const actions = { Notes:'原理を学ぶ', Review:'論文を読む', Tools:'計算する', AI:'データを調べる' }
const related = computed(() => links[slug.value.replace(/^\/en\//, '/').replace(/\/index$/, '')] || [])
</script>
<template>
  <nav v-if="area==='top'" class="bussei-strip" aria-label="Bussei サイト一覧">
    <div>
      <a v-for="name in primary" :key="name" :href="address(name)" :aria-current="name===section?'page':undefined">
        <img v-if="name==='Bussei'" width="24" height="24" src="/bussei.svg" alt=""><span>{{ name==='Bussei'?'Bussei.jp':name }}</span>
      </a>
      <button type="button" class="bussei-more" popovertarget="bussei-menu" :aria-label="locale?'More sites and settings':'その他のサイトと設定'">•••</button>
      <div id="bussei-menu" popover="auto">
        <a v-for="name in more" :key="name" :href="address(name)" :aria-current="name===section?'page':undefined">{{ name }}</a>
        <span class="bussei-controls">
          <span class="bussei-language" translate="no">
            <span v-if="!switchPath" class="unavailable" title="この記事は日本語のみです">JP | <span>EN 未翻訳</span></span>
            <a v-else :href="switchPath" target="_self" :hreflang="locale?'ja':'en'" :aria-label="locale?'日本語':'English'" @click="switchLanguage">
              <span :class="{active:!locale}">JP</span><span aria-hidden="true"> | </span><span :class="{active:locale}">EN</span>
            </a>
          </span>
          <button type="button" role="switch" :aria-label="locale?'Dark mode':'ダークモード'" :aria-checked="darkActive"
            :title="locale ? (darkActive?'Switch to light mode':'Switch to dark mode') : (darkActive?'ライトモードに切り替え':'ダークモードに切り替え')"
            @click="isDark = !isDark">
            <span class="bussei-slider"><span><i class="vpi-sun" /><i class="vpi-moon" /></span></span>
          </button>
          <VPSocialLink v-for="item in theme.busseiLinks" :key="item.icon" v-bind="item"
            :aria-label="item.icon === 'x' ? 'X（@antimeron）' : 'GitHub（' + current + '）'" />
        </span>
      </div>
    </div>
  </nav>
  <footer v-else-if="area==='footer'" class="site-links">
    <Glossary />
    <nav aria-label="サイト情報">
      <a href="https://bussei.jp/glossary">用語集</a>
      <a href="https://bussei.jp/about">運営者情報</a>
      <a href="https://bussei.jp/privacy">プライバシー</a>
      <a href="https://bussei.jp/contact">お問い合わせ</a>
    </nav>
    <nav aria-label="関連サイト">
      <a v-for="name in sites" :key="name" :href="address(name)">{{ name==='Bussei'?'Bussei.jp':name }}</a>
    </nav>
    <small>© 2026– Bussei.jp. All rights reserved.</small>
  </footer>
  <nav v-else-if="area==='trail'" class="bussei-trail" aria-label="パンくず">
    <a href="https://bussei.jp/">Bussei.jp</a>
    <template v-if="current!=='Bussei'"> / <a href="/">{{ current }}</a></template>
    / {{ page.title }}
  </nav>
  <section v-else-if="area==='related' && related.length" class="bussei-related" aria-label="関連コンテンツ">
    <a v-for="[section,title,url] of related" :key="url" :href="url">
      <strong>{{ section==='AI'?'Data & AI':section }}<small v-if="actions[section]" style="display:block;white-space:nowrap;font-weight:500">{{ actions[section] }}</small></strong><span>{{ title }} ↗</span>
    </a>
  </section>
  <div v-else-if="area==='404'" class="bussei-missing">
    <h1>404</h1><p>お探しのページが見つかりません。</p>
    <a href="/">このサイトのトップへ</a>
    <a href="https://bussei.jp/">Bussei へ</a>
  </div>
</template>
