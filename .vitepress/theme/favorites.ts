import { onMounted, onUnmounted, ref } from 'vue'

// One key per article keeps edits in different tabs independent.
// Missing = never liked, 0 = removed, positive timestamp = saved.
const prefix = 'bussei:favorite:v1:'

export function savedAt(slug: string) {
  const raw = localStorage.getItem(prefix + slug)
  if (raw === null) return null
  const time = Number(raw)
  return Number.isSafeInteger(time) && time >= 0 && time <= 8.64e15 ? time : null
}

export function useFavorites(refresh: () => void) {
  const error = ref('')

  function sync() {
    try {
      refresh()
      error.value = ''
    } catch {
      error.value = 'このブラウザではお気に入りを読み込めません。サイトデータの設定をご確認ください。'
    }
  }

  function setFavorite(slug: string, save: boolean) {
    try {
      const firstLike = save && savedAt(slug) === null
      localStorage.setItem(prefix + slug, save ? String(Date.now()) : '0')
      sync()
      if (!error.value) window.dispatchEvent(new CustomEvent('bussei:metric', { detail: save ? 'favorite_add' : 'favorite_remove' }))
      return firstLike
    } catch {
      error.value = 'お気に入りを変更できませんでした。ブラウザの保存設定や空き容量をご確認ください。'
      return false
    }
  }

  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key.startsWith(prefix)) sync()
  }

  onMounted(() => {
    sync()
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', sync)
  })
  onUnmounted(() => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('pageshow', sync)
  })
  return { error, setFavorite }
}
