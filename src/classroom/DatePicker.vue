<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'

const day = defineModel<string>({ required: true })
const props = defineProps<{ today: string }>()
const month = ref(day.value.slice(0, 7))
const date = computed(() => new Date(month.value + '-01T00:00:00Z'))
const cells = computed(() => {
  const offset = (date.value.getUTCDay() + 6) % 7
  const last = new Date(Date.UTC(date.value.getUTCFullYear(), date.value.getUTCMonth() + 1, 0)).getUTCDate()
  return Array.from({ length: offset + last }, (_, index) => {
    const n = index + 1 - offset
    return n > 0 ? month.value + '-' + String(n).padStart(2, '0') : ''
  })
})
function move(delta: number) {
  const next = new Date(date.value)
  next.setUTCMonth(next.getUTCMonth() + delta)
  month.value = next.toISOString().slice(0, 7)
}
function today() {
  day.value = props.today
  month.value = day.value.slice(0, 7)
}
</script>

<template>
  <div class="calendar" aria-label="预约日期">
    <div class="month">
      <strong>{{ date.getUTCFullYear() }} 年 {{ date.getUTCMonth() + 1 }} 月</strong>
      <button type="button" class="text-btn" @click="today">今天</button>
      <button type="button" class="icon" aria-label="上个月" :disabled="month <= props.today.slice(0,7)" @click="move(-1)"><ChevronLeft /></button>
      <button type="button" class="icon" aria-label="下个月" @click="move(1)"><ChevronRight /></button>
    </div>
    <div class="days">
      <span v-for="label in '一二三四五六日'" :key="label">{{ label }}</span>
      <template v-for="(value, i) in cells" :key="i">
        <button v-if="value" :disabled="value < props.today" :aria-label="value" type="button"
          :class="{ today: value === props.today }" :aria-pressed="value === day" @click="day = value">{{ Number(value.slice(-2)) }}</button>
        <span v-else />
      </template>
    </div>
  </div>
</template>

<style scoped>
.month { display:flex; align-items:center; gap:5px; margin:0 0 13px }
.month strong { font-size:16px; margin-right:auto }
.month .icon { width:29px; height:29px; border:1px solid var(--line); border-radius:8px }
.month svg { width:16px }
.text-btn { margin-right:8px }
.days { display:grid; grid-template-columns:repeat(7, 1fr); gap:4px 0; justify-items:center; align-items:center; font-variant-numeric:tabular-nums }
.days span { color:var(--muted); font-size:13px; margin-bottom:4px }
.days button { border-radius:50%; width:35px; height:35px; font-weight:500; position:relative }
.days button:enabled:hover { background:#e5effb; color:var(--blue) }
.days button[aria-pressed=true], .days button[aria-pressed=true]:hover { color:white; background:var(--blue) }
.today { color:var(--blue) }
.today::after { content:''; position:absolute; bottom:3px; left:calc(50% - 2px); width:4px; height:4px; background:currentColor; border-radius:50% }
</style>
