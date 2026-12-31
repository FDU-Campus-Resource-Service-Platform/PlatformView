<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Armchair, ChevronDown, MapPin, Search } from '@lucide/vue'
import { request, errorMessage } from '../api'
import { shanghaiNow } from '../classroom/model'
import { address, type Location, type Slot } from './model'

interface Place { id: number; name: string; status?: string }
interface Seat { id: number; code: string; seatType: string; features: string[] }
interface Results { seats: Seat[]; locations: Record<number, Location>; nextAfterId?: number }
interface Rules {
  openHour: number; closeHour: number; checkInEarlyMinutes: number; graceMinutes: number
  advanceDays: number; maxMinutes: number
}

defineEmits<{ reserve: [slot: Slot] }>()
const labels = ['校区', '楼宇', '楼层', '房间']
const fields = ['campusId', 'buildingId', 'floorId', 'roomId']
const groups = ref<Place[][]>([[], [], [], []])
const selected = ref(['', '', '', ''])
const date = ref(new Date(Date.parse(shanghaiNow().slice(0, 10)) + 86400000).toISOString().slice(0, 10))
const start = ref('09:00')
const end = ref('11:00')
const type = ref('')
const feature = ref('')
const rules = ref<Rules>()
const seats = ref<Seat[]>([])
const places = ref<Record<number, Location>>({})
const cursor = ref<number>()
const busy = ref(false)
const searched = ref(false)
const error = ref('')
const catalogError = ref('')
const startsAt = computed(() => date.value + 'T' + start.value + ':00')
const endsAt = computed(() => date.value + 'T' + end.value + ':00')
const features: Record<string,string> = { POWER: '插座', WINDOW: '靠窗' }
const types: Record<string,string> = { NORMAL: '普通座位', STANDARD: '标准座位' }
let generation = 0
let directoryVersion = 0
let retryLevel = 0

watch([selected, date, start, end, type, feature], () => {
  generation++
  busy.value = searched.value = false
  seats.value = []
  cursor.value = undefined
  error.value = ''
}, { deep: true, flush: 'sync' })

async function load(level: number) {
  const version = ++directoryVersion
  catalogError.value = ''
  for (let i = level; i < 4; i++) {
    selected.value[i] = ''
    groups.value[i] = []
  }
  if (level === 4 || (level && !selected.value[level - 1])) return
  const [campus, building, floor] = selected.value
  const paths = ['/campuses', '/campuses/' + campus + '/buildings', '/buildings/' + building + '/floors',
    '/floors/' + floor + '/rooms']
  try {
    const data = await request<Place[]>('/resources' + paths[level])
    if (version !== directoryVersion) return
    groups.value[level] = data.filter(item => !item.status || item.status === 'ACTIVE')
    if (level === 0 && groups.value[0].length) {
      selected.value[0] = String(groups.value[0][0].id)
      await load(1)
    }
  } catch (e) {
    if (version === directoryVersion) {
      catalogError.value = errorMessage(e)
      retryLevel = level
    }
  }
}

async function search(after = 0) {
  if (busy.value) return
  if (!selected.value[0] || startsAt.value <= shanghaiNow() || endsAt.value <= startsAt.value) {
    error.value = '请选择校区和未来的有效时段。'
    return
  }
  const version = ++generation
  busy.value = true
  error.value = ''
  if (!after) {
    places.value = {}
    seats.value = []
    searched.value = false
    cursor.value = undefined
  }
  const query = new URLSearchParams({ startsAt: startsAt.value, endsAt: endsAt.value, size: '24' })
  selected.value.forEach((id, i) => { if (id) query.set(fields[i], id) })
  if (type.value) query.set('seatType', type.value)
  if (feature.value) query.set('feature', feature.value)
  try {
    // 服务端按候选座位翻页，整批被占用时仍须继续读取游标。
    do {
      query.set('afterId', String(after))
      const result = await request<Results>('/seat/search?' + query)
      if (version !== generation) return
      if (result.nextAfterId && result.nextAfterId <= after) throw new Error('游标未前进')
      seats.value.push(...result.seats)
      Object.assign(places.value, result.locations)
      cursor.value = result.nextAfterId
      if (result.seats.length || !cursor.value) break
      after = cursor.value
    } while (true)
    searched.value = true
  } catch (e) {
    if (version === generation) error.value = errorMessage(e)
  } finally { if (version === generation) busy.value = false }
}

onMounted(async () => {
  await load(0)
  try { rules.value = await request<Rules>('/seat/rules') }
  catch (e) { error.value = errorMessage(e) }
})
</script>

<template>
  <form class="panel filters" @submit.prevent="search()">
    <div class="location">
      <label v-for="(label, i) in labels" :key="label">{{ label }}
        <span class="select">
          <select v-model="selected[i]" :disabled="i > 0 && !selected[i-1]" @change="load(i+1)">
            <option value="" :disabled="!i">{{ i ? '全部' + label : '请选择校区' }}</option>
            <option v-for="item in groups[i]" :key="item.id" :value="String(item.id)">{{ item.name }}</option>
          </select><ChevronDown />
        </span>
      </label>
    </div>
    <p v-if="catalogError" class="warning" role="alert">{{ catalogError }} <button type="button" @click="load(retryLevel)">重试</button></p>
    <div class="time">
      <label>日期<input v-model="date" type="date" :min="shanghaiNow().slice(0,10)" required /></label>
      <label>开始时间<input v-model="start" type="time" required /></label>
      <label>结束时间<input v-model="end" type="time" required /></label>
      <label>座位类型<input v-model.trim="type" list="seat-types" placeholder="全部类型" maxlength="32" /></label>
      <datalist id="seat-types"><option v-for="(label, code) in types" :key="code" :value="code">{{ label }}</option></datalist>
      <label>设施偏好<input v-model.trim="feature" list="seat-features" placeholder="全部设施" maxlength="64" /></label>
      <datalist id="seat-features"><option v-for="(label, code) in features" :key="code" :value="code">{{ label }}</option></datalist>
      <button class="primary" :disabled="busy || !selected[0]"><Search :size="17" />查找空座</button>
    </div>
    <small v-if="rules">开放 {{ rules.openHour }}:00–{{ rules.closeHour }}:00 · 开始前 {{ rules.checkInEarlyMinutes }} 分钟可签到，开始后 {{ rules.graceMinutes }} 分钟或预约结束时截止
      <template v-if="rules.advanceDays"> · 最多提前 {{ rules.advanceDays }} 天</template>
      <template v-if="rules.maxMinutes"> · 单次最多 {{ rules.maxMinutes }} 分钟</template>
    </small>
  </form>
  <p v-if="error" class="warning" role="alert">{{ error }}</p>
  <div v-if="busy" class="empty" role="status">正在查询空座…</div>
  <div v-else-if="!searched" class="empty"><Armchair :size="38" /><p>选择自习地点与时段，查找可预约的座位。</p></div>
  <div v-else-if="!seats.length" class="empty">没有符合条件的空座，请更换地点或时段。</div>
  <section v-if="seats.length">
    <div class="page-head"><h2>可预约座位</h2><small>已显示 {{ seats.length }} 个</small></div>
    <div class="results">
      <article v-for="seat in seats" :key="seat.id" class="panel">
        <h2><Armchair />{{ seat.code }} <small>{{ types[seat.seatType] || seat.seatType }}</small></h2>
        <p><MapPin :size="16" />{{ places[seat.id] ? address(places[seat.id]) : '位置暂不可用' }}</p>
        <div><span v-for="item in seat.features" :key="item" class="badge">{{ features[item] || item }}</span>
          <button class="secondary" :disabled="!places[seat.id]" @click="$emit('reserve', {seatId:seat.id, startsAt, endsAt, location:places[seat.id]})">预约</button>
        </div>
      </article>
    </div>
    <div v-if="cursor" class="pagination"><button :disabled="busy" @click="search(cursor)">加载更多</button></div>
  </section>
</template>

<style scoped>
.filters { padding:24px; margin-bottom:26px }
.location,.time,.results { display:grid; gap:16px; grid-template-columns:repeat(4,minmax(0,1fr)) }
.time { grid-template-columns:1.35fr repeat(4,minmax(0,1fr)) auto; align-items:end; margin:18px 0 12px }
label { min-width:0 }
.results { grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr)) }
article { padding:20px; overflow-wrap:anywhere }
article small { margin-left:auto }
article p,article div { display:flex; align-items:center; gap:7px; color:var(--muted); font-size:14px; margin-top:12px }
article div { flex-wrap:wrap }
article button { margin-left:auto }
.badge { background:var(--tint); color:var(--blue) }
@media(max-width:1000px) { .time { grid-template-columns:repeat(3,minmax(0,1fr)) } }
@media(max-width:680px) {
  .filters { padding:16px }
  .location,.time { grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px }
  .time label:first-child,.time button { grid-column:1/-1 }
}
</style>
