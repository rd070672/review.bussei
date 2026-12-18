<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const showUp = ref(false)
const showDown = ref(false)
let observer: ResizeObserver | undefined
let goingDown = false
let lastY = 0

function update() {
  const root = document.documentElement
  const limit = root.scrollHeight - root.clientHeight
  // On short pages, keep the way back available at the bottom.
  showUp.value = limit > 2 && window.scrollY >= Math.min(320, limit / 2)
  showDown.value = limit - window.scrollY > 2
  if (!showDown.value || window.scrollY < lastY) goingDown = false
  lastY = window.scrollY
}

function jump(toEnd: boolean) {
  goingDown = toEnd
  window.scrollTo({
    top: toEnd ? document.documentElement.scrollHeight : 0,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  })
}

onMounted(() => {
  update()
  window.addEventListener('scroll', update, { passive: true })
  window.addEventListener('resize', update)
  // The home archive expands and article figures may load after navigation.
  observer = new ResizeObserver(() => {
    update()
    // Lazy images can move the end past the browser's original scroll target.
    if (goingDown) jump(true)
  })
  observer.observe(document.body)
})

onUnmounted(() => {
  observer?.disconnect()
  window.removeEventListener('scroll', update)
  window.removeEventListener('resize', update)
})
</script>

<template>
  <div v-if="showUp || showDown" class="page-scroll" role="group" aria-label="ページ内の移動">
    <button v-if="showUp" type="button" aria-label="一番上へ" title="一番上へ" @click="jump(false)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11l7-7 7 7M12 4v16" /></svg>
    </button>
    <button v-if="showDown" type="button" aria-label="一番下へ" title="一番下へ" @click="jump(true)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l7 7 7-7M12 20V4" /></svg>
    </button>
  </div>
</template>

<style scoped>
.page-scroll {
  position: fixed;
  z-index: calc(var(--vp-z-index-footer) + 1);
  right: calc(clamp(24px, 2vw, 28px) + env(safe-area-inset-right));
  bottom: calc(18px + env(safe-area-inset-bottom));
  display: grid;
  gap: 8px;
  /* Let links beneath the space between the floating buttons stay clickable. */
  pointer-events: none;
}
button {
  pointer-events: auto;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 50%;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-brand-1);
  box-shadow: 0 2px 10px rgb(0 0 0 / 18%);
}
button:hover { border-color: currentColor; }
button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@media screen and (max-width: 959px) {
  /* A visible scrollbar can reduce a 320px window below the theme minimum. */
  :global(body:has(.VPHome, .article-heart)) { min-width: 0; }
}
@media print {
  .page-scroll { display: none; }
}
</style>
