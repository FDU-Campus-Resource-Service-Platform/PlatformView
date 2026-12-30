export const tickets = '/maintenance/tickets'

export interface TicketAccess {
  report: boolean
  dispatch: boolean
  operate: boolean
  accept: boolean
}

export const statuses = {
  REPORTED: '待派单', ASSIGNED: '待维修', IN_PROGRESS: '维修中',
  WAITING_ACCEPTANCE: '待验收', CLOSED: '已关闭',
}

export type TicketStatus = keyof typeof statuses
export type Urgency = 'NORMAL' | 'URGENT'
export type Queue = 'mine' | 'dispatch' | 'reassign' | 'assigned'

export interface DispatchTicket {
  id: number
  assignedTechnicianUserId?: number
  roomId: number
  seatId?: number
  title: string
  description: string
  urgency: Urgency
  status: TicketStatus
  escalated: boolean
  deadlineAt: string
  createdAt: string
}

export interface Ticket extends DispatchTicket {
  reporterUserId: number
  escalationLevel: number
  updatedAt: string
  closedAt?: string
  rating?: number
  evaluationComment?: string
}

export type QueueItem = DispatchTicket & Pick<Ticket, 'rating'>

export function operation(queue: Queue, item: QueueItem, canAccept: boolean) {
  if (queue === 'dispatch' && item.status === 'REPORTED') return 'assignment'
  if (queue === 'reassign' && item.status === 'ASSIGNED') return 'assignment'
  if (queue === 'assigned' && item.status === 'ASSIGNED') return 'start'
  if (queue === 'assigned' && item.status === 'IN_PROGRESS') return 'completion'
  if (queue === 'mine' && item.status === 'WAITING_ACCEPTANCE' && canAccept) return 'acceptance'
  if (queue === 'mine' && item.status === 'CLOSED' && !item.rating) return 'evaluation'
}

export const labels = {
  assignment: '派单', start: '开始维修', completion: '提交完工', acceptance: '验收', evaluation: '评价',
}

export const actions: Record<string, string> = {
  REPORTED: '提交报修', ASSIGNED: '指派维修人员', STARTED: '开始维修', ESCALATED: '超时升级',
  COMPLETED: '提交完工', REJECTED: '退回返修', ACCEPTED: '验收通过', EVALUATED: '评价服务',
}

// 审计使用动作码，工单时间线使用事件名。两者分别由审计接口与工单接口返回。
export const auditActions: Record<string, string> = {
  REPORT: '提交报修', ASSIGN: '指派维修人员', START: '开始维修', ESCALATE: '超时升级',
  COMPLETE: '提交完工', REJECT: '退回返修', ACCEPT: '验收通过', EVALUATE: '评价服务',
}

export interface TicketEvent {
  id: number
  action: string
  fromStatus?: TicketStatus
  actorUserId?: number
  comment?: string
  occurredAt: string
}

export function stamp(value: string) {
  return value.slice(0, 16).replace('T', ' ')
}
