export interface RoomSelection {
  floorId?: number
  roomId?: number
  label: string
}

// 业务响应只含房间 ID，复用本次浏览已加载的公共目录，未知房间明确显示编号。
const roomNames = new Map<number, string>()

export function rememberRoom(id: number, name: string) {
  roomNames.set(id, name)
}

export function roomLabel(id: number) {
  return roomNames.get(id) || '教室 #' + id
}
