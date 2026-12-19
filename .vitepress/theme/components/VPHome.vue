<script setup lang="ts">
import { VPHomeHero } from 'vitepress/theme'
import { ref } from 'vue'

const articles = ref<HTMLElement>()
const changed = ref(false)
function checkSections() {
  changed.value = !!articles.value?.querySelector('details#recent:not([open]), details[open]:not(#recent)')
}
function restore() {
  const root = articles.value
  if (!root) return
  root.querySelectorAll('details').forEach(item => { item.open = item.id === 'recent' })
  root.querySelector<HTMLElement>('#recent > summary')?.focus({ preventScroll: true })
  checkSections()
}
</script>

<template>
  <main class="VPHome">
    <div class="home-hero-background">
      <VPHomeHero />
    </div>
    <div class="home-articles vp-doc" ref="articles" @toggle.capture="checkSections">
      <div class="article-options">
        <span>見出しを押すと、最新記事や月別の記事を開閉できます。</span>
        <button v-show="changed" type="button" @click="restore">初期表示に戻す</button>
      </div>
      <Content />
    </div>
  </main>
</template>

<style scoped>
.article-options {
  display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between;
  gap:4px 12px; min-height:42px; margin-top:8px; font-size:14px; color:var(--vp-c-text-2)
}
.article-options button {
  color:var(--vp-c-brand-1); background:var(--vp-c-brand-soft); min-height:40px;
  border-radius:8px; padding:6px 12px; font-weight:600
}
.article-options button:hover {text-decoration:underline;text-underline-offset:4px}
.article-options button:focus-visible {outline:2px solid currentColor}

.home-hero-background {
  /* ボタン下の余白だけを調整。1で元の広さに戻る。 */
  --space-scale: 0.7;
  --base-height: clamp(740px, 100svh, 848px);
  --top-gap: clamp(44px, 6vw, 80px);
  /* 各画面幅でのボタン下端の目安（上部の可変余白を含む） */
  --buttons-end: calc(348px + var(--top-gap));
  min-height: calc(var(--buttons-end) + (var(--base-height) - var(--buttons-end)) * var(--space-scale));
  background:
    linear-gradient(180deg, rgb(0 3 18 / 65%), transparent 18%, transparent 76%, #101010),
    linear-gradient(90deg, rgb(0 3 18 / 68%) 18%, transparent 62%),
    #010415 url('../images/blue-ring.png') 64% center / cover no-repeat;
}
@media (max-width: 1300px) {
  .home-hero-background {
    /* Leave room for the navigation and show more of the wide ring. */
    background:
      linear-gradient(180deg, #010415 18%, transparent 37%, transparent 80%, #101010),
      linear-gradient(90deg, rgb(0 3 18 / 72%) 20%, transparent 64%),
      #010415 url('../images/blue-ring.png') 58% bottom / auto 82% no-repeat;
  }
}
@media (max-width: 959px) {
  .home-hero-background {
    --base-height: clamp(520px, 72svh, 740px);
    --buttons-end: calc(324px + var(--top-gap));
  }
}
@media (max-width: 639px) {
  .home-hero-background {
    --buttons-end: 316px;
    /* Keep the ring below the title on portrait screens. */
    background:
      linear-gradient(180deg, #010415 34%, transparent 61%, transparent 83%, #101010),
      #010415 url('../images/blue-ring.png') right bottom / auto 66% no-repeat;
  }
}
.home-hero-background :deep(.VPHomeHero) {
  --vp-button-brand-bg: var(--bussei-teal);
  --vp-button-brand-hover-bg: var(--bussei-teal-light);
  --vp-button-brand-active-bg: var(--bussei-teal-deep);
  --vp-button-brand-text: #0a2035;
  --vp-button-brand-hover-text: var(--vp-button-brand-text);
  --vp-button-brand-active-text: white;
  padding-top: calc(var(--vp-nav-height) + var(--vp-layout-top-height, 0px) + var(--top-gap));
  padding-bottom: clamp(32px, 4vw, 52px);
}
.home-hero-background :deep(.heading .text) {
  margin-top: 1lh;
}
.home-hero-background :deep(.heading),
.home-hero-background :deep(.tagline) {
  color: white;
  text-shadow: 0 1px 6px rgb(0 0 0 / 45%);
}
.home-hero-background :deep(.actions) {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  max-width: 348px;
  gap: 12px;
  margin: 0;
}
.home-hero-background :deep(.action) { padding: 0; }
.home-hero-background :deep(.VPButton.medium) {
  width: 100%;
  padding-inline: 0;
  font-size: clamp(13px, 3.6vw, 14px);
}
@media (max-width: 479px) {
  .home-hero-background :deep(.heading .text) { font-size: min(32px, 8.6vw); }
  .home-hero-background :deep(.tagline) { font-size: min(18px, 5.1vw); }
  .home-hero-background :deep(.actions) { gap: 6px; }
}
:global(.VPNavBar.home.top:not(.screen-open) :is(.VPNavBarTitle, .VPNavBarMenuLink, .VPNavBarHamburger, .VPSocialLink, .VPFlyout > button)) {
  --vp-c-text-1: white;
  --vp-c-text-2: #eaeaea;
  --vp-c-brand-1: var(--bussei-teal);
}
@media (max-width: 767px) {
  :global(.VPNavBar.home.top:not(.screen-open) .DocSearch-Button) {
    --vp-c-text-1: white;
  }
}
.home-articles {
  max-width: 1056px;
  margin: 0 auto;
  padding: 8px 24px 56px;
  line-break: strict;
}
.home-articles :deep(h2),
.home-articles :deep(.recent-articles > summary) {
  border-top: none;
  border-bottom: 2px solid var(--vp-c-brand-1);
  margin: 32px 0 0;
  padding: 0 0 10px;
  font-size: 1.25rem;
}
.home-articles :deep(h3) {
  margin: 20px 0 2px;
  color: var(--vp-c-text-2);
  font-size: .85rem;
  font-weight: 500;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}
.home-articles :deep(ul) {
  margin: 0;
  padding: 0;
  list-style: none;
}
.home-articles :deep(li) { margin: 0; }
.home-articles :deep(li a) {
  display: block;
  padding: 8px 0;
  color: var(--vp-c-text-1);
  line-height: 1.8;
  text-wrap: pretty;
  text-decoration: none;
}
.home-articles :deep(details.custom-block) {
  margin: 0;
  padding: 0;
  border: 0;
  border-bottom: 1px solid var(--vp-c-divider);
  border-radius: 0;
  background: none;
  font-size: 1rem;
}
.home-articles :deep(details.custom-block summary) {
  margin: 0;
  padding: 14px 0;
  color: var(--vp-c-brand-1);
  font-size: 1rem;
}
.home-articles :deep(.recent-articles > summary) {
  cursor: pointer;
  font-weight: 600;
  line-height: 1.6;
}
.home-articles :deep(.recent-articles > summary::marker) {
  color: var(--vp-c-brand-1);
}
.home-articles :deep(.recent-articles > summary:hover) {
  color: var(--vp-c-brand-1);
}
.home-articles :deep(li > a > .field-badge) {
  color: var(--vp-c-text-1);
  background: var(--vp-c-default-soft);
  border-color: var(--vp-c-divider);
}
.home-articles :deep(.more-articles) {
  clear: both;
  margin-top: 16px;
}
.home-articles :deep(.more-articles > summary) {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 44px;
  border-radius: 8px;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: .95rem;
  font-weight: 600;
  cursor: pointer;
  list-style: none;
}
.home-articles :deep(.more-articles > summary:hover) {
  color: var(--vp-c-brand-2);
}
.home-articles :deep(.more-articles > summary::-webkit-details-marker),
.home-articles :deep(.more-articles:not([open]) > summary span:last-child),
.home-articles :deep(.more-articles[open] > summary span:first-child) {
  display: none;
}
.home-articles :deep(.more-articles > summary::after) {
  content: '';
  width: 8px;
  height: 8px;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: translateY(-2px) rotate(45deg);
}
.home-articles :deep(.more-articles[open] > summary::after) {
  transform: translateY(2px) rotate(225deg);
}
.home-articles :deep(details.custom-block[open]) { padding-bottom: 16px; }
@media (min-width: 760px) {
  .home-articles :deep(h3) {
    float: left;
    clear: left;
    margin: 0;
    padding-top: 16px;
  }
  .home-articles :deep(ul) {
    padding: 8px 0 8px 164px;
    border-bottom: 1px solid var(--vp-c-divider);
  }
  .home-articles :deep(ul:last-child) { border-bottom: none; }
  .home-articles :deep(li a) { padding: 5px 0; }
}
</style>
