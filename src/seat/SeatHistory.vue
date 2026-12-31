<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { Armchair } from '@lucide/vue'
import { request, errorMessage } from '../api'
import { shanghaiNow, stamp } from '../classroom/model'
import ListPanel from '../shared/ListPanel.vue'
import { usePage } from '../shared/usePage'
import { address, statuses, type Reservation } from './model'

const props = defineProps<{ violations: boolean }>()
const emit = defineEmits<{ reuse: [row: Reservation]; changed: [] }>()
const { rows, load, busy, error, page, size } = usePage<Reservation>(
  () => '/seat/reservations/mine?violationsOnly=' + props.violations)
const now = ref(shanghaiNow())
const working = ref(false)
const feedback = ref('')
const pending = ref<Reservation>()
const dialog = ref<HTMLDialogElement>()
let timer: number

function askCancel(row: Reservation) {
  pending.value = row
  dialog.value?.showModal()
}

async function update(row: Reservation, action: 'check-in' | 'cancel') {
  if (working.value) return
  working.value = true
  feedback.value = ''
  emit('changed')
  dialog.value?.close()
  try {
    const result = await request<Reservation>('/seat/reservations/' + row.id + '/' + action, {})
    if (result?.id !== row.id || result.status !== (action === 'check-in' ? 'CHECKED_IN' : 'CANCELLED')) {
      error.value = '操作结果尚未确认，请刷新记录。'
      return
    }
    feedback.value = action === 'check-in' ? '签到成功' : '已取消预约，座位已释放。'
    await load(page.value, true)
  } catch (e) { error.value = errorMessage(e) }
  finally { working.value = false }
}

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = shanghaiNow()
    if (!busy.value && !working.value && rows.value.some(row =>
      row.status === 'BOOKED' && row.deadline && row.deadline <= now.value)) load(page.value, true)
  }, 10000)
})
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <p v-if="feedback" class="success" role="status">{{ feedback }}</p>
  <ListPanel :busy="busy" :error="error" :count="rows.length" :page="page" :size="size"
    :empty="violations ? '暂无违约记录' : '暂无座位预约'" @load="load">
    <template #tools>{{ violations ? '未按时签到的预约' : '全部座位预约' }}</template>
    <article class="record" v-for="row in rows" :key="row.id">
      <div class="record-icon"><Armchair /></div>
      <div class="record-body">
        <div class="row-title"><strong>{{ row.location?.seatCode || '座位 #' + row.seatId }}</strong>
          <span class="badge" :class="row.status">{{ row.status === 'CHECKED_IN' && row.endsAt <= now ? '已完成' : statuses[row.status] }}</span>
        </div>
        <p v-if="row.location">{{ address(row.location) }}</p>
        <p class="when">{{ stamp(row.startsAt) }} – {{ stamp(row.endsAt) }}</p>
        <p v-if="row.status === 'BOOKED' && row.checkInFrom && row.deadline">
          签到时间 {{ stamp(row.checkInFrom) }} 至 {{ stamp(row.deadline) }} 前
        </p>
        <p v-if="row.checkedInAt">签到于 {{ stamp(row.checkedInAt) }}</p>
        <p v-if="row.status === 'NO_SHOW' && row.deadline">未在 {{ stamp(row.deadline) }} 前签到，座位已释放。</p>
        <small>预约编号 {{ row.id }} · 座位 ID {{ row.seatId }}</small>
      </div>
      <button v-if="row.status === 'BOOKED' && row.checkInFrom && row.deadline && row.checkInFrom <= now && now < row.deadline"
        class="primary" :disabled="working" @click="update(row,'check-in')">立即签到</button>
      <button v-if="['BOOKED','LEGACY'].includes(row.status) && row.startsAt > now"
        class="text-btn" :disabled="working" @click="askCancel(row)">取消预约</button>
      <button v-if="row.location" class="secondary" :disabled="working" @click="$emit('reuse', row)">再约一次</button>
    </article>
  </ListPanel>
  <dialog ref="dialog" aria-label="取消预约">
    <h2>确定取消这次预约吗？</h2>
    <div v-if="pending" class="review-detail">{{ pending.location?.seatCode }} · {{ stamp(pending.startsAt) }}</div>
    <div class="dialog-actions">
      <button class="secondary" @click="dialog?.close()">保留预约</button>
      <button class="danger" :disabled="working" @click="pending && update(pending,'cancel')">确认取消</button>
    </div>
  </dialog>
</template>

<style scoped>
.NO_SHOW { background:#feecea; color:#af3831 }
.CHECKED_IN { background:#dbf4e9; color:#136b4c }
.BOOKED { background:var(--tint); color:var(--blue) }
</style>
