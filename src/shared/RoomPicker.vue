<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ChevronDown } from '@lucide/vue'
import { errorMessage, request } from '../api'
import { rememberRoom, type RoomSelection } from './rooms'

const props = defineProps<{
  busy: boolean
  filterRooms?: (active: Place[]) => Promise<{ rooms: Place[]; warning: string }>
}>()
const emit = defineEmits<{ change: [location: RoomSelection] }>()
interface Place { id: number; name: string; status?: string; organizationId?: number | null }
const labels = ['校区', '教学楼', '楼层', '教室']
const choices = ref<Place[][]>([[], [], [], []])
const selection = ref<(number | undefined)[]>([undefined, undefined, undefined, undefined])
const fetching = ref(-1)
const loadError = ref('')
const selectedNames = computed(() => choices.value.map((list, i) => list.find(p => p.id === selection.value[i])?.name).filter(Boolean))
let loadId = 0
let retryLevel = 0

async function load(level: number) {
  const version = ++loadId
  if (level < labels.length) loadError.value = ''
  for (let i = level; i < labels.length; i++) {
    selection.value[i] = undefined
    choices.value[i] = []
  }
  emit('change', { floorId: selection.value[2], roomId: selection.value[3], label: selectedNames.value.join(' · ') })
  if (level >= labels.length) return
  fetching.value = level
  const [campus, building, floor] = selection.value
  const paths = ['/campuses', '/campuses/' + campus + '/buildings', '/buildings/' + building + '/floors', '/floors/' + floor + '/rooms']
  try {
    const data = await request<Place[]>('/resources' + paths[level])
    if (version !== loadId) return
    let active = (data ?? []).filter(item => level === 2 || item.status === 'ACTIVE')
    if (level === 3) {
      if (props.filterRooms) {
        const { rooms, warning } = await props.filterRooms(active)
        if (version !== loadId) return
        active = rooms
        if (warning) {
          loadError.value = warning
          retryLevel = level
        }
      }
      const buildingName = choices.value[1].find(item => item.id === building)?.name
      for (const room of active) rememberRoom(room.id, [buildingName, room.name].filter(Boolean).join(' · '))
    }
    choices.value[level] = active
    if (!active.length) {
      retryLevel = level
      loadError.value ||= level === 3 && props.filterRooms ? '当前楼层没有可申请的教室，请更换楼层或重试。'
        : '当前没有可用的' + labels[level] + '，请更换位置或重新加载。'
    } else if (active.length === 1 && level !== 3) {
      selection.value[level] = active[0].id
      await load(level + 1)
    }
  } catch (error) {
    if (version === loadId) {
      loadError.value = errorMessage(error)
      retryLevel = level
    }
  } finally {
    if (version === loadId) fetching.value = -1
  }
}

defineExpose({ reloadRooms: () => load(3) })
onMounted(() => load(0))
onUnmounted(() => { loadId++ })
</script>

<template>
  <div class="fields">
    <label v-for="(label, i) in labels" :key="label">{{ label }}
      <span class="select">
        <select v-model="selection[i]" :disabled="!choices[i].length || busy" required @change="load(i + 1)">
          <option disabled :value="undefined">{{ fetching === i ? '加载中…' : '请选择' + label }}</option>
          <option v-for="item in choices[i]" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select><ChevronDown />
      </span>
    </label>
  </div>
  <div v-if="loadError" class="warning" role="alert">{{ loadError }}<button type="button" :disabled="busy" @click="load(retryLevel)">重试</button></div>
</template>
