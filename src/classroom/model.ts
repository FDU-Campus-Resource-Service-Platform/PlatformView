import { ref } from 'vue'

export const applications = '/classroom/applications'
export const submittedId = ref('')

// 预约响应只含房间 ID，复用本次浏览已加载的公共目录，未知房间明确显示编号。
const roomNames = new Map<number, string>()

export function rememberRoom(id: number, name: string) {
  roomNames.set(id, name)
}

export function roomLabel(id: number) {
  return roomNames.get(id) || '教室 #' + id
}
export const statuses = {
  FIRST_REVIEW: '待初审', FINAL_REVIEW: '待终审', AWAITING_SEAT_CONFIRMATION: '待座位确认',
  CONFIRMED: '预约成功', REJECTED: '已驳回', EXPIRED: '已过期', SEAT_CONFLICT: '预约未成功',
  CANCELLING: '撤销中', CANCELLED: '已撤销',
}

export type Status = keyof typeof statuses
export interface Booking {
  id: string
  roomId: number
  applicantId: number
  startsAt: string
  endsAt: string
  purpose: string
  status: Status
}

export const actions: Record<string, string> = {
  SUBMITTED: '提交申请', FIRST_APPROVE: '初审通过', FIRST_REJECT: '初审驳回',
  FINAL_APPROVE: '终审通过', FINAL_REJECT: '终审驳回', APPROVAL_EXPIRED: '审批超时',
  CONFIRMED: '座位确认', EXPIRED: '占用过期', SEAT_CONFLICT: '教室不可用或时段冲突',
  CANCELLING: '申请撤销', CANCELLED: '撤销完成',
}

export function shanghaiNow() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(new Date()).replace(' ', 'T')
}

export function canCancel(booking: Booking) {
  return ['FIRST_REVIEW', 'FINAL_REVIEW', 'AWAITING_SEAT_CONFIRMATION', 'CONFIRMED'].includes(booking.status)
    && booking.startsAt > shanghaiNow()
}

export function stamp(value: string) {
  return value.slice(0, 16).replace('T', ' ')
}

export function interval(booking: Booking) {
  const end = booking.endsAt.slice(0, 10) === booking.startsAt.slice(0, 10)
    ? booking.endsAt.slice(11, 16) : stamp(booking.endsAt)
  return stamp(booking.startsAt) + ' – ' + end
}
