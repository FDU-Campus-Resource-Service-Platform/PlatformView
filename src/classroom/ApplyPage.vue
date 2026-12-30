<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { matchesSubmission } from './receipts'
import { ArrowRight, CalendarDays, ChevronDown, Clock3, MapPin, Send } from '@lucide/vue'
import { ApiError, request, errorMessage } from '../api'
import { applications, rememberRoom, shanghaiNow, submittedId, type Booking } from './model'
import { eligibleRooms, type Place } from './roomEligibility'
import DatePicker from './DatePicker.vue'

const router = useRouter()
const labels = ['校区', '教学楼', '楼层', '教室']
const choices = ref<Place[][]>([[], [], [], []])
const selection = ref<(number | undefined)[]>([undefined, undefined, undefined, undefined])
const fetching = ref(-1)
const loadError = ref('')
const now = ref(shanghaiNow())
const today = computed(() => now.value.slice(0, 10))
const day = ref(new Date(Date.parse(today.value) + 86400000).toISOString().slice(0, 10))
const start = ref('09:00')
const end = ref('11:00')
const lastDay = ref('')
const crossDay = ref(false)
const purpose = ref('')
const message = ref('')
const busy = ref(false)
const startsAt = computed(() => day.value + 'T' + start.value + ':00')
const endsAt = computed(() => (crossDay.value ? lastDay.value : day.value) + 'T' + end.value + ':00')
const invalidTime = computed(() => {
  if (!start.value || !end.value) return '请填写开始和结束时间。'
  if (crossDay.value && lastDay.value <= day.value) return '跨日使用须选择晚于预约日期的结束日期。'
  if (startsAt.value <= now.value) return '开始时间须晚于当前时间。'
  if (endsAt.value <= startsAt.value) return '结束时间须晚于开始时间。'
  return ''
})
const selectedNames = computed(() => choices.value.map((list, i) => list.find(p => p.id === selection.value[i])?.name).filter(Boolean))
let loadId = 0
let retryLevel = 0

async function load(level: number) {
  const version = ++loadId
  if (level >= labels.length) {
    message.value = ''
    return
  }
  loadError.value = ''
  for (let i = level; i < labels.length; i++) {
    selection.value[i] = undefined
    choices.value[i] = []
  }
  fetching.value = level
  const [campus, building, floor] = selection.value
  const paths = ['/campuses', '/campuses/' + campus + '/buildings', '/buildings/' + building + '/floors', '/floors/' + floor + '/rooms']
  try {
    const data = await request<Place[]>('/resources' + paths[level])
    if (version !== loadId) return
    let active = (data ?? []).filter(item => level === 2 || item.status === 'ACTIVE')
    if (level === 3) {
      const { rooms, warning } = await eligibleRooms(active)
      if (version !== loadId) return
      active = rooms
      if (warning) {
        loadError.value = warning
        retryLevel = level
      }
      const buildingName = choices.value[1].find(item => item.id === building)?.name
      for (const room of active) rememberRoom(room.id, [buildingName, room.name].filter(Boolean).join(' · '))
    }
    choices.value[level] = active
    if (!active.length) {
      retryLevel = level
      loadError.value ||= level === 3 ? '当前楼层没有可申请的教室，请更换楼层或重试。'
        : '当前没有可用的' + labels[level] + '，请更换位置或重新加载。'
    } else if (active.length === 1 && level !== 3) {
      selection.value[level] = active[0].id
      await load(level + 1)
    }
  } catch (error) {
    if (version === loadId) {
      loadError.value = errorMessage(error)
      retryLevel = level
    }
  } finally {
    if (version === loadId) fetching.value = -1
  }
}

async function submit() {
  now.value = shanghaiNow()
  const [, , floorId, roomId] = selection.value
  if (busy.value || invalidTime.value || !floorId || !roomId || !purpose.value.trim()) return
  busy.value = true
  message.value = ''
  try {
    const payload = { floorId, roomId, purpose: purpose.value.trim(), startsAt: startsAt.value, endsAt: endsAt.value }
    const booking = await request<Booking>(applications, payload)
    if (!matchesSubmission(booking, payload)) {
      message.value = '提交回执与申请不符，请先查看“我的申请”，避免重复提交。'
      return
    }
    submittedId.value = booking.id
    await router.push({ name: 'mine' })
  } catch (error) {
    if (error instanceof ApiError && error.code === 8112) {
      message.value = '教室已不可用或不在可申请范围内，请重新选择。'
      await load(3)
    } else {
      message.value = errorMessage(error) + ' 重试前请先查看“我的申请”。'
    }
  } finally { busy.value = false }
}

const timer = window.setInterval(() => { now.value = shanghaiNow() }, 30000)
onMounted(() => load(0))
onUnmounted(() => { clearInterval(timer); loadId++ })
</script>

<template>
  <div class="hero">
    <h1>预约教室</h1>
    <p>选择教室和使用时段，提交申请后可在「我的申请」查看审批进度。</p>
  </div>
  <form class="reservation" @submit.prevent="submit">
    <section class="panel place">
      <h2><MapPin />选择教室</h2>
      <div class="fields">
        <label v-for="(label, i) in labels" :key="label">{{ label }}
          <span class="select">
            <select v-model="selection[i]" :disabled="!choices[i].length || busy" required @change="load(i + 1)">
              <option disabled :value="undefined">{{ fetching === i ? '加载中…' : '请选择' + label }}</option>
              <option v-for="item in choices[i]" :key="item.id" :value="item.id">{{ item.name }}</option>
            </select><ChevronDown />
          </span>
        </label>
      </div>
      <div v-if="loadError" class="warning" role="alert">{{ loadError }}<button type="button" :disabled="busy" @click="load(retryLevel)">重试</button></div>
      <label class="purpose">申请用途
        <textarea v-model="purpose" maxlength="300" rows="5" required placeholder="请说明活动内容、使用需求等，供审批人参考。" :disabled="busy" />
        <small>{{ purpose.length }} / 300</small>
      </label>
    </section>
    <section class="panel timing">
      <h2><CalendarDays />预约时段<small>北京时间</small></h2>
      <DatePicker v-model="day" :today="today" @update:model-value="lastDay = ''" />
      <div class="fields">
        <label>开始时间<input v-model="start" type="time" required /></label>
        <label>结束时间<input v-model="end" type="time" required /></label>
      </div>
      <label class="cross"><input v-model="crossDay" type="checkbox" />跨日使用</label>
      <label v-if="crossDay" class="end-date">结束日期<input v-model="lastDay" :min="day" type="date" required /></label>
      <p v-if="invalidTime" class="error" role="alert">{{ invalidTime }}</p>
    </section>
    <div class="panel summary">
      <div>
        <strong>{{ selectedNames.join(' · ') || '请选择预约教室' }}</strong>
        <p><Clock3 :size="15" />{{ day }} {{ start }} <ArrowRight :size="15" /> {{ crossDay ? lastDay : '' }} {{ end }}</p>
      </div>
      <span v-if="message" role="alert" class="error">{{ message }}</span>
      <button class="primary" :disabled="busy || !selection[3] || !purpose.trim() || !!invalidTime">
        <Send :size="17" />{{ busy ? '正在提交…' : '提交申请' }}
      </button>
    </div>
  </form>
</template>
