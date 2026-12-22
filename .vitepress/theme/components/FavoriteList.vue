<script setup lang="ts">
import { ref } from 'vue'
import { savedAt, useFavorites } from '../favorites'

type Article = { slug: string, title: string, field: string }
const props = defineProps<{ articles: Article[] }>()
const favorites = ref<(Article & { time: number })[]>()
const { error, setFavorite } = useFavorites(() => {
  favorites.value = props.articles.flatMap(article => {
    const time = savedAt(article.slug)
    return time ? [{ ...article, time }] : []
  }).sort((a, b) => b.time - a.time)
})
</script>

<template>
  <section class="favorites" aria-label="保存した記事">
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="favorites">
      <p v-if="favorites.length" class="summary" role="status">
        {{ favorites.length }}件　登録が新しい順
      </p>
      <ul v-if="favorites.length">
        <li v-for="{ slug, title, field, time } in favorites" :key="slug">
          <div>
            <span class="field-badge secondary">{{ field }}</span>
            <time :datetime="new Date(time).toISOString()">{{ new Date(time).toLocaleDateString('ja-JP') }} 登録</time>
            <a :href="'/' + slug">{{ title }}</a>
          </div>
          <button type="button" :aria-label="title + 'をお気に入りから外す'"
            title="お気に入りから外す" @click="setFavorite(slug, false)">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 21 3.8 13C-2 7.1 6.5-.8 12 5.5 17.5-.8 26 7.1 20.2 13Z" />
            </svg>
          </button>
        </li>
      </ul>
      <div v-else class="empty">
        <p role="status">まだお気に入りはありません。<br>記事の「♡ いいね」を押すと、ここに追加されます。</p>
        <a href="/#recent">最新記事を見る →</a>
      </div>
      <p class="note">お気に入りはこのブラウザに保存されます。サイトデータを消去すると一覧も消えます。</p>
    </template>
  </section>
</template>

<style scoped>
.favorites .summary, .note, time {
  color: var(--vp-c-text-2);
  font-size: 14px;
}
/* The shared article card supplies padding and a single divider between rows. */
.favorites li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.favorites li > div {
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}
.favorites .field-badge { max-width: 100%; white-space: normal; }
time { white-space: nowrap; }
li a {
  flex-basis: 100%;
  min-width: 0;
  font-weight: 600;
  text-decoration: none;
  color: var(--vp-c-text-1);
  overflow-wrap: anywhere;
}
li a:is(:focus-visible, :hover) { color: var(--vp-c-brand-1); text-decoration: underline; }
button {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  height: 44px;
  border-radius: 50%;
  color: #c2355a;
}
:global(.dark .favorites button) { color: #ff829e; }
button:is(:hover, :focus-visible) { background: var(--vp-c-bg-soft); }
button:focus-visible { outline: 2px solid var(--vp-c-brand-1); }
.empty {
  margin: 24px 0;
  padding: 28px 16px;
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
  text-align: center;
}
.empty p { margin-top: 0; }
</style>
