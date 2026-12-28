<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ChevronDown } from '@lucide/vue'
import { errorMessage, request } from '../api'

interface Technician { id: number; displayName: string }
defineProps<{ previous?: number; disabled: boolean }>()
const selected = defineModel<number>()
const options = ref<Technician[]>([])
const loading = ref(false)
const problem = ref('')
const more = ref(false)

async function load() {
  if (loading.value) return
  problem.value = ''
  loading.value = true
  try {
    const afterId = options.value.at(-1)?.id ?? 0
    const result = await request<Technician[]>('/identity/maintenance-technicians?afterId=' + afterId)
    options.value.push(...result)
    more.value = result.length === 50
  } catch (e) {
    problem.value = errorMessage(e)
  } finally { loading.value = false }
}

onMounted(load)
</script>

<template>
  <label>维修人员
    <span class="select">
      <select v-model="selected" :disabled="disabled || !options.length" required>
        <option disabled :value="undefined">{{ loading ? '加载中…' : '请选择维修人员' }}</option>
        <option v-for="worker in options" :key="worker.id" :disabled="worker.id === previous" :value="worker.id">
          {{ worker.displayName }} · #{{ worker.id }}{{ worker.id === previous ? '（当前）' : '' }}
        </option>
      </select><ChevronDown />
    </span>
  </label>
  <div v-if="problem" class="warning" role="alert">{{ problem }}<button type="button" @click="load">重试</button></div>
  <button v-else-if="more" type="button" class="text-btn" :disabled="disabled || loading" @click="load">加载更多人员</button>
  <small v-else-if="!loading && !options.some(person => person.id !== previous)">暂无可指派的维修人员。</small>
</template>
