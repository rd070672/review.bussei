<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute } from 'vitepress'

const props = defineProps<{ widget?: boolean }>()
const { page, theme } = useData()
// The English edition hydrates the original Japanese template first.
const ready = ref(false)
const en = computed(() => ready.value && page.value.relativePath.startsWith('en/'))
const route = useRoute()
// Tools mounts its own calculator-aware widget. Only Data & AI uses the shared panel.
const canAsk = computed(() => theme.value.siteTitle === 'Data & AI' && !props.widget)
const askLink = computed(() => {
  const home = en.value ? 'https://llm.bussei.jp/en/' : 'https://llm.bussei.jp/'
  // Only the published path crosses sites. Never include form values or query strings.
  const path = route.path.split(/[?#]/)[0].replace(/^\/en\//, '/').replace(/\.html$/, '')
  return home + '?from=ai&path=' + encodeURIComponent(path) + '#ask'
})
const embedded = ref(false)
const panel = ref<HTMLIFrameElement>()
const launcher = ref<HTMLAnchorElement>()
const opened = ref(false)
const loaded = ref(false)
const mounted = ref(false)
const panelUrl = computed(() => {
  const url = new URL('/panel.html', askLink.value)
  url.search = new URL(askLink.value).search
  if (en.value) url.searchParams.set('lang', 'en')
  return url.href
})
function ask(event: MouseEvent) {
  if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  if (opened.value) { closePanel(); return }
  mounted.value = opened.value = true
}
function closePanel() {
  opened.value = false
  launcher.value?.focus({preventScroll:true})
}
function receive(event: MessageEvent) {
  if (event.origin !== 'https://llm.bussei.jp' || !panel.value || event.source !== panel.value.contentWindow) return
  if (event.data?.type === 'bussei-panel-close') closePanel()
  if (event.data?.type === 'bussei-panel-ready') loaded.value = true
}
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
// On phones the return button follows an upward gesture, then leaves the text clear.
const returning = ref(false)
let previousY = 0
let returnTimer: ReturnType<typeof setTimeout> | undefined
function onScroll() {
  const y = window.scrollY
  if (Math.abs(y - previousY) < 5 && y > 0) return
  returning.value = y > window.innerHeight / 2 && y < previousY
  previousY = y
  clearTimeout(returnTimer)
  if (returning.value) returnTimer = setTimeout(() => { returning.value = false }, 2200)
}
const events = ['wheel', 'pointerdown', 'keydown'] as const
onMounted(() => {
  embedded.value = window.top !== window
  ready.value = true
  previousY = window.scrollY
  window.addEventListener('scroll', onScroll, {passive:true})
  if (canAsk.value) window.addEventListener('message', receive)
  for (const name of events) window.addEventListener(name, cancel, {passive:true, capture:true})
})
watch(() => page.value.relativePath, () => {
  cancel()
  opened.value = mounted.value = loaded.value = false
})
onBeforeUnmount(() => {
  window.removeEventListener('message', receive)
  window.removeEventListener('scroll', onScroll)
  clearTimeout(returnTimer)
  cancel()
  for (const name of events) window.removeEventListener(name, cancel, true)
})
</script>

<template>
  <div v-if="!embedded" class="page-scroll" :class="{'with-widget':widget,returning}" role="group" :aria-label="en?'Page controls':'ページ操作'">
    <button v-for="{ direction, label, english } in controls" :key="direction" type="button"
      :aria-label="en?english:label" :title="en?english:label" @click="jump(direction)">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        :class="direction">
        <path d="M12 4v16m-7-7 7 7 7-7" />
      </svg>
    </button>
    <a v-if="canAsk" ref="launcher" class="ask-site" :href="askLink" :aria-expanded="opened" @click="ask">
      <i aria-hidden="true"></i><span translate="no">{{ en?'Ask Bussei.jp':'質問する' }}</span>
    </a>
    <section v-if="canAsk && mounted" v-show="opened" role="dialog" class="bussei-mini" :aria-label="en?'Ask Bussei.jp':'Bussei.jpに質問する'" @keydown.esc="closePanel">
      <div>
        <a :href="askLink" target="_blank" rel="noopener">{{ en?'Open full page ↗':'質問ページを開く ↗' }}</a>
        <button type="button" :aria-label="en?'Close':'閉じる'" @click="closePanel">×</button>
      </div>
      <span v-if="!loaded">{{ en?'Loading…':'読み込み中…' }}</span>
      <iframe ref="panel" :src="panelUrl" referrerpolicy="origin" :title="en?'Ask Bussei.jp':'Bussei.jpに質問する'" />
    </section>
  </div>
</template>
<style>
@media(max-width:767px){
  .page-scroll>button:has(.down),
  .page-scroll:not(.returning)>button:not(:focus-visible){display:none}
  body:has(input:focus,textarea:focus,select:focus,[contenteditable=true]:focus) .page-scroll>button,
  body:has(input:focus,textarea:focus,select:focus,[contenteditable=true]:focus) .page-scroll .ask-site:not([aria-expanded=true]),
  body:has(input:focus,textarea:focus,select:focus,[contenteditable=true]:focus) #bussei-chat::part(ask-site){visibility:hidden}
  .page-scroll .ask-site, #bussei-chat::part(ask-site){
    justify-content:center;width:44px;height:44px;padding:0;gap:0;font-size:0
  }
  .page-scroll .ask-site span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
}
</style>
<style scoped>
.bussei-mini{
  position:absolute;bottom:calc(var(--bussei-launch-height) + 10px);right:0;pointer-events:auto;
  width:min(462px,calc(100vw - 2 * var(--bussei-scroll-right)));height:min(540px,calc(100dvh - var(--bussei-launch-height) - var(--bussei-scroll-bottom) - 22px));
  display:flex;flex-direction:column;overflow:hidden;background:white;
  border:1px solid #cbd7eb;font:14px/1.5 var(--vp-font-family-base)
}
.bussei-mini div{display:flex;padding:3px 10px 3px 17px;align-items:center;justify-content:space-between}
.bussei-mini a,.bussei-mini span{color:#38569d}
.bussei-mini span{padding:0 18px}
.page-scroll .bussei-mini button{width:34px;height:34px;color:#253f72;background:white;border:none;box-shadow:none;font-size:24px}
.bussei-mini iframe{border:0;min-height:0;flex:1;width:100%}
</style>
