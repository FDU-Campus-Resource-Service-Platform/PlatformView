<script setup lang="ts">
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { Bell, ScrollText, Search } from '@lucide/vue'
import { errorMessage, request, user } from '../api'
import { actions, stamp, statuses, type Status } from './model'
import ListPanel from '../shared/ListPanel.vue'
import { usePage } from '../shared/usePage'

interface Notice {
  id: number; title: string; content: string; status: string; createdAt: string
}
interface Audit {
  id: number; actionCode: string; targetId: string; actorUserId?: number
  detail?: { status?: Status }; occurredAt: string; outcome: string
}
const audit = useRoute().name === 'audit'
const query = ref('')
const target = ref('')
const inbox = '/support/users/' + user.value!.id + '/notifications'
const { rows, busy, error, page, size, load } = usePage<Notice | Audit>(() => {
  if (!audit) return inbox
  const filter = new URLSearchParams({ moduleCode: 'M2', targetType: 'CLASSROOM_APPLICATION' })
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

function search() {
  target.value = query.value.trim()
  load(1)
}
</script>
<template>
  <div class="page-head"><h1>{{ audit ? '操作审计' : '站内通知' }}</h1></div>
  <ListPanel :busy="busy" :error="error" :count="rows.length" :page="page" :size="size"
    :empty="audit ? '暂无匹配的审计记录' : '暂无站内通知'" @load="load">
    <template #tools>
      <form v-if="audit" class="search" @submit.prevent="search">
        <input v-model="query" type="search" aria-label="申请编号" placeholder="按申请编号查询" maxlength="64" />
        <button class="secondary" :disabled="busy"><Search :size="16" />查询</button>
      </form>
      <span v-else>个人收件箱</span>
    </template>
    <div v-for="row in rows" :key="row.id" class="record">
      <template v-if="'actionCode' in row">
        <div class="record-icon"><ScrollText :size="21" /></div>
        <div class="record-body">
          <strong>{{ actions[row.actionCode] || row.actionCode }}</strong>
          <p>{{ row.actorUserId ? '操作人 #' + row.actorUserId : '系统自动处理' }} · {{ stamp(row.occurredAt) }}</p>
          <small>申请编号 {{ row.targetId }}</small>
        </div>
        <span class="badge" :class="row.detail?.status">{{ row.detail?.status ? statuses[row.detail.status] : row.outcome }}</span>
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
