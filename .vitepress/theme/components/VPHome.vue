<script setup lang="ts">
import { VPHomeHero } from 'vitepress/theme'
</script>

<template>
  <main class="VPHome">
    <div class="home-hero-background">
      <VPHomeHero />
    </div>
    <div class="home-articles vp-doc">
      <Content />
    </div>
  </main>
</template>

<style scoped>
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
@media (max-width: 767px) {
  .home-hero-background {
    --buttons-end: 316px;

    background:
      linear-gradient(180deg, #010415b0 0%, #01041588 44%, transparent 85%, #101010),
      linear-gradient(90deg, #010415cc, #01041573 65%, transparent 95%),
      #010415 url('../images/home-mobile.webp') 87% center / cover no-repeat;
  }
}
.home-hero-background :deep(.VPHomeHero) {
  --vp-button-brand-bg: var(--bussei-action-bg);
  --vp-button-brand-hover-bg: var(--bussei-action-hover);
  --vp-button-brand-active-bg: var(--accent);
  --vp-button-brand-text: var(--bussei-action-text);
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
.home-articles :deep(details.custom-block[open]) { padding-bottom: 16px; }
@media (min-width: 760px) {
  .home-articles {
    --date-column: 12rem;
  }
  .home-articles :deep(h3) {
    float: left;
    clear: left;
    margin: 0;
    width: var(--date-column);
    padding: 30px 0 0 20px;
  }
  /* Reserve the date column for every row, including rows below the float. */
  .home-articles.vp-doc :deep(h3 + ul:has(.field-badge)) {
    padding-inline-start: var(--date-column);
  }
  .home-articles :deep(li a) { padding: 5px 0; }
}
</style>
