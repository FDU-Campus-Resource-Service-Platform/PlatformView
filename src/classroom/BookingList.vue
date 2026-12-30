<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { matchesAction } from './receipts'
import { Check, CircleCheck, DoorOpen, X } from '@lucide/vue'
import { ApiError, errorMessage, request } from '../api'
import { applications, canCancel, interval, statuses, submittedId, type Booking, type Status } from './model'
import { roomLabel } from '../shared/rooms'
import { usePage } from '../shared/usePage'
import ListPanel from '../shared/ListPanel.vue'

const route = useRoute()
const queue = String(route.name)
const mine = queue === 'mine'
const title = mine ? '我的申请' : queue === 'first-review' ? '初审待办' : '终审待办'
const { rows, busy, error, page, size, load } = usePage<Booking>(() => applications + '/' + queue)
const modal = ref<HTMLDialogElement>()
const selected = ref<Booking>()
const decision = ref<'APPROVE' | 'REJECT'>('APPROVE')
const comment = ref('')
const saving = ref(false)
const problem = ref('')
const submission = mine ? submittedId.value : ''
const success = ref(submission ? '申请已提交，等待初审。' : '')
submittedId.value = ''
const canSubmit = computed(() => !saving.value && (mine || comment.value.trim().length > 0))

async function open(booking: Booking) {
  selected.value = booking
  decision.value = 'APPROVE'
  comment.value = ''
  problem.value = ''
  success.value = ''
  await nextTick()
  modal.value?.showModal()
}

async function save() {
  if (!selected.value || !canSubmit.value) return
  saving.value = true
  problem.value = ''
  const id = selected.value.id
  const url = applications + '/' + encodeURIComponent(id) + '/' + (mine ? 'cancel' : queue)
  try {
    const result = await request<Status>(url, mine ? {} : { decision: decision.value, comment: comment.value.trim() })
    if (!matchesAction(queue, decision.value, result)) {
      problem.value = '回执与本次操作不符，请核对最新状态，避免重复操作。'
      modal.value?.close()
      await load()
      return
    }
    success.value = (mine ? '' : '审批已提交，') + statuses[result]
    modal.value?.close()
    await load()
  } catch (e) {
    problem.value = errorMessage(e)
    if (e instanceof ApiError && [8113, 8115].includes(e.code)) {
      modal.value?.close()
      await load()
    }
  } finally { saving.value = false }
}

const poll = window.setInterval(() => {
  if (!document.hidden && !busy.value && !saving.value && !modal.value?.open && mine &&
      rows.value.some(row => ['CANCELLING', 'AWAITING_SEAT_CONFIRMATION'].includes(row.status))) {
    load(page.value, true)
  }
}, 8000)
onUnmounted(() => clearInterval(poll))
</script>

<template>
  <div class="page-head">
    <h1>{{ title }}</h1>
    <RouterLink v-if="mine" class="primary" :to="{ name: 'apply' }">预约教室</RouterLink>
  </div>
  <div v-if="success" role="status" class="success">
    <CircleCheck :size="18" />
    <span>{{ success }}<small v-if="submission && !selected">申请编号 {{ submission }}</small></span>
  </div>
  <p v-if="problem && !modal?.open" role="alert" class="error">{{ problem }}</p>
  <ListPanel :busy="busy" :error="error" :count="rows.length" :page="page" :size="size"
    :empty="mine ? '还没有预约申请' : '暂无待审批的申请'" @load="load">
    <template #tools>{{ mine ? '按预约开始时间倒序排列' : '优先展示即将开始的申请' }}</template>
    <div v-for="row in rows" :key="row.id" class="record">
      <div class="record-icon"><DoorOpen :size="22" /></div>
      <div class="record-body">
        <div class="row-title"><strong>{{ roomLabel(row.roomId) }}</strong>
          <span class="badge" :class="row.status">{{ statuses[row.status] || row.status }}</span>
        </div>
        <p class="when">{{ interval(row) }}</p>
        <p class="purpose-text">{{ row.purpose }}</p>
        <p v-if="row.status === 'SEAT_CONFLICT'">教室不可用或时段冲突，请更换教室或时段后重新申请。</p>
        <small><template v-if="!mine">申请人 #{{ row.applicantId }} · </template>申请编号 {{ row.id }}</small>
      </div>
      <button v-if="!mine" class="secondary" @click="open(row)">处理审批</button>
      <button v-else-if="canCancel(row)" class="secondary" @click="open(row)">撤销申请</button>
    </div>
  </ListPanel>
  <dialog ref="modal" aria-labelledby="dialog-title" @cancel="saving && $event.preventDefault()">
    <form v-if="selected" @submit.prevent="save">
      <div class="row-title">
        <h2 id="dialog-title">{{ mine ? '确认撤销申请？' : title.slice(0, 2) + '申请' }}</h2>
        <button type="button" class="icon" aria-label="关闭" :disabled="saving" @click="modal?.close()"><X :size="20" /></button>
      </div>
      <div class="review-detail">
        <strong>{{ roomLabel(selected.roomId) }}</strong><p>{{ interval(selected) }}</p>
        <p class="purpose-text">{{ selected.purpose }}</p>
      </div>
      <p v-if="mine">撤销后无法恢复。已进入座位确认流程的申请将在座位释放后完成撤销。</p>
      <template v-else>
        <fieldset :disabled="saving">
          <legend>审批决定</legend>
          <label><input v-model="decision" type="radio" value="APPROVE" />通过</label>
          <label><input v-model="decision" type="radio" value="REJECT" />驳回</label>
        </fieldset>
        <label>审批意见<textarea v-model="comment" rows="4" maxlength="300" required placeholder="请填写审批意见" :disabled="saving" /></label>
      </template>
      <p v-if="problem" class="error" role="alert">{{ problem }}</p>
      <div class="dialog-actions">
        <button class="secondary" type="button" :disabled="saving" @click="modal?.close()">返回</button>
        <button :class="mine || decision === 'REJECT' ? 'danger' : 'primary'" :disabled="!canSubmit">
          <Check :size="16" />{{ saving ? '提交中…' : mine ? '确认撤销' : decision === 'APPROVE' ? '确认通过' : '确认驳回' }}
        </button>
      </div>
    </form>
  </dialog>
</template>
