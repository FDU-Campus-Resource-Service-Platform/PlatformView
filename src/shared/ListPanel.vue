<script setup lang="ts">
import { ChevronLeft, ChevronRight, Inbox, RefreshCw } from '@lucide/vue'
defineProps<{ busy: boolean; error: string; count: number; page: number; size: number; empty: string }>()
defineEmits<{ load: [page: number] }>()
</script>
<template>
  <section class="panel list" :aria-busy="busy">
    <div class="toolbar">
      <slot name="tools" />
      <button class="text-btn" :disabled="busy" @click="$emit('load', page)"><RefreshCw :size="16" />刷新</button>
    </div>
    <div v-if="error" class="warning" role="alert">{{ error }}<button :disabled="busy" @click="$emit('load', page)">重试</button></div>
    <div v-if="busy" class="empty" role="status">正在加载…</div>
    <slot v-else-if="count" />
    <div v-else-if="!error" class="empty"><Inbox :size="40" /><p>{{ page > 1 ? '这一页没有更多记录' : empty }}</p><slot name="empty" /></div>
    <footer v-if="page > 1 || count === size" class="pagination">
      <button :disabled="busy || page === 1" @click="$emit('load', page - 1)"><ChevronLeft :size="16" />上一页</button>
      第 {{ page }} 页
      <button :disabled="busy || count < size" @click="$emit('load', page + 1)">下一页<ChevronRight :size="16" /></button>
    </footer>
  </section>
</template>
