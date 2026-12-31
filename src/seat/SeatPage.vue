<script setup lang="ts">
import { computed, inject, ref, type Ref } from 'vue'
import { Armchair, CalendarCheck, ChartColumn, CircleAlert } from '@lucide/vue'
import { errorMessage, request, user } from '../api'
import { shanghaiNow } from '../classroom/model'
import { address, localTime, type Reservation, type Slot } from './model'
import SeatSearch from './SeatSearch.vue'
import SeatHistory from './SeatHistory.vue'
import SeatOperations from './SeatOperations.vue'

const canAudit = inject<Ref<boolean>>('seatAudit')
const tabs = [
  { title: '查找座位', icon: Armchair }, { title: '我的预约', icon: CalendarCheck },
  { title: '违约记录', icon: CircleAlert }, { title: '运营统计', icon: ChartColumn },
]
const page = ref(0)
const refresh = ref(0)
const dialog = ref<HTMLDialogElement>()
const pending = ref<Slot>()
const again = ref(false)
const saving = ref(false)
const message = ref('')
const failure = ref('')
const tomorrow = () => new Date(Date.parse(shanghaiNow().slice(0, 10)) + 86400000).toISOString().slice(0, 10)
const valid = computed(() => pending.value && pending.value.startsAt > shanghaiNow()
  && pending.value.endsAt > pending.value.startsAt)

function prepare(slot: Slot, reuse = false) {
  again.value = reuse
  pending.value = { ...slot }
  if (reuse) {
    const duration = Date.parse(slot.endsAt + 'Z') - Date.parse(slot.startsAt + 'Z')
    const start = tomorrow() + slot.startsAt.slice(10)
    pending.value.startsAt = start
    pending.value.endsAt = new Date(Date.parse(start + 'Z') + duration).toISOString().slice(0, 19)
  }
  failure.value = message.value = ''
  dialog.value?.showModal()
}

async function submit() {
  if (!pending.value || !valid.value || saving.value) return
  const { seatId, location, startsAt, endsAt } = pending.value
  saving.value = true
  failure.value = ''
  try {
    const body = { seatId, campusId: location.campusId, startsAt: localTime(startsAt), endsAt: localTime(endsAt) }
    const result = await request<Reservation>('/seat/reservations', body)
    if (!result?.id || result.seatId !== seatId || result.userId !== user.value?.id
      || result.startsAt !== body.startsAt || result.endsAt !== body.endsAt) {
      failure.value = '预约回执与提交内容不符，请查看我的预约。'
      return
    }
    dialog.value?.close()
    message.value = location.seatCode + ' 预约成功，请按预约记录中的时间签到。'
    refresh.value++
    page.value = 1
  } catch (error) {
    failure.value = errorMessage(error)
  } finally { saving.value = false }
}
</script>

<template>
  <section class="page-head"><h1>自习座位</h1><small>北京时间</small></section>
  <div class="seat-tabs">
    <button v-for="(tab, i) in tabs.slice(0, canAudit ? 4 : 3)" :key="tab.title"
      :aria-pressed="page === i" @click="page = i; message = ''">
      <component :is="tab.icon" :size="17" />{{ tab.title }}
    </button>
  </div>
  <p v-if="message" role="status" class="success">{{ message }}</p>
  <SeatSearch v-if="page === 0" @reserve="prepare" />
  <SeatHistory v-else-if="page === 1 || page === 2" :key="page + '-' + refresh" :violations="page === 2"
    @reuse="prepare($event, true)" @changed="message = ''" />
  <SeatOperations v-else-if="canAudit" />
  <dialog ref="dialog" @cancel="saving && $event.preventDefault()" aria-labelledby="confirm-title">
    <form v-if="pending" @submit.prevent="submit">
      <h2 id="confirm-title">{{ again ? '再约一次' : '确认座位' }}</h2>
      <div class="review-detail"><strong>{{ pending.location.seatCode }}</strong><p>{{ address(pending.location) }}</p></div>
      <label>预约开始<input v-model="pending.startsAt" type="datetime-local" step="1" required :disabled="saving" /></label>
      <label>预约结束<input v-model="pending.endsAt" type="datetime-local" step="1" required :disabled="saving" /></label>
      <p v-if="!valid" class="error">请选择未来时段，结束时间须晚于开始时间。</p>
      <p v-if="failure" class="error" role="alert">{{ failure }}</p>
      <div class="dialog-actions">
        <button class="secondary" type="button" :disabled="saving" @click="dialog?.close()">返回</button>
        <button class="primary" :disabled="saving || !valid">{{ saving ? '提交中…' : '确认预约' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.seat-tabs { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:20px }
.seat-tabs button { padding:9px 16px; border-radius:9px; color:var(--muted); font-weight:550 }
.seat-tabs button[aria-pressed=true] { background:var(--blue); color:white }
dialog label { margin-top:14px }
@media(max-width:600px) {
  .seat-tabs button { padding:8px 9px; font-size:13px; gap:5px }
  .seat-tabs button svg { display:none }
}
</style>
