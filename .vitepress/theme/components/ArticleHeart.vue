<script lang="ts">
import { useData, type PageData } from 'vitepress'
import { onMounted, onUnmounted, ref } from 'vue'
import { savedAt, useFavorites } from '../favorites'

// The article and its keyed footer share one vote and counter per page.
const hearts = new WeakMap<PageData, ReturnType<typeof createHeart>>()

function createHeart(slug: string) {
  const count = ref<number | null>(null)
  const liked = ref(false)
  const { error, setFavorite } = useFavorites(() => {
    liked.value = Boolean(savedAt(slug))
  })
  const message = ref('')
  let request: AbortController | undefined

  function toggle() {
    if (setFavorite(slug, !liked.value)) update(true)
  }

  async function update(vote: boolean) {
    request?.abort()
    message.value = ''
    const controller = request = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      // Use a fixed-length key even for long slugs. Never send page queries or fragments.
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(slug))
      const key = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
      const action = vote ? 'hit' : 'get'
      const response = await fetch(`https://abacus.jasoncameron.dev/${action}/bussei.jp-hearts/${key}`, {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        keepalive: vote, signal: controller.signal
      })
      const data = await response.json()
      if (request !== controller) return
      if (!vote && response.status === 404 && data.error === 'Key not found') {
        count.value = 0
      } else {
        if (!response.ok || !Number.isSafeInteger(data.value) || data.value < 0) throw Error()
        count.value = data.value
      }
    } catch {
      // A failed response can still mean the server counted the vote. Never replay it.
      if (request === controller) {
        message.value = vote ? '加算結果を確認できませんでした。' : '件数を取得できませんでした。'
      }
    } finally {
      clearTimeout(timer)
    }
  }

  onMounted(() => update(false))
  // A reader can open the favorites page while the first vote is in flight.
  onUnmounted(() => { if (!liked.value) request?.abort() })

  return { count, liked, error, message, toggle, update }
}

function useArticleHeart(page: PageData) {
  const existing = hearts.get(page)
  if (existing) return existing
  const heart = createHeart(page.relativePath.replace(/^en\//, '').replace(/\.md$/, ''))
  if (!import.meta.env.SSR) {
    hearts.set(page, heart)
    onUnmounted(() => hearts.delete(page))
  }
  return heart
}
</script>

<script setup lang="ts">
defineProps<{ bottom?: boolean }>()
const { page } = useData()
const { count, liked, error, message, toggle, update } = useArticleHeart(page.value)
</script>

<template>
  <div class="article-heart" :class="{ 'article-heart-bottom': bottom }">
    <button type="button" :class="{ liked }" :aria-pressed="liked"
      :title="liked ? 'お気に入りから外す' : 'いいねしてお気に入りに追加'" @click="toggle">
      <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor"
        stroke-width="1.8" stroke-linejoin="round" :fill="liked ? 'currentColor' : 'none'" aria-hidden="true">
        <path d="M12 21 3.8 13C-2 7.1 6.5-.8 12 5.5 17.5-.8 26 7.1 20.2 13Z" />
      </svg>
      いいね <span :aria-live="bottom ? 'off' : 'polite'">{{ count?.toLocaleString('ja-JP') ?? '—' }}</span>
    </button>
    <a v-if="liked" href="/favorites">お気に入りを見る</a>
    <span v-if="error" :role="bottom ? undefined : 'alert'">{{ error }}</span>
    <span v-if="message" class="heart-status" :role="bottom ? undefined : 'status'">{{ message }}
      <button type="button" @click="update(false)">再読み込み</button>
    </span>
  </div>
</template>

<style scoped>
.article-heart {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin: 16px 0;
  font-size: 14px;
  color: var(--vp-c-text-2);
}
.article-heart-bottom {
  margin: 0 0 8px;
}
.article-heart-bottom > a {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.article-heart > button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 24px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
svg { color: #c2355a; }
:global(.dark .article-heart svg) { color: #ff829e; }
button:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 3px; }
button:is(:hover, .liked) { border-color: #d65879; }
.heart-status button { color: var(--vp-c-brand-1); text-decoration: underline; }
</style>
