import { user } from '../api'
import type { Booking, Status } from './model'

export function matchesSubmission(booking: Booking, sent: Pick<Booking, 'roomId' | 'purpose' | 'startsAt' | 'endsAt'>) {
  return typeof booking?.id === 'string' && booking.id.trim() !== '' && booking.status === 'FIRST_REVIEW'
    && !!user.value && booking.applicantId === user.value.id && booking.roomId === sent.roomId
    && booking.purpose === sent.purpose && booking.startsAt === sent.startsAt && booking.endsAt === sent.endsAt
}

export function matchesAction(queue: string, decision: 'APPROVE' | 'REJECT', status: Status) {
  if (queue === 'mine') return status === 'CANCELLED' || status === 'CANCELLING'
  if (queue !== 'first-review' && queue !== 'final-review') return false
  if (decision === 'REJECT') return status === 'REJECTED'
  return status === (queue === 'first-review' ? 'FINAL_REVIEW' : 'AWAITING_SEAT_CONFIRMATION')
}
