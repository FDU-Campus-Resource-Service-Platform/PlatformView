import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { errorMessage, request } from '../api'

export function usePage<T>(path: () => string) {
  const rows = shallowRef<T[]>([])
  const page = ref(1)
  const size = 10
  const busy = ref(false)
  const error = ref('')
  let serial = 0

  async function load(target = page.value, quiet = false) {
    const version = ++serial
    const url = path()
    if (!quiet) busy.value = true
    try {
      const params = new URLSearchParams({ page: String(target), size: String(size) })
      const result = await request<T[]>(url + (url.includes('?') ? '&' : '?') + params)
      if (version !== serial) return
      rows.value = result || []
      page.value = target
      error.value = ''
    } catch (e) {
      if (version === serial) error.value = errorMessage(e)
    } finally {
      if (version === serial) busy.value = false
    }
  }

  onMounted(() => load())
  onUnmounted(() => { serial++ })
  return { rows, page, size, busy, error, load }
}
