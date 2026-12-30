import { request } from '../api'

export interface Place {
  id: number
  name: string
  status?: string
  organizationId?: number | null
}

// 只过滤整室申请的候选教室，不改变报修等业务使用的公共目录。
export async function eligibleRooms(active: Place[]) {
  if (!active.some(room => room.organizationId != null)) return { rooms: active, warning: '' }
  try {
    const groups = await request<{ id: number }[]>('/identity/me/organizations')
    const direct = new Set(groups.map(group => group.id))
    const rooms = active.filter(room => room.organizationId == null || direct.has(room.organizationId))
    return { rooms, warning: '' }
  } catch {
    // 无法确认成员身份时不展示受限教室，仍允许选择明确开放的教室。
    const rooms = active.filter(room => room.organizationId == null)
    return { rooms, warning: '未能加载院系信息，暂时只显示全校开放的教室。' }
  }
}
