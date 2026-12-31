<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { request, errorMessage } from '../api'
import { shanghaiNow, stamp } from '../classroom/model'
import { localTime } from './model'

const metrics = { total:'预约总数', attended:'已签到', noShows:'签到违约', cancelled:'已取消', excused:'免违约' }
const types: Record<string, string> = { PERSONAL:'个人预约', CLASSROOM:'整室申请', M3_MAINTENANCE:'维修工单' }
interface Source { type: string; sourceId: string; startsAt?: string; endsAt?: string }
const date = ref(shanghaiNow().slice(0,10))
const summary = ref<Record<string, number>>()
const seatId = ref<number>()
const start = ref(date.value + 'T09:00')
const end = ref(date.value + 'T11:00')
const sources = ref<Source[]>()
const error = ref('')
const busy = ref(false)
const page = ref(1)

async function query(stats: boolean, target = 1) {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    if (stats) summary.value = await request('/seat/statistics?date=' + date.value)
    else {
      const params = new URLSearchParams({ seatId: String(seatId.value), startsAt: localTime(start.value),
        endsAt: localTime(end.value), page: String(target) })
      sources.value = await request<Source[]>('/seat/sources?' + params)
      page.value = target
    }
  } catch (e) { error.value = errorMessage(e) }
  finally { busy.value = false }
}

watch(date, () => { summary.value = undefined })
watch([seatId, start, end], () => { sources.value = undefined })
onMounted(() => query(true))
</script>

<template>
  <p v-if="error" role="alert" class="warning">{{ error }}</p>
  <section class="panel">
    <h2>按预约开始日统计</h2>
    <form @submit.prevent="query(true)">
      <label>统计日期<input type="date" v-model="date" required :disabled="busy" /></label>
      <button class="secondary" :disabled="busy">查看统计</button>
    </form>
    <div v-if="summary" class="numbers">
      <div v-for="(label,key) in metrics" :key="key"><small>{{ label }}</small><strong>{{ summary[key] }}</strong></div>
    </div>
  </section>
  <section class="panel">
    <h2>座位占用来源</h2>
    <form @submit.prevent="query(false)">
      <label>座位 ID<input type="number" min="1" v-model="seatId" required :disabled="busy" /></label>
      <label>查询开始<input type="datetime-local" v-model="start" required :disabled="busy" /></label>
      <label>查询结束<input type="datetime-local" v-model="end" required :disabled="busy" /></label>
      <button class="primary" :disabled="busy || end <= start">查询来源</button>
    </form>
    <p v-if="sources && !sources.length">当前查询范围内没有有效占用或维修限制。</p>
    <div v-for="row in sources" :key="row.type + row.sourceId" class="record">
      <strong>{{ types[row.type] || row.type }}</strong><span>{{ row.sourceId }}</span>
      <small v-if="row.startsAt && row.endsAt">{{ stamp(row.startsAt) }} – {{ stamp(row.endsAt) }}</small>
    </div>
    <div class="pagination" v-if="sources && (page > 1 || sources.length === 100)">
      <button :disabled="page === 1 || busy" @click="query(false,page-1)">上一页</button>{{ page }}
      <button :disabled="sources.length < 100 || busy" @click="query(false,page+1)">下一页</button>
    </div>
  </section>
</template>

<style scoped>
section { padding:22px; margin-bottom:18px; overflow-wrap:anywhere }
form,.numbers { display:flex; flex-wrap:wrap; align-items:end; gap:16px; margin:16px 0 }
label { max-width:100% }
.numbers div { flex:1; min-width:78px }
strong { display:block; font-size:22px }
.record { padding:14px 0 }
.record strong { font-size:15px }
</style>
