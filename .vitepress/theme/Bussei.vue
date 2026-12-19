<script setup>
import { useData } from 'vitepress'
import { computed } from 'vue'
import links from './connections.json'
const props = defineProps({ area: String })
const { site, page, frontmatter } = useData()
const sites = ['Bussei','Review','Notes','Tools','AI']
const current = computed(() => site.value.title.split(' |')[0])
const address = name => 'https://' + (name === 'Bussei' ? '' : name.toLowerCase()+'.') + 'bussei.jp/'
const slug = computed(() => frontmatter.value.articleLink || '/' + page.value.relativePath.replace(/^tool-/, 'tools/').replace(/\.md$/, ''))
const related = computed(() => links[slug.value.replace(/\/index$/, '')] || [])
</script>
<template>
  <nav v-if="area==='top'" class="bussei-strip" aria-label="Bussei サイト一覧">
    <div>
      <a v-for="name in sites" :key="name" :href="address(name)" :aria-current="name===current?'site':undefined">
        <img v-if="name==='Bussei'" width="24" height="24" src="/bussei.svg" alt="">{{ name==='Bussei'?'Bussei.jp':name }}
      </a>
    </div>
  </nav>
  <nav v-else-if="area==='trail'" class="bussei-trail" aria-label="パンくず">
    <a href="https://bussei.jp/">Bussei.jp</a>
    <template v-if="current!=='Bussei'"> / <a href="/">{{ current }}</a></template>
    / {{ page.title }}
  </nav>
  <section v-else-if="area==='related' && related.length" class="bussei-related" aria-label="関連コンテンツ">
    <a v-for="[section,title,url] of related" :key="url" :href="url">
      <strong>{{ section }}</strong><span>{{ title }} ↗</span>
    </a>
  </section>
  <div v-else-if="area==='404'" class="bussei-missing">
    <h1>404</h1><p>お探しのページが見つかりません。</p>
    <a href="/">このサイトのトップへ</a>
    <a href="https://bussei.jp/">Bussei へ</a>
  </div>
</template>
