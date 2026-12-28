<script setup lang="ts">
import { computed, ref } from 'vue'
import { CircleCheck, Clock3, Plus, Wrench } from '@lucide/vue'
import ListPanel from '../shared/ListPanel.vue'
import { usePage } from '../shared/usePage'
import { roomLabel } from '../shared/rooms'
import { labels, operation, stamp, statuses, tickets, type QueueItem, type Queue, type Ticket, type TicketAccess } from './model'
import ReportForm from './ReportForm.vue'
import TicketDialog from './TicketDialog.vue'

const props = defineProps<{ access: TicketAccess }>()
const queues = {
  mine: { label: '我的报修', path: '/mine', empty: '尚未提交报修', order: '最新报修在前' },
  dispatch: { label: '待派单', path: '/dispatch', empty: '暂无待派工单', order: '优先显示即将到期的工单' },
  reassign: { label: '可改派', path: '/dispatch?assigned=true', empty: '暂无可改派工单', order: '仅显示尚未开始维修的工单' },
  assigned: { label: '维修任务', path: '/assigned', empty: '暂无未关闭的维修任务', order: '只显示分派给我的任务' },
}
const available = computed(() => {
  const options: Queue[] = []
  if (props.access.report) options.push('mine')
  if (props.access.dispatch) options.push('dispatch', 'reassign')
  if (props.access.operate) options.push('assigned')
  return options
})
const queue = ref<Queue>(available.value[0])
const current = computed(() => queues[queue.value])
const reporting = ref(false)
const selected = ref<QueueItem>()
const notice = ref<{ message: string; warning: boolean }>()
const { rows, busy, error, page, size, load } = usePage<QueueItem>(() => tickets + current.value.path)

function switchQueue(target: Queue) {
  if (target === queue.value) return
  queue.value = target
  notice.value = undefined
  rows.value = []
  page.value = 1
  load(1)
}

function reported(ticket: Ticket) {
  reporting.value = false
  queue.value = 'mine'
  notice.value = { message: '工单 #' + ticket.id + ' 已提交，等待派单。', warning: false }
  rows.value = []
  load(1)
}

function updated(message: string, warning = false) {
  selected.value = undefined
  notice.value = { message, warning }
  const moved = !warning && queue.value === 'dispatch' && rows.value.length === 1
  rows.value = []
  load(moved ? Math.max(1, page.value - 1) : page.value)
}

function action(row: QueueItem) {
  const step = operation(queue.value, row, props.access.accept)
  if (step === 'assignment' && queue.value === 'reassign') return '改派'
  return step ? labels[step] : '查看详情'
}
</script>

<template>
  <div class="page-head">
    <h1>{{ reporting ? '提交报修' : '物业报修' }}</h1>
    <button v-if="access.report && !reporting" class="primary" @click="reporting = true; notice = undefined">
      <Plus :size="18" />发起报修
    </button>
  </div>
  <ReportForm v-if="reporting" @submitted="reported" @cancel="reporting = false" />
  <template v-else>
    <div class="queues" role="group" aria-label="工单列表">
      <button v-for="key in available" :key="key" :aria-pressed="queue === key" @click="switchQueue(key)">
        {{ queues[key].label }}
      </button>
    </div>
    <div v-if="notice?.warning" class="warning" role="alert">{{ notice.message }}</div>
    <div v-else-if="notice" class="success" role="status"><CircleCheck :size="18" />{{ notice.message }}</div>
    <ListPanel :busy="busy" :error="error" :count="rows.length" :page="page" :size="size"
      :empty="current.empty" @load="load">
      <template #tools>{{ current.order }}</template>
      <article v-for="row in rows" :key="row.id" class="record">
        <div class="record-icon"><Wrench :size="21" /></div>
        <div class="record-body">
          <div class="row-title">
            <strong>{{ row.title }}</strong>
            <span class="badge" :class="row.status">{{ statuses[row.status] }}</span>
            <span v-if="row.urgency === 'URGENT'" class="badge urgent">紧急</span>
            <span v-if="row.escalated" class="badge urgent">已升级</span>
          </div>
          <p>{{ roomLabel(row.roomId) }}<template v-if="row.seatId"> · 座位 #{{ row.seatId }}</template></p>
          <small>工单 #{{ row.id }} · {{ stamp(row.createdAt) }} 提交</small>
        </div>
        <small v-if="row.status !== 'CLOSED'" class="deadline"><Clock3 :size="15" />{{ stamp(row.deadlineAt) }} 截止</small>
        <button class="secondary" @click="selected = row; notice = undefined">{{ action(row) }}</button>
      </article>
    </ListPanel>
    <TicketDialog v-if="selected" :item="selected" :queue="queue" :can-accept="access.accept"
      @close="selected = undefined" @updated="updated" />
  </template>
</template>

<style scoped>
.queues { display:flex; gap:6px; margin-bottom:18px; flex-wrap:wrap }
.queues button { padding:8px 15px; border-radius:9px; color:#435b76; font-weight:550; font-size:14px }
.queues button:hover { background:#e4edf9 }
.queues button[aria-pressed=true] { background:#dceafa; color:#174d93 }
.row-title { flex-wrap:wrap; gap:8px }
.badge { flex:none }
.REPORTED,.WAITING_ACCEPTANCE { background:#fff2d4; color:#8a5307 }
.ASSIGNED,.IN_PROGRESS { background:#eaf2fe; color:#174d93 }
.CLOSED { background:#dbf4e9; color:#136b4c }
.urgent { background:#feecea; color:#af3831 }
.deadline { display:flex; align-items:center; gap:5px; font-variant-numeric:tabular-nums }
@media(max-width:540px) {
  .queues { gap:2px }
  .queues button { flex:1; padding:8px 3px; font-size:13px }
}
</style>
