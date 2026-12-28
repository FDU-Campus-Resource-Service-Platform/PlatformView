<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { ChevronDown, MapPin, Send, Wrench } from '@lucide/vue'
import { errorMessage, request } from '../api'
import RoomPicker from '../shared/RoomPicker.vue'
import type { RoomSelection } from '../shared/rooms'
import { tickets, type Ticket, type Urgency } from './model'

const emit = defineEmits<{ submitted: [ticket: Ticket]; cancel: [] }>()
const place = ref<RoomSelection>({ label: '' })
const seats = ref<{ id: number; name: string; code: string }[]>([])
const seatId = ref<number>()
const loadingSeats = ref(false)
const seatError = ref('')
const title = ref('')
const description = ref('')
const urgency = ref<Urgency>('NORMAL')
const busy = ref(false)
const error = ref('')
const ready = computed(() => place.value.roomId && title.value.trim() && description.value.trim() && !busy.value)
let generation = 0

async function locate(next: RoomSelection) {
  const current = ++generation
  place.value = next
  seatId.value = undefined
  seats.value = []
  seatError.value = ''
  loadingSeats.value = !!next.roomId
  if (!next.roomId) return
  try {
    const options = await request<typeof seats.value>('/resources/rooms/' + next.roomId + '/seats')
    if (current === generation) seats.value = options
  } catch (e) {
    if (current === generation) seatError.value = errorMessage(e)
  } finally {
    if (current === generation) loadingSeats.value = false
  }
}

async function submit() {
  if (!ready.value) return
  busy.value = true
  error.value = ''
  try {
    const ticket = await request<Ticket>(tickets, {
      roomId: place.value.roomId, seatId: seatId.value, title: title.value.trim(),
      description: description.value.trim(), urgency: urgency.value,
    })
    if (!ticket?.id || ticket.status !== 'REPORTED') throw new Error()
    emit('submitted', ticket)
  } catch (e) {
    error.value = errorMessage(e) + ' 再次提交前请先检查“我的报修”。'
  } finally { busy.value = false }
}

onUnmounted(() => { generation++ })
</script>

<template>
  <form class="reservation" @submit.prevent="submit">
    <section class="panel place">
      <h2><MapPin />故障位置</h2>
      <RoomPicker :busy="busy" @change="locate" />
      <label class="seat">座位（选填）
        <span class="select">
          <select v-model="seatId" :disabled="busy || loadingSeats || !seats.length">
            <option :value="undefined">{{ loadingSeats ? '正在加载座位…' : '不指定座位' }}</option>
            <option v-for="seat in seats" :key="seat.id" :value="seat.id">{{ seat.name || seat.code }}</option>
          </select><ChevronDown />
        </span>
      </label>
      <div v-if="seatError" class="warning" role="alert">
        座位加载失败，可直接报修房间。<button type="button" :disabled="busy" @click="locate(place)">重试</button>
      </div>
      <fieldset :disabled="busy">
        <legend>紧急程度</legend>
        <label><input v-model="urgency" name="urgency" type="radio" value="NORMAL" />普通</label>
        <label><input v-model="urgency" name="urgency" type="radio" value="URGENT" />紧急</label>
        <p><small>漏水、用电安全等需尽快处理的情况请选择紧急。</small></p>
      </fieldset>
    </section>
    <section class="panel place">
      <h2><Wrench />故障信息</h2>
      <label>故障标题
        <input v-model="title" maxlength="128" required :disabled="busy" placeholder="例如，靠窗的插座无法供电" />
      </label>
      <label class="purpose">故障描述
        <textarea v-model="description" maxlength="4000" rows="6" required :disabled="busy"
          placeholder="请说明故障现象、具体位置和影响范围。" />
        <small>请勿填写手机号、密码等个人信息。{{ description.length }} / 4000</small>
      </label>
    </section>
    <div class="panel summary">
      <strong>{{ place.label || '请选择故障位置' }}</strong>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="buttons">
        <button type="button" class="secondary" :disabled="busy" @click="emit('cancel')">返回</button>
        <button class="primary" :disabled="!ready"><Send :size="17" />{{ busy ? '正在提交…' : '提交报修' }}</button>
      </div>
    </div>
  </form>
</template>

<style scoped>
.seat, fieldset { margin:22px 0 0 }
fieldset p { margin-top:8px }
.buttons { display:flex; margin-left:auto; gap:12px }
.summary { flex-wrap:wrap; overflow-wrap:anywhere }
.summary .error { color:#ad3031 }
@media(max-width:780px) {
  .buttons { width:100% }
  .summary .primary { width:auto; flex:1 }
}
</style>
