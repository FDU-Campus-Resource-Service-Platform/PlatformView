export interface Location {
  campusId: number
  campusName: string
  buildingName: string
  floorName: string
  roomName: string
  seatCode: string
}

export interface Slot {
  seatId: number
  startsAt: string
  endsAt: string
  location: Location
}

export interface Reservation extends Slot {
  id: string
  userId: number
  status: keyof typeof statuses
  checkInFrom?: string
  deadline?: string
  checkedInAt?: string
}

export const statuses = {
  BOOKED: '待签到', CHECKED_IN: '已签到', CANCELLED: '已取消', NO_SHOW: '签到违约',
  EXCUSED: '已免违约', LEGACY: '原有预约',
}

export function address(place: Location) {
  return [place.campusName, place.buildingName, place.floorName, place.roomName].join(' · ')
}

export function localTime(value: string) {
  return value.length === 16 ? value + ':00' : value
}
