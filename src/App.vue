<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Bell, CalendarDays, ClipboardCheck, FileText, Landmark, LogOut, ScrollText, Wrench } from '@lucide/vue'
import LoginPage from './LoginPage.vue'
import { ApiError, logout, request, restoreSession, user } from './api'
import { applications } from './classroom/model'
import { tickets, type TicketAccess } from './maintenance/model'

const route = useRoute()
const router = useRouter()
const restoring = ref(true)
const loading = ref(false)
const signingOut = ref(false)
const allowed = ref<string[]>([])
const maintenance = ref<TicketAccess>()
const failed = ref(false)
const nav = [
  { name: 'apply', title: '预约教室', icon: CalendarDays },
  { name: 'mine', title: '我的申请', icon: FileText },
  { name: 'first-review', title: '初审待办', icon: ClipboardCheck },
  { name: 'final-review', title: '终审待办', icon: ClipboardCheck },
  { name: 'audit', title: '操作审计', icon: ScrollText },
  { name: 'maintenance', title: '物业报修', icon: Wrench },
]
const links = computed(() => nav.filter(item => allowed.value.includes(item.name)))
let generation = 0

// 登录响应没有权限清单，使用各业务的只读入口确认访问权，写操作仍由服务端鉴权。
async function access() {
  const current = ++generation
  allowed.value = []
  maintenance.value = undefined
  failed.value = false
  if (!user.value) return
  loading.value = true
  // 各业务分别查询权限，报修权限尚未返回时，已授权的教室入口仍可使用。
  let maintenanceFailed = false
  const accessCheck = request<TicketAccess>(tickets + '/access').then(value => {
    if (current !== generation || !user.value) return
    if (value.report || value.dispatch || value.operate) {
      maintenance.value = value
      allowed.value.push('maintenance')
    }
  }).catch(error => {
    maintenanceFailed = !(error instanceof ApiError && [1231, 403, 1221].includes(error.code))
  })
  const resources = [
    { names: ['apply', 'mine'], path: applications + '/mine?' },
    { names: ['first-review'], path: applications + '/first-review?' },
    { names: ['final-review'], path: applications + '/final-review?' },
    { names: ['notifications'], path: '/support/users/' + user.value.id + '/notifications?' },
    { names: ['audit'], path: '/support/audit-events?moduleCode=M2&' },
  ]
  const checks = await Promise.allSettled(resources.map(item => request(item.path + 'page=1&size=1')))
  if (current !== generation || !user.value) return
  for (const [i, result] of checks.entries()) {
    if (result.status === 'fulfilled') allowed.value.push(...resources[i].names)
    else if (!(result.reason instanceof ApiError && [1231, 403, 1221].includes(result.reason.code))) failed.value = true
  }
  if (!links.value.length || route.name === 'maintenance') {
    await accessCheck
    if (current === generation && maintenanceFailed) failed.value = true
  }
  if (current !== generation || !user.value) return
  if (allowed.value.length && !allowed.value.includes(String(route.name))) {
    await router.replace({ name: links.value[0]?.name ?? allowed.value[0] })
  }
  loading.value = false
}

async function exit() {
  signingOut.value = true
  await logout()
  await router.replace({ name: 'apply' })
  signingOut.value = false
}

watch(user, access)
onMounted(async () => {
  await restoreSession()
  restoring.value = false
})
</script>

<template>
  <div v-if="restoring" class="empty" role="status">正在恢复登录…</div>
  <LoginPage v-else-if="!user" />
  <template v-else>
    <header class="top">
      <div class="wrap bar">
        <div class="brand"><span><Landmark :size="23" /></span>校园资源服务平台</div>
        <nav aria-label="主导航">
          <RouterLink v-for="item in links" :key="item.name" :to="{ name: item.name }">
            <component :is="item.icon" :size="17" />{{ item.title }}
          </RouterLink>
        </nav>
        <div class="account">
          <RouterLink v-if="allowed.includes('notifications')" class="icon" :to="{ name: 'notifications' }"
            title="站内通知" aria-label="站内通知"><Bell :size="20" /></RouterLink>
          <span class="avatar">{{ (user.displayName || user.username).slice(0,1) }}</span>
          <span class="username">{{ user.displayName || user.username }}</span>
          <button class="icon" aria-label="退出登录" title="退出登录" :disabled="signingOut" @click="exit"><LogOut :size="18" /></button>
        </div>
      </div>
    </header>
    <main class="wrap content">
      <div v-if="loading" class="empty" role="status">正在加载可用功能…</div>
      <template v-else>
        <div v-if="failed" class="warning" role="alert">部分服务暂时无法连接。<button @click="access">重新加载</button></div>
        <RouterView v-if="allowed.includes(String(route.name))" :key="String(route.name)"
          v-bind="route.name === 'maintenance' ? { access: maintenance } : {}" />
        <section v-else-if="!failed" class="panel empty">
          <h2>暂无此页面的访问权限</h2>
          <p>请联系管理员核对账号权限。</p>
          <button class="secondary" @click="access">重新检查权限</button>
        </section>
      </template>
    </main>
  </template>
</template>
