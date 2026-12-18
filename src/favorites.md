---
sidebar: false
aside: false
prev: false
next: false
lastUpdated: false
search: false
head:
  - - meta
    - name: robots
      content: noindex
---

<script setup>
import { data as articles } from './articles.data.mjs'
import FavoriteList from '../.vitepress/theme/components/FavoriteList.vue'
</script>

# お気に入り

<FavoriteList :articles="articles" />

<noscript>お気に入りの表示には JavaScript が必要です。</noscript>
