<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Check, X } from '@lucide/vue'
import { ApiError, errorMessage, request } from '../api'
import { roomLabel } from '../shared/rooms'
import { actions, operation, stamp, statuses, tickets, type Queue, type QueueItem, type Ticket, type TicketEvent, type TicketStatus } from './model'
import TechnicianPicker from './TechnicianPicker.vue'

const props = defineProps<{ item: QueueItem; queue: Queue; canAccept: boolean }>()
const emit = defineEmits<{ close: []; updated: [message: string, stale?: boolean] }>()
const dialog = ref<HTMLDialogElement>()
const path = tickets + '/' + props.item.id
const dispatching = props.queue === 'dispatch' || props.queue === 'reassign'
const detail = ref<Ticket>()
const ticket = computed(() => detail.value ?? props.item)
const step = computed(() => operation(props.queue, ticket.value, props.canAccept))
const events = ref<TicketEvent[]>([])
const loading = ref(!dispatching)
const loadError = ref('')
const problem = ref('')
const saving = ref(false)
const technician = ref<number>()
const accepted = ref<boolean>()
const rating = ref<number>()
const comment = ref('')
const location = ref(roomLabel(props.item.roomId))
const seat = ref(props.item.seatId ? '座位 #' + props.item.seatId : '')

const submitLabel = computed(() => {
  switch (step.value) {
    case 'assignment': return props.queue === 'reassign' ? '确认改派' : '确认派单'
    case 'start': return '确认开始维修'
    case 'completion': return '提交完工'
    case 'acceptance': return accepted.value === false ? '确认退回' : '确认验收'
    case 'evaluation': return '提交评价'
  }
})
const ready = computed(() => {
  if (saving.value || loading.value || loadError.value || !step.value) return false
  if (step.value === 'assignment') return !!technician.value && technician.value !== props.item.assignedTechnicianUserId
  if (step.value === 'acceptance') return accepted.value !== undefined
  if (step.value === 'evaluation') return !!rating.value
  return true
})

async function read() {
  loading.value = true
  loadError.value = ''
  try {
    const [current, history] = await Promise.all([request<Ticket>(path), request<TicketEvent[]>(path + '/events')])
    if (current.id !== props.item.id || !Array.isArray(history)) throw new Error()
    detail.value = current
    events.value = history
  } catch (e) {
    loadError.value = errorMessage(e)
  } finally { loading.value = false }
}

onMounted(() => {
  dialog.value?.showModal()
  // 调度列表只提供派单所需信息，调度员不因此获得工单历史的查看权。
  if (!dispatching) read()
  const rooms = '/resources/rooms/' + props.item.roomId
  request<{ name: string; code: string }>(rooms).then(room => {
    location.value = room.name + (room.code && room.code !== room.name ? ' · ' + room.code : '')
  }).catch(() => { /* 目录暂不可用时保留工单中的位置编号。 */ })
  if (props.item.seatId) {
    request<{ id: number; name: string; code: string }[]>(rooms + '/seats').then(list => {
      const match = list.find(option => option.id === props.item.seatId)
      if (match) seat.value = match.name || match.code
    }).catch(() => { /* 仍可按座位编号定位。 */ })
  }
})

async function submit() {
  const action = step.value
  if (!action || !ready.value) return
  saving.value = true
  problem.value = ''
  const note = comment.value.trim() || undefined
  const payload = {
    assignment: { technicianUserId: technician.value, previousTechnicianUserId: props.item.assignedTechnicianUserId },
    start: {},
    completion: { repairNote: note },
    acceptance: { accepted: accepted.value, comment: note },
    evaluation: { rating: rating.value, comment: note },
  }
  const expected: Record<keyof typeof payload, TicketStatus> = {
    assignment: 'ASSIGNED', start: 'IN_PROGRESS', completion: 'WAITING_ACCEPTANCE',
    acceptance: accepted.value ? 'CLOSED' : 'IN_PROGRESS', evaluation: 'CLOSED',
  }
  try {
    const result = await request<QueueItem>(path + '/' + action, payload[action])
    if (result?.id !== props.item.id || result.status !== expected[action]
        || (action === 'assignment' && result.assignedTechnicianUserId !== technician.value)
        || (action === 'evaluation' && result.rating !== rating.value)) {
      emit('updated', '无法确认本次操作结果，请核对刷新后的工单。', true)
      return
    }
    const message = action === 'evaluation' ? '评价已提交'
      : action === 'assignment' ? '已指派给维修人员 #' + result.assignedTechnicianUserId
        : action === 'acceptance' && !accepted.value ? '已退回返修' : statuses[result.status]
    emit('updated', '工单 #' + result.id + ' · ' + message)
  } catch (e) {
    if (!(e instanceof ApiError) || (e.code >= 500 && e.code < 600)) {
      emit('updated', '无法确认本次操作结果，请核对刷新后的工单。', true)
    } else if ([7611, 7621, 7631, 7641, 7651].includes(e.code)) {
      emit('updated', errorMessage(e) + '，请核对刷新后的工单。', true)
    } else if (e.code === 7642) {
      emit('updated', '本次派单未生效，请重新选择具备维修权限的人员。', true)
    } else {
      problem.value = errorMessage(e)
    }
  } finally { saving.value = false }
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="ticket-title" @close="emit('close')" @cancel="saving && $event.preventDefault()">
    <form @submit.prevent="submit">
      <div class="row-title">
        <h2 id="ticket-title">工单 #{{ ticket.id }}</h2>
        <span class="badge">{{ statuses[ticket.status] }}</span>
        <button type="button" class="icon" aria-label="关闭" :disabled="saving" @click="dialog?.close()"><X :size="20" /></button>
      </div>
      <div class="review-detail">
        <strong>{{ ticket.title }}</strong>
        <p>{{ location }}<template v-if="seat"> · {{ seat }}</template></p>
        <p class="purpose-text">{{ ticket.description }}</p>
        <small v-if="ticket.assignedTechnicianUserId">维修人员 #{{ ticket.assignedTechnicianUserId }} · </small>
        <small>{{ ticket.urgency === 'URGENT' ? '紧急' : '普通' }}{{ ticket.escalated ? ' · 已升级' : '' }}</small>
        <p v-if="detail?.escalationLevel"><small>累计超时升级 {{ detail.escalationLevel }} 次</small></p>
      </div>
      <p v-if="loading" role="status">正在读取工单记录…</p>
      <div v-else-if="loadError" role="alert" class="warning">
        {{ loadError }}<button type="button" @click="read">重试</button>
      </div>
      <template v-else>
        <ol v-if="events.length" aria-label="工单流转记录">
          <li v-for="event in events" :key="event.id">
            <strong>{{ event.action === 'ASSIGNED' && event.fromStatus === 'ASSIGNED'
              ? '改派维修人员' : actions[event.action] || event.action }}</strong>
            <small>{{ stamp(event.occurredAt) }}</small>
            <p v-if="event.comment" class="purpose-text">{{ event.comment }}</p>
          </li>
        </ol>
        <p v-if="detail?.rating" class="score">服务评价 · {{ detail.rating }} 分</p>
        <TechnicianPicker v-if="step === 'assignment'" v-model="technician"
          :previous="ticket.assignedTechnicianUserId" :disabled="saving" />
        <p v-else-if="step === 'start'">开始维修后将暂停该房间全部座位的预约，直至报修人验收通过。</p>
        <label v-else-if="step === 'completion'">维修说明（选填）
          <textarea v-model="comment" maxlength="2000" rows="3" :disabled="saving" placeholder="维修内容与处理结果" />
        </label>
        <template v-else-if="step === 'acceptance'">
          <fieldset :disabled="saving">
            <legend>验收结果</legend>
            <label><input v-model="accepted" name="acceptance" type="radio" :value="true" required />验收通过</label>
            <label><input v-model="accepted" name="acceptance" type="radio" :value="false" required />退回返修</label>
          </fieldset>
          <label>验收意见（选填）
            <textarea v-model="comment" maxlength="2000" rows="3" :disabled="saving" placeholder="请说明处理效果或仍需维修的地方" />
          </label>
        </template>
        <template v-else-if="step === 'evaluation'">
          <fieldset :disabled="saving">
            <legend>服务评分（仅可评价一次）</legend>
            <label v-for="n in 5" :key="n"><input v-model="rating" name="rating" type="radio" :value="n" required />{{ n }} 分</label>
          </fieldset>
          <label>评价内容（选填）<textarea v-model="comment" maxlength="2000" rows="3" :disabled="saving" /></label>
        </template>
        <p v-else-if="queue === 'mine' && ticket.status === 'WAITING_ACCEPTANCE'" class="warning">
          当前账号没有验收权限，请联系管理员。
        </p>
        <p v-if="problem" class="error" role="alert">{{ problem }}</p>
      </template>
      <div class="dialog-actions">
        <button type="button" class="secondary" :disabled="saving" @click="dialog?.close()">返回</button>
        <button v-if="step && !loading && !loadError" :disabled="!ready"
          :class="accepted === false ? 'danger' : 'primary'">
          <Check :size="16" />{{ saving ? '提交中…' : submitLabel }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
dialog { width:min(540px,94vw); overflow-wrap:anywhere }
.review-detail { max-height:26vh; overflow:auto }
ol { list-style:none; padding:0; margin:0 0 22px; font-size:14px }
li { border-left:2px solid #dbe6f6; padding:0 0 15px 18px; margin-left:5px; position:relative }
li:last-child { padding-bottom:0; border-left-color:transparent }
li:before { content:""; position:absolute; left:-5px; top:6px; width:8px; height:8px; border-radius:50%; background:#9eb6d6 }
li:last-child:before { background:var(--blue) }
li small { margin-left:12px }
li p { color:#526783; margin-top:4px }
.score { color:#116451; font-weight:600 }
fieldset label { margin-right:15px; cursor:pointer }
</style>
