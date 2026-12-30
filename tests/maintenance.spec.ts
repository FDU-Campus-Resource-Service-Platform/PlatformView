import { expect, test, type Page } from '@playwright/test'
import type { Ticket, TicketAccess } from '../src/maintenance/model'

const root = '/api/maintenance/tickets'
const sample: Ticket = {
  id: 18, reporterUserId: 10, roomId: 42, seatId: 6, title: '窗边漏水', description: '雨天窗框渗水',
  urgency: 'URGENT', status: 'REPORTED', escalated: false, escalationLevel: 0,
  createdAt: '2026-12-01T08:15:00', updatedAt: '2026-12-01T08:15:00', deadlineAt: '2026-12-01T12:15:00',
}
const resources: Record<string, unknown> = {
  '/api/resources/campuses': [{ id: 1, name: '邯郸校区', status: 'ACTIVE' }],
  '/api/resources/campuses/1/buildings': [{ id: 2, name: '第三教学楼', status: 'ACTIVE' }],
  '/api/resources/buildings/2/floors': [{ id: 3, name: '二楼' }],
  '/api/resources/floors/3/rooms': [{ id: 42, name: '3201 教室', status: 'ACTIVE', organizationId: 99 }],
  '/api/resources/rooms/42': { id: 42, name: '3201 教室', code: '3201' },
  '/api/resources/rooms/42/seats': [{ id: 6, name: '靠窗 6 号', code: '06' }],
}

async function setup(page: Page, access: Partial<TicketAccess>, initial?: Partial<Ticket>) {
  const user = { id: access.dispatch ? 30 : access.operate ? 20 : 10, displayName: '测试账号', username: 'test' }
  const writes: { path: string; body: Record<string, unknown> }[] = []
  const ticket = { ...sample, ...initial }
  let created = !!initial
  await page.route('**/api/**', async route => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const ok = (data: unknown) => route.fulfill({ json: { code: 200, data } })
    const denied = () => route.fulfill({ status: 403, json: { code: 1231 } })
    if (path === '/api/identity/login') return ok({ user, accessToken: 'test-session' })
    expect(req.headers().authorization).toBe('Bearer test-session')
    if (path === '/api/identity/me') return ok(user)
    if (path === root + '/access') return ok({ report: false, dispatch: false, operate: false, accept: false, ...access })
    if (path.startsWith('/api/classroom/') || path.startsWith('/api/support/audit-events')) return denied()
    if (path.endsWith('/notifications')) return ok([])
    if (path in resources) return ok(resources[path])
    if (path === '/api/identity/maintenance-technicians') {
      expect(access.dispatch).toBe(true)
      expect(url.searchParams.get('afterId')).toBe('0')
      return ok([{ id: 20, displayName: '张师傅' }, { id: 21, displayName: '吴师傅' }])
    }
    if (req.method() === 'POST') {
      const body = req.postDataJSON()
      writes.push({ path, body })
      switch (path) {
        case root: created = true; Object.assign(ticket, body); break
        case root + '/18/assignment': {
          if (body.previousTechnicianUserId !== ticket.assignedTechnicianUserId) {
            return route.fulfill({ json: { code: 7621, msg: '当前工单状态不允许此操作' } })
          }
          ticket.status = 'ASSIGNED'
          ticket.assignedTechnicianUserId = body.technicianUserId
          break
        }
        case root + '/18/start': ticket.status = 'IN_PROGRESS'; break
        case root + '/18/completion': ticket.status = 'WAITING_ACCEPTANCE'; break
        case root + '/18/acceptance': ticket.status = body.accepted ? 'CLOSED' : 'IN_PROGRESS'; break
        case root + '/18/evaluation': ticket.rating = body.rating; break
        default: throw new Error('未知写入 ' + path)
      }
      return ok(ticket)
    }
    if (path === root + '/mine') return access.report ? ok(created ? [ticket] : []) : denied()
    if (path === root + '/assigned') return access.operate ? ok([ticket]) : denied()
    if (path === root + '/dispatch') {
      expect(access.dispatch).toBe(true)
      const state = url.searchParams.get('assigned') === 'true' ? 'ASSIGNED' : 'REPORTED'
      return ok(ticket.status === state ? [ticket] : [])
    }
    if (path === root + '/18' || path === root + '/18/events') {
      expect(access.dispatch).toBeFalsy()
      return path.endsWith('/events') ? ok([{
        id: 1, action: 'REPORTED', occurredAt: ticket.createdAt, comment: '已记录故障',
      }]) : ok(ticket)
    }
    throw new Error('未知查询 ' + path)
  })
  await page.goto('/')
  await page.getByLabel('账号', { exact: true }).fill('test')
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('heading', { name: '物业报修' })).toBeVisible()
  return { writes, ticket, dialog: page.getByRole('dialog'), row: page.getByRole('article') }
}

test('报修人选择教室和座位，提交紧急故障并查看进度', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { writes, dialog, row } = await setup(page, { report: true, accept: true })
  await expect(page.getByRole('button', { name: '待派单' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '维修任务' })).toHaveCount(0)
  await page.getByRole('button', { name: '发起报修' }).click()
  const submit = page.getByRole('button', { name: '提交报修' })
  await expect(submit).toBeDisabled()
  await page.getByRole('combobox', { name: /教室/ }).selectOption('42')
  await page.getByRole('combobox', { name: /座位/ }).selectOption('6')
  await page.getByLabel('故障标题').fill(' 窗边漏水 ')
  await page.getByLabel('故障描述').fill('   ')
  await expect(submit).toBeDisabled()
  await page.getByLabel('故障描述').fill('雨天窗框渗水')
  await page.getByLabel('紧急', { exact: true }).check()
  await submit.click()
  await expect(row).toContainText('待派单')
  await expect(row).toContainText('第三教学楼 · 3201 教室')
  expect(writes).toEqual([{ path: root, body: {
    roomId: 42, seatId: 6, title: '窗边漏水', description: '雨天窗框渗水', urgency: 'URGENT',
  } }])
  await row.getByText('查看详情').click()
  await expect(dialog).toContainText('靠窗 6 号')
  await expect(dialog.getByRole('list')).toContainText('已记录故障')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('调度员从待派列表选人，改派须携带原维修人且不能重复指派', async ({ page }) => {
  const { writes, dialog, row } = await setup(page, { dispatch: true }, {})
  await expect(page.getByRole('button', { name: '发起报修' })).toHaveCount(0)
  await row.getByRole('button', { name: '派单' }).click()
  await expect(dialog.getByRole('button', { name: '确认派单' })).toBeDisabled()
  await dialog.getByRole('combobox').selectOption('20')
  await dialog.getByRole('button', { name: '确认派单' }).click()
  await expect(page.getByText('暂无待派工单')).toBeVisible()
  await page.getByRole('button', { name: '可改派' }).click()
  await row.getByRole('button', { name: '改派' }).click()
  await expect(dialog.getByRole('option', { name: /张师傅/ })).toBeDisabled()
  await dialog.getByRole('combobox').selectOption('21')
  await dialog.getByRole('button', { name: '确认改派' }).click()
  await expect(page.getByText(/已指派给维修人员 #21/)).toBeVisible()
  expect(writes).toEqual([
    { path: root + '/18/assignment', body: { technicianUserId: 20 } },
    { path: root + '/18/assignment', body: { technicianUserId: 21, previousTechnicianUserId: 20 } },
  ])
})

test('另一名调度员已派单时，旧页面显示冲突并刷新', async ({ page }) => {
  const { ticket, dialog, row } = await setup(page, { dispatch: true }, {})
  await row.getByRole('button', { name: '派单' }).click()
  await dialog.getByRole('combobox').selectOption('20')
  ticket.status = 'ASSIGNED'
  ticket.assignedTechnicianUserId = 21
  await dialog.getByRole('button', { name: '确认派单' }).click()
  await expect(page.getByRole('alert')).toContainText('请核对刷新后的工单')
  await expect(page.getByText('暂无待派工单')).toBeVisible()
  await expect(page.getByText(/已指派给维修人员/)).toHaveCount(0)
})

test('收到与操作不符的成功响应时，提示核对工单且不自动重发', async ({ page }) => {
  const { dialog, row } = await setup(page, { operate: true }, { status: 'ASSIGNED', assignedTechnicianUserId: 20 })
  let attempts = 0
  await page.route('**/api/maintenance/tickets/18/start', route => {
    attempts++
    return route.fulfill({ json: { code: 200, data: { ...sample, status: 'ASSIGNED' } } })
  })
  await row.getByText('开始维修').click()
  await dialog.getByRole('button', { name: '确认开始维修' }).click()
  await expect(page.getByRole('alert')).toContainText('无法确认本次操作结果')
  await expect(row.getByText('开始维修')).toBeVisible()
  expect(attempts).toBe(1)
})

test('维修人开始处理并提交完工，待验收时只能查看详情', async ({ page }) => {
  const { writes, dialog, row } = await setup(page, { operate: true },
    { status: 'ASSIGNED', assignedTechnicianUserId: 20, escalated: true })
  await expect(row).toContainText('已升级')
  await row.getByText('开始维修').click()
  await expect(dialog).toContainText('暂停该房间全部座位的预约')
  await dialog.getByRole('button', { name: '确认开始维修' }).click()
  await row.getByText('提交完工').click()
  await dialog.getByLabel(/维修说明/).fill(' 已处理渗水点 ')
  await dialog.getByRole('button', { name: '提交完工' }).click()
  await expect(row).toContainText('待验收')
  await expect(row.getByRole('button')).toHaveText('查看详情')
  expect(writes).toEqual([
    { path: root + '/18/start', body: {} },
    { path: root + '/18/completion', body: { repairNote: '已处理渗水点' } },
  ])
})

test('报修人先退回返修，再验收通过并仅评价一次', async ({ page }) => {
  const { writes, ticket, dialog, row } = await setup(page, { report: true, accept: true },
    { status: 'WAITING_ACCEPTANCE', assignedTechnicianUserId: 20 })
  await row.getByRole('button', { name: '验收' }).click()
  await expect(dialog.getByRole('button', { name: '确认验收' })).toBeDisabled()
  await dialog.getByLabel('退回返修').check()
  await dialog.getByLabel(/验收意见/).fill('仍有漏水')
  await dialog.getByRole('button', { name: '确认退回' }).click()
  await expect(row).toContainText('维修中')
  ticket.status = 'WAITING_ACCEPTANCE'
  await page.getByRole('button', { name: '刷新' }).click()
  await row.getByRole('button', { name: '验收' }).click()
  await dialog.getByLabel('验收通过').check()
  await dialog.getByRole('button', { name: '确认验收' }).click()
  await row.getByRole('button', { name: '评价' }).click()
  await expect(dialog.getByRole('button', { name: '提交评价' })).toBeDisabled()
  await dialog.getByLabel('4 分').check()
  await dialog.getByRole('button', { name: '提交评价' }).click()
  await row.getByText('查看详情').click()
  await expect(dialog).toContainText('服务评价 · 4 分')
  await expect(dialog.getByRole('button', { name: '提交评价' })).toHaveCount(0)
  expect(writes).toEqual([
    { path: root + '/18/acceptance', body: { accepted: false, comment: '仍有漏水' } },
    { path: root + '/18/acceptance', body: { accepted: true } },
    { path: root + '/18/evaluation', body: { rating: 4 } },
  ])
})
