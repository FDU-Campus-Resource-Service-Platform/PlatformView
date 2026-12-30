<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { Bell, ScrollText, Search } from '@lucide/vue'
import { errorMessage, request, user } from '../api'
import { actions, stamp, statuses } from './model'
import { auditActions, statuses as ticketStatuses } from '../maintenance/model'
import ListPanel from '../shared/ListPanel.vue'
import { usePage } from '../shared/usePage'

interface Notice {
  id: number; title: string; content: string; status: string; createdAt: string
}
interface Audit {
  id: number; actionCode: string; targetId: string; actorUserId?: number
  detail?: { status?: string; roomId?: number; escalationLevel?: number }; occurredAt: string; outcome: string
}
const audit = useRoute().name === 'audit'
const sources = {
  M2: { label: '教室预约', idLabel: '申请编号', targetType: 'CLASSROOM_APPLICATION', actions, statuses },
  M3: { label: '物业报修', idLabel: '工单编号', targetType: 'maintenance-ticket', actions: auditActions, statuses: ticketStatuses },
}
const moduleCode = ref<keyof typeof sources>('M2')
const source = computed(() => sources[moduleCode.value])
const statusNames = computed<Record<string, string>>(() => source.value.statuses)
const query = ref('')
const target = ref('')
const inbox = '/support/users/' + user.value!.id + '/notifications'
const { rows, busy, error, page, size, load } = usePage<Notice | Audit>(() => {
  if (!audit) return inbox
  const filter = new URLSearchParams({ moduleCode: moduleCode.value, targetType: source.value.targetType })
  if (target.value) filter.set('targetId', target.value)
  return '/support/audit-events?' + filter
})
const marking = ref<number>()
async function markRead(id: number) {
  if (marking.value) return
  marking.value = id
  try {
    const updated = await request<Notice>(inbox + '/' + id + '/read', {})
    if (updated?.status !== 'READ') throw new Error()
    await load(page.value, true)
  } catch (e) { error.value = errorMessage(e) }
  finally { marking.value = undefined }
}

function selectSource(code: keyof typeof sources) {
  if (moduleCode.value === code) return
  moduleCode.value = code
  query.value = ''
  search()
}

function search() {
  // 切换来源或检索失败时，不把上一次的记录按新条件展示。
  rows.value = []
  page.value = 1
  target.value = query.value.trim()
  load(1)
}
</script>
<template>
  <div class="page-head"><h1>{{ audit ? '操作审计' : '站内通知' }}</h1></div>
  <div v-if="audit" class="queues" role="group" aria-label="审计业务">
    <button v-for="(item, code) in sources" :key="code" :aria-pressed="moduleCode === code"
      @click="selectSource(code)">{{ item.label }}</button>
  </div>
  <ListPanel :busy="busy" :error="error" :count="rows.length" :page="page" :size="size"
    :empty="audit ? '暂无匹配的审计记录' : '暂无站内通知'" @load="load">
    <template #tools>
      <form v-if="audit" class="search" @submit.prevent="search">
        <input v-model="query" type="search" :aria-label="source.idLabel" :placeholder="'按' + source.idLabel + '查询'"
          :inputmode="moduleCode === 'M3' ? 'numeric' : 'text'" maxlength="64" />
        <button class="secondary" :disabled="busy"><Search :size="16" />查询</button>
      </form>
      <span v-else>个人收件箱</span>
    </template>
    <div v-for="row in rows" :key="row.id" class="record">
      <template v-if="'actionCode' in row">
        <div class="record-icon"><ScrollText :size="21" /></div>
        <div class="record-body">
          <strong>{{ source.actions[row.actionCode] || row.actionCode }}</strong>
          <p>{{ row.actorUserId ? '操作人 #' + row.actorUserId : '系统自动处理' }} · {{ stamp(row.occurredAt) }}</p>
          <small>
            {{ source.idLabel }} {{ row.targetId }}
            <template v-if="moduleCode === 'M3' && row.detail?.roomId"> · 房间 #{{ row.detail.roomId }}</template>
            <template v-if="moduleCode === 'M3' && row.detail?.escalationLevel"> · 已升级 {{ row.detail.escalationLevel }} 次</template>
          </small>
        </div>
        <span class="badge" :class="row.detail?.status">{{ row.detail?.status ? statusNames[row.detail.status] || row.detail.status : row.outcome }}</span>
      </template>
      <template v-else>
        <div class="record-icon" :class="{ read: row.status === 'READ' }"><Bell :size="21" /></div>
        <div class="record-body">
          <strong>{{ row.title }}</strong><p>{{ row.content }}</p><small>{{ stamp(row.createdAt) }}</small>
        </div>
        <button v-if="row.status === 'UNREAD'" class="text-btn" :disabled="!!marking" @click="markRead(row.id)">标为已读</button>
        <small v-else>已读</small>
      </template>
    </div>
  </ListPanel>
</template>
