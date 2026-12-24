import { ref } from 'vue'

export interface User {
  id: number
  username: string
  displayName: string
}

interface Session {
  user: User
  accessToken: string
}

export const user = ref<User>()
export const loginMessage = ref('')
const key = 'platform.accessToken'
let token = sessionStorage.getItem(key) ?? ''

export class ApiError extends Error {
  constructor(message: string, readonly code: number) {
    super(message)
  }
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : '暂时无法连接服务，请稍后重试。'
}

function clearSession(message = '') {
  sessionStorage.removeItem(key)
  token = ''
  user.value = undefined
  loginMessage.value = message
}

export async function request<T>(path: string, body?: object): Promise<T> {
  const sentToken = token
  const headers = new Headers({ Accept: 'application/json' })
  if (sentToken) headers.set('Authorization', 'Bearer ' + sentToken)
  if (body) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api' + path, {
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    headers, signal: AbortSignal.timeout(15000), cache: 'no-store',
  })
  const result = await response.json().catch(() => null)
  if (sentToken !== token) throw new ApiError('登录状态已更改', 401)
  const code = result?.code ?? response.status
  if (sentToken && (response.status === 401 || code === 1211 || code === 2122)) {
    clearSession('登录已过期，请重新登录。')
  }
  if (!response.ok || result?.code !== 200) {
    const fallback = code === 403 || code === 1231 ? '当前账号没有此操作权限。' : '服务暂时不可用，请稍后重试。'
    throw new ApiError(result?.msg || fallback, code)
  }
  return result.data
}

export async function login(username: string, password: string) {
  const session = await request<Session>('/identity/login', { username, password })
  if (!session?.accessToken || !session.user?.id) throw new ApiError('登录响应异常，请重试。', 500)
  sessionStorage.setItem(key, session.accessToken)
  token = session.accessToken
  user.value = session.user
  loginMessage.value = ''
}

export async function restoreSession() {
  if (!token) return
  try {
    user.value = await request<User>('/identity/me')
  } catch (error) {
    if (token) clearSession(errorMessage(error))
  }
}

export async function logout() {
  try {
    await request('/identity/logout', {})
    clearSession()
  } catch {
    clearSession('本机已退出，服务器会话可能尚未失效。')
  }
}
