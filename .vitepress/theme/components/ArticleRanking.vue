<script setup>
import { data } from '../ranking.data.mjs'
</script>

<template>
  <section class="ranking" aria-label="全読者の累積いいね数">
    <div class="summary">
      <span>累積いいね数順</span>
      <time :datetime="data.updatedAt">{{ data.date }} 集計（日本時間）</time>
    </div>
    <ol v-if="data.rows.length">
      <li v-for="article in data.rows" :key="article.slug">
        <a :href="'/' + article.slug">
          <span class="rank" :class="{ top: article.rank <= 3 }">{{ article.rank }}<small>位</small></span>
          <span class="field-badge secondary">{{ article.field }}</span>
          <span class="likes" :aria-label="'いいね ' + article.likes + '件'">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 21 3.8 13C-2 7.1 6.5-.8 12 5.5 17.5-.8 26 7.1 20.2 13Z" />
            </svg>
            {{ article.likes.toLocaleString('ja-JP') }}
          </span>
          <span class="headline">{{ article.title }}</span>
        </a>
      </li>
    </ol>
    <p v-else>まだ「いいね」が付いた記事はありません。<a href="/#recent">最新記事を見る</a></p>
    <p v-if="data.rows.length" class="note">「いいね」が1件以上の記事を掲載しています。同数は同順位とし、新しい記事から表示します。</p>
  </section>
</template>

<style scoped>
.summary, .note {
  font-size: 14px;
  color: var(--vp-c-text-2);
}
.summary {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
  margin: 16px 0 20px;
}
.ranking ol {
  list-style: none;
  padding: 0;
  border-top: 2px solid var(--vp-c-brand-1);
}
.ranking li {
  margin: 0;
  border-bottom: 1px solid var(--vp-c-divider);
}
.ranking li a {
  display: grid;
  grid-template-columns: 3.5rem 1fr auto;
  grid-template-areas: "rank field likes" "rank title title";
  align-items: center;
  gap: 6px 16px;
  padding: 18px 4px;
  color: var(--vp-c-text-1);
  font-weight: 600;
  text-decoration: none;
  font-variant-numeric: tabular-nums;
}
.rank {
  grid-area: rank;
  text-align: center;
  font-size: 21px;
  font-weight: 700;
  color: var(--vp-c-text-2);
}
.rank small { margin-left: 3px; font-size: 12px; }
.rank.top { color: var(--vp-c-brand-1); }
.field-badge { grid-area: field; justify-self: start; }
.likes { grid-area: likes; display: flex; align-items: center; gap: 6px; }
.likes svg { color: #c2355a; }
:global(.dark .ranking .likes svg) { color: #ff829e; }
.headline { grid-area: title; overflow-wrap: anywhere; }
li a:is(:hover,:focus-visible) .headline {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: .25em;
}
@media (max-width: 540px) {
  .ranking li a {
    grid-template-columns: auto 1fr auto;
    grid-template-areas: "rank field likes" "title title title";
    gap: 8px 12px;
    padding-inline: 0;
  }
  .rank { font-size: 18px; }
  .summary, .note { font-size: 13px; }
}
</style>
