<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute } from 'vitepress'

defineProps<{ widget?: boolean }>()
const { page, theme } = useData()
// The English edition hydrates the original Japanese template first.
const ready = ref(false)
const en = computed(() => ready.value && page.value.relativePath.startsWith('en/'))
const route = useRoute()
const askLink = computed(() => {
  const home = en.value ? 'https://llm.bussei.jp/en/' : 'https://llm.bussei.jp/'
  const source = ({ Review: 'review', Notes: 'notes', 'Data & AI': 'ai' } as Record<string,string>)[theme.value.siteTitle]
  if (!source) return home + '#ask'
  // Only the published path crosses sites. Never include form values or query strings.
  const path = route.path.split(/[?#]/)[0].replace(/^\/en\//, '/').replace(/\.html$/, '')
  return home + '?from=' + source + '&path=' + encodeURIComponent(path) + '#ask'
})
const embedded = ref(false)
const controls = [
  { direction: 'up', label: 'ページの先頭へ', english: 'Top' },
  { direction: 'down', label: 'ページの末尾へ', english: 'Bottom' }
] as const

// A lazy figure can move the footer during smooth scrolling. Stop following
// the bottom promptly on manual input or when the route changes.
let observer: ResizeObserver | undefined
let timer: ReturnType<typeof setTimeout> | undefined
function cancel() {
  observer?.disconnect()
  observer = undefined
  clearTimeout(timer)
}
function jump(direction: 'up' | 'down') {
  cancel()
  const down = direction === 'down'
  const move = () => window.scrollTo({
    top: down ? document.documentElement.scrollHeight : 0,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  })
  if (down && typeof ResizeObserver !== 'undefined') {
    let height = document.documentElement.scrollHeight
    observer = new ResizeObserver(() => {
      const next = document.documentElement.scrollHeight
      if (height !== next) { height = next; move() }
    })
    observer.observe(document.body)
    timer = setTimeout(cancel, 2500)
  }
  move()
}
const events = ['wheel', 'pointerdown', 'keydown'] as const
onMounted(() => {
  embedded.value = window.top !== window
  ready.value = true
  for (const name of events) window.addEventListener(name, cancel, {passive:true, capture:true})
})
watch(() => page.value.relativePath, cancel)
onBeforeUnmount(() => {
  cancel()
  for (const name of events) window.removeEventListener(name, cancel, true)
})
</script>

<template>
  <div v-if="!embedded" class="page-scroll" :class="{'with-widget':widget}" role="group" :aria-label="en?'Page controls':'ページ操作'">
    <button v-for="{ direction, label, english } in controls" :key="direction" type="button"
      :aria-label="en?english:label" :title="en?english:label" @click="jump(direction)">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        :class="direction">
        <path d="M12 4v16m-7-7 7 7 7-7" />
      </svg>
    </button>
    <a v-if="!widget" class="ask-site" :href="askLink">
      <i aria-hidden="true"></i><span translate="no">{{ en?'Ask Bussei.jp':'質問する' }}</span>
    </a>
  </div>
</template>
