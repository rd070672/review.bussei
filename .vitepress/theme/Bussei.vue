<script setup>
import { useData } from 'vitepress'
import { VPSocialLink } from 'vitepress/theme'
import { computed } from 'vue'
import links from './connections.json'
import articles from './english/articles.mjs'
const props = defineProps({ area: String })
const { site, page, frontmatter, theme, isDark } = useData()
const locale = computed(() => page.value.relativePath.startsWith('en/'))
const switchPath = computed(() => {
  const path = '/' + page.value.relativePath.replace(/^(?:en\/)?/, '').replace(/(?:^|\/)index\.md$/, m => m.startsWith('/') ? '/' : '').replace(/\.md$/, '')
  const list = articles[address(current.value).slice(0, -1)]
  if (!locale.value && list && /^\/(?:topic|focus|calc|exp|sys|data|lab|elem|other)\//.test(path) && !list.includes(path)) return '/en/'
  return locale.value ? path : '/en' + path
})
function switchLanguage(event) {
  if (event.currentTarget) event.currentTarget.href = switchPath.value + location.search + location.hash
}
const sites = ['Bussei','Review','Notes','Tools','Data & AI']
const current = computed(() => site.value.title.split(' |')[0])
const address = name => 'https://' + (name === 'Bussei' ? '' : (name==='Data & AI'?'ai':name.toLowerCase())+'.') + 'bussei.jp/'
const slug = computed(() => frontmatter.value.articleLink || '/' + page.value.relativePath.replace(/^tool-/, 'tools/').replace(/\.md$/, ''))
const related = computed(() => links[slug.value.replace(/^\/en\//, '/').replace(/\/index$/, '')] || [])
</script>
<template>
  <nav v-if="area==='top'" class="bussei-strip" aria-label="Bussei サイト一覧">
    <div>
      <a v-for="name in sites" :key="name" :href="address(name)" :aria-current="name===current?'site':undefined">
        <img v-if="name==='Bussei'" width="24" height="24" src="/bussei.svg" alt="">{{ name==='Bussei'?'Bussei.jp':name }}
      </a>
      <span class="bussei-controls">
        <span class="bussei-language" translate="no">
          <a :href="switchPath" target="_self" :hreflang="locale?'ja':'en'" :aria-label="locale?'日本語':'English'" @click="switchLanguage">
            <span :class="{active:!locale}">JP</span><span aria-hidden="true"> | </span><span :class="{active:locale}">EN</span>
          </a>
        </span>
        <button type="button" role="switch" aria-label="ダークモード" :aria-checked="isDark"
          :title="isDark ? 'ライトモードに切り替え' : 'ダークモードに切り替え'"
          @click="isDark = !isDark">
          <span class="bussei-slider"><span><i class="vpi-sun" /><i class="vpi-moon" /></span></span>
        </button>
        <VPSocialLink v-for="item in theme.busseiLinks" :key="item.icon" v-bind="item"
          :aria-label="item.icon === 'x' ? 'X（@antimeron）' : 'GitHub（' + current + '）'" />
      </span>
    </div>
  </nav>
  <nav v-else-if="area==='trail'" class="bussei-trail" aria-label="パンくず">
    <a href="https://bussei.jp/">Bussei.jp</a>
    <template v-if="current!=='Bussei'"> / <a href="/">{{ current }}</a></template>
    / {{ page.title }}
  </nav>
  <section v-else-if="area==='related' && related.length" class="bussei-related" aria-label="関連コンテンツ">
    <a v-for="[section,title,url] of related" :key="url" :href="url">
      <strong>{{ section==='AI'?'Data & AI':section }}</strong><span>{{ title }} ↗</span>
    </a>
  </section>
  <div v-else-if="area==='404'" class="bussei-missing">
    <h1>404</h1><p>お探しのページが見つかりません。</p>
    <a href="/">このサイトのトップへ</a>
    <a href="https://bussei.jp/">Bussei へ</a>
  </div>
</template>
