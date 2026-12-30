import { test, expect, type Page } from '@playwright/test'

const root = '/api/classroom/applications'
const sample = {
  id: '240f57cb-8d68-46ca-8a95-579ce58a269e', roomId: 42, applicantId: 42, purpose: '课程小组研讨',
  startsAt: '2099-01-02T09:00:00', endsAt: '2099-01-02T11:00:00', status: 'FIRST_REVIEW',
}
type Booking = typeof sample

async function setup(page: Page, role: 'applicant' | 'reviewer' | 'all' = 'all') {
  const user = { id: 42, displayName: '陈同学', username: 'test' }
  const writes: { path: string; body: Record<string, unknown> }[] = []
  const mine: Booking[] = []
  let read = false
  let reviewed = false
  const rooms = {
    '/api/resources/campuses': [{ id: 1, name: '邯郸校区', status: 'ACTIVE' }],
    '/api/resources/campuses/1/buildings': [{ id: 2, name: '第三教学楼', status: 'ACTIVE' }],
    '/api/resources/buildings/2/floors': [{ id: 3, name: '二楼' }],
    '/api/resources/floors/3/rooms': [
      { id: 42, name: '3201 教室', status: 'ACTIVE' }, { id: 43, name: '停用教室', status: 'INACTIVE' },
    ],
  }
  await page.route('**/api/**', async route => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const respond = (data: unknown) => route.fulfill({ json: { code: 200, data } })
    const denied = () => route.fulfill({ status: 403, json: { code: 1231, msg: '操作权限不足' } })
    if (path === '/api/identity/login') return respond({ user, accessToken: 'test-session' })
    expect(req.headers().authorization).toBe('Bearer test-session')
    if (path === '/api/identity/me') return respond(user)
    if (path === '/api/identity/logout') return respond(null)
    if (path === '/api/maintenance/tickets/access') return route.fulfill({ status: 503 })
    if (path in rooms) return respond(rooms[path as keyof typeof rooms])
    if (req.method() === 'POST') {
      const body = req.postDataJSON()
      writes.push({ path, body })
      if (path === root) {
        mine.unshift({ ...sample, ...body })
        return respond(mine[0])
      }
      if (path.endsWith('/cancel')) {
        mine[0].status = 'CANCELLED'
        return respond('CANCELLED')
      }
      if (path.endsWith('/read')) { read = true; return respond({ status: 'READ' }) }
      if (path.endsWith('-review')) {
        reviewed = true
        return respond(body.decision === 'REJECT' ? 'REJECTED' : 'AWAITING_SEAT_CONFIRMATION')
      }
    }
    if (path === root + '/mine') return role === 'reviewer' ? denied() : respond(mine)
    if (path.endsWith('-review')) {
      if (role === 'applicant') return denied()
      return respond(reviewed ? [] : [{ ...sample, applicantId: 18, status: path.endsWith('/first-review') ? 'FIRST_REVIEW' : 'FINAL_REVIEW' }])
    }
    if (path.endsWith('/notifications')) return respond([{
      id: 7, title: '整教室预约进度', content: '已收到申请', createdAt: sample.startsAt, status: read ? 'READ' : 'UNREAD',
    }])
    if (path.endsWith('/audit-events')) {
      if (role !== 'all') return denied()
      expect(url.searchParams.get('moduleCode')).toBe('M2')
      return respond([{ id: 1, actionCode: 'CONFIRMED', targetId: sample.id, occurredAt: sample.startsAt, detail: { status: 'CONFIRMED' } }])
    }
    throw new Error('未声明的接口 ' + path)
  })
  await page.goto('/')
  await page.getByLabel('账号', { exact: true }).fill('test')
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
  if (role === 'applicant') await expect(page.getByRole('combobox').last()).toBeEnabled()
  return { writes, mine }
}

test('申请人可选教室、校验时间、提交并撤销，审批与审计入口受限', async ({ page }) => {
  const { writes } = await setup(page, 'applicant')
  await expect(page.getByText('初审待办')).toHaveCount(0)
  await expect(page.getByText('操作审计')).toHaveCount(0)
  await expect(page.getByText('停用教室')).toHaveCount(0)
  await page.getByRole('combobox').last().selectOption('42')
  await page.getByLabel('申请用途').fill('  社团活动  ')
  await page.getByLabel('结束时间').fill('08:00')
  await expect(page.getByRole('button', { name: '提交申请' })).toBeDisabled()
  await page.getByLabel('结束时间').fill('11:00')
  await page.getByRole('button', { name: '提交申请' }).click()
  await expect(page.getByText('社团活动')).toBeVisible()
  await expect(page.getByText('第三教学楼 · 3201 教室')).toBeVisible()
  expect(writes[0].body).toMatchObject({ floorId: 3, roomId: 42, purpose: '社团活动' })
  expect(writes[0].body.startsAt).toMatch(/T09:00:00$/)
  await page.getByRole('button', { name: '撤销申请' }).click()
  await page.getByRole('button', { name: '确认撤销' }).click()
  await expect(page.locator('.badge')).toHaveText('已撤销')
  expect(writes[1].path).toBe(root + '/' + sample.id + '/cancel')
  await expect(page.getByRole('button', { name: '撤销申请' })).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.badge')).toHaveText('已撤销')
  await page.getByRole('button', { name: '退出登录' }).click()
  await expect(page.getByRole('heading', { name: '账号登录' })).toBeVisible()
})

for (const first of [true, false]) {
  test(first ? '初审驳回必须填写意见' : '终审通过后显示待座位确认', async ({ page }) => {
    const { writes } = await setup(page, 'reviewer')
    await expect(page.getByText('我的申请')).toHaveCount(0)
    if (!first) await page.getByRole('link', { name: '终审待办' }).click()
    await page.getByText('处理审批').click()
    if (first) await page.getByLabel('驳回').check()
    const submit = page.getByRole('button', { name: first ? '确认驳回' : '确认通过' })
    await expect(submit).toBeDisabled()
    await page.getByLabel('审批意见').fill('核验完成')
    await submit.click()
    const receipt = page.getByRole('status').filter({ hasText: '审批已提交' })
    await expect(receipt).toContainText(first ? '已驳回' : '待座位确认')
    expect(writes[0]).toEqual({
      path: root + '/' + sample.id + (first ? '/first-review' : '/final-review'),
      body: { comment: '核验完成', decision: first ? 'REJECT' : 'APPROVE' },
    })
  })
}

test('提交回执所指的教室有误时不提示成功，也不自动重发', async ({ page }) => {
  await setup(page, 'applicant')
  let attempts = 0
  await page.route('**/api/classroom/applications', route => {
    attempts++
    const data = { ...sample, ...route.request().postDataJSON(), roomId: 99 }
    return route.fulfill({ json: { code: 200, data } })
  })
  await page.getByRole('combobox').last().selectOption('42')
  await page.getByLabel('申请用途').fill('课程研讨')
  await page.getByRole('button', { name: '提交申请' }).click()
  await expect(page.getByRole('alert')).toContainText('请先查看“我的申请”')
  await expect(page.getByLabel('申请用途')).toHaveValue('课程研讨')
  await expect(page.getByText('申请已提交', { exact: false })).toHaveCount(0)
  expect(attempts).toBe(1)
})

test('新申请排在下一页时仍能核对本次申请编号', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await setup(page, 'applicant')
  const earlierPage = Array.from({ length: 10 }, (_, i) => ({ ...sample, id: 'older-' + i }))
  await page.route('**/api/classroom/applications/mine?**', route =>
    route.fulfill({ json: { code: 200, data: earlierPage } }))
  await page.getByRole('combobox').last().selectOption('42')
  await page.getByLabel('申请用途').fill('临时讨论')
  await page.getByRole('button', { name: '提交申请' }).click()
  await expect(page.locator('.record')).toHaveCount(10)
  await expect(page.getByRole('status')).toContainText(sample.id)
  await expect(page.getByRole('status')).toContainText('等待初审')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

test('终审误回预约成功时不越过座位确认，重新读取待办', async ({ page }) => {
  await setup(page, 'reviewer')
  await page.getByRole('link', { name: '终审待办' }).click()
  let saves = 0
  await page.route('**/api/classroom/applications/*/final-review', route => {
    saves++
    return route.fulfill({ json: { code: 200, data: 'CONFIRMED' } })
  })
  await page.getByText('处理审批').click()
  await page.getByLabel('审批意见').fill('同意')
  await page.getByRole('button', { name: '确认通过' }).click()
  await expect(page.getByRole('alert')).toContainText('回执')
  await expect(page.getByText('审批已提交', { exact: false })).toHaveCount(0)
  await expect(page.getByText('处理审批')).toBeVisible()
  expect(saves).toBe(1)
})

test('撤销回执必须是撤销中或已撤销', async ({ page }) => {
  const { mine } = await setup(page, 'applicant')
  mine.push({ ...sample, status: 'CONFIRMED' })
  await page.route('**/api/classroom/applications/*/cancel', route =>
    route.fulfill({ json: { code: 200, data: 'FINAL_REVIEW' } }))
  await page.getByRole('link', { name: '我的申请' }).click()
  await page.getByRole('button', { name: '撤销申请' }).click()
  await page.getByRole('button', { name: '确认撤销' }).click()
  await expect(page.getByRole('alert')).toContainText('回执')
  await expect(page.locator('.badge')).toHaveText('预约成功')
  await expect(page.locator('.success')).toHaveCount(0)
})

test('移动端可读通知、筛选审计，页面不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await expect(page.getByText('预约时段', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(await page.getByRole('navigation').evaluate(nav => nav.scrollWidth <= nav.clientWidth)).toBe(true)
  await page.getByRole('link', { name: '站内通知' }).click()
  await page.getByText('标为已读').click()
  await expect(page.getByText('已读', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '操作审计' }).click()
  await page.getByLabel('申请编号').fill(sample.id)
  const request = page.waitForRequest(r => r.url().includes('targetId=' + sample.id))
  await page.getByRole('button', { name: '查询' }).click()
  await request
  await expect(page.getByText('系统自动处理', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('申请成功与待确认分开展示，撤销中禁用重复操作', async ({ page }) => {
  const { mine } = await setup(page, 'applicant')
  mine.push({ ...sample, status: 'AWAITING_SEAT_CONFIRMATION' }, { ...sample, id: 'second', status: 'CANCELLING' })
  await page.getByRole('link', { name: '我的申请' }).click()
  await expect(page.getByText('待座位确认')).toBeVisible()
  await expect(page.getByText('撤销中')).toBeVisible()
  await expect(page.getByText('撤销申请')).toHaveCount(1)
  mine[0].status = 'CONFIRMED'
  await page.getByRole('button', { name: '刷新' }).click()
  await expect(page.getByText('预约成功')).toBeVisible()
})

const roomOptions = [
  { id: 42, name: '开放教室', status: 'ACTIVE', organizationId: null },
  { id: 43, name: '本系教室', status: 'ACTIVE', organizationId: 7 },
  { id: 44, name: '其他院系', status: 'ACTIVE', organizationId: 8 },
  { id: 45, name: '本系停用', status: 'INACTIVE', organizationId: 7 },
]

test('同一账号切换预约与报修时，只有预约按院系过滤，两边都排除停用房间', async ({ page }) => {
  await setup(page, 'applicant')
  await page.route('**/api/maintenance/tickets/access', route =>
    route.fulfill({ json: { code: 200, data: { report: true, dispatch: false, operate: false, accept: true } } }))
  await page.route('**/api/maintenance/tickets/mine?**', route =>
    route.fulfill({ json: { code: 200, data: [] } }))
  await page.route('**/api/resources/floors/3/rooms', route =>
    route.fulfill({ json: { code: 200, data: roomOptions } }))
  await page.route('**/api/resources/rooms/44/seats', route =>
    route.fulfill({ json: { code: 200, data: [{ id: 6, name: '靠窗座位', code: '06' }] } }))
  let lookups = 0
  await page.route('**/api/identity/me/organizations', route => {
    lookups++
    return route.fulfill({ json: { code: 200, data: [{ id: 7 }] } })
  })
  await page.reload()
  const room = page.getByRole('combobox', { name: /教室/ })
  const options = room.locator('option')
  await expect(options).toHaveText(['请选择教室', '开放教室', '本系教室'])
  await page.getByRole('link', { name: '物业报修' }).click()
  await page.getByRole('button', { name: '发起报修' }).click()
  await expect(options).toHaveText(['请选择教室', '开放教室', '本系教室', '其他院系'])
  await room.selectOption('44')
  await page.getByRole('combobox', { name: /座位/ }).selectOption('6')
  expect(lookups).toBe(1)
  await page.getByRole('link', { name: '预约教室' }).click()
  await expect(options).toHaveText(['请选择教室', '开放教室', '本系教室'])
  await expect(room.locator('option:checked')).toHaveText('请选择教室')
  await page.getByLabel('申请用途').fill('切回预约后需重新选房')
  await expect(page.getByRole('button', { name: '提交申请' })).toBeDisabled()
  expect(lookups).toBe(2)
})

test('切换楼层后旧的院系响应不能覆盖新楼层的教室选择', async ({ page }) => {
  const { writes } = await setup(page, 'applicant')
  await page.route('**/api/resources/buildings/2/floors', route =>
    route.fulfill({ json: { code: 200, data: [{ id: 3, name: '二楼' }, { id: 4, name: '三楼' }] } }))
  await page.route('**/api/resources/floors/3/rooms', route =>
    route.fulfill({ json: { code: 200, data: roomOptions } }))
  await page.route('**/api/resources/floors/4/rooms', route =>
    route.fulfill({ json: { code: 200, data: [{ id: 50, name: '三楼教室', status: 'ACTIVE' }] } }))
  const membership = '**/api/identity/me/organizations'
  let release!: () => void
  const paused = new Promise<void>(resolve => { release = resolve })
  await page.route(membership, async route => {
    await paused
    await route.fulfill({ json: { code: 200, data: [{ id: 7 }] } })
  })
  await page.reload()
  const floor = page.getByRole('combobox', { name: /楼层/ })
  const room = page.getByRole('combobox', { name: /教室/ })
  const loading = page.waitForRequest(membership)
  await floor.selectOption('3')
  await loading
  await floor.selectOption('4')
  await room.selectOption('50')
  const response = page.waitForResponse(membership)
  release()
  await (await response).finished()
  await page.getByLabel('申请用途').fill('三楼研讨')
  await expect(room.locator('option')).toHaveText(['请选择教室', '三楼教室'])
  await expect(room).toHaveValue('50')
  await page.getByRole('button', { name: '提交申请' }).click()
  await expect(page.getByText('三楼研讨')).toBeVisible()
  expect(writes[0].body).toMatchObject({ floorId: 4, roomId: 50 })
})

test('限定教室只认直接归属，提交遇到范围变化时刷新并保留表单', async ({ page }) => {
  const { writes } = await setup(page, 'applicant')
  let member = true
  await page.route('**/api/resources/floors/3/rooms', route =>
    route.fulfill({ json: { code: 200, data: roomOptions } }))
  await page.route('**/api/identity/me/organizations', route => {
    expect(route.request().headers().authorization).toBe('Bearer test-session')
    return route.fulfill({ json: { code: 200, data: member ? [{ id: 7, parentId: 8 }] : [] } })
  })
  await page.route('**/api/classroom/applications', route => {
    if (!member) return route.fallback()
    member = false
    return route.fulfill({ json: { code: 8112, msg: '目录变更' } })
  })
  await page.reload()
  const room = page.getByRole('combobox').last()
  await expect(room.locator('option')).toHaveText(['请选择教室', '开放教室', '本系教室'])
  await room.selectOption('43')
  await page.getByLabel('申请用途').fill('项目说明会')
  await page.getByLabel('开始时间').fill('08:45')
  const submit = page.getByRole('button', { name: '提交申请' })
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('请重新选择')
  await expect(room.locator('option')).toHaveText(['请选择教室', '开放教室'])
  await expect(page.getByLabel('申请用途')).toHaveValue('项目说明会')
  await expect(page.getByLabel('开始时间')).toHaveValue('08:45')
  await expect(submit).toBeDisabled()
  await room.selectOption('42')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await submit.click()
  await expect(page.getByText('项目说明会')).toBeVisible()
  expect(writes).toHaveLength(1)
  expect(writes[0].body.roomId).toBe(42)
  expect(writes[0].body).not.toHaveProperty('applicantId')
})

test('院系目录暂时失败时只开放公共教室，重试可恢复受限教室', async ({ page }) => {
  await setup(page, 'applicant')
  await page.route('**/api/resources/floors/3/rooms', route =>
    route.fulfill({ json: { code: 200, data: roomOptions } }))
  let offline = true
  await page.route('**/api/identity/me/organizations', route => offline
    ? route.fulfill({ status: 503 })
    : route.fulfill({ json: { code: 200, data: [{ id: 7 }] } }))
  await page.reload()
  const room = page.getByRole('combobox').last()
  await expect(page.getByRole('alert')).toContainText('只显示全校开放')
  await expect(room.locator('option')).toHaveText(['请选择教室', '开放教室'])
  offline = false
  await page.getByRole('button', { name: '重试' }).click()
  await expect(room.locator('option')).toHaveText(['请选择教室', '开放教室', '本系教室'])
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('无可申请教室时不允许提交，恢复后重新选择', async ({ page }) => {
  await setup(page, 'applicant')
  await page.route('**/api/resources/floors/3/rooms', route =>
    route.fulfill({ json: { code: 200, data: roomOptions.slice(1) } }))
  let groups: { id: number }[] = []
  await page.route('**/api/identity/me/organizations', route =>
    route.fulfill({ json: { code: 200, data: groups } }))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('没有可申请的教室')
  await page.getByLabel('申请用途').fill('研讨会')
  await expect(page.getByRole('combobox').last()).toBeDisabled()
  await expect(page.getByRole('button', { name: '提交申请' })).toBeDisabled()
  groups = [{ id: 7 }]
  await page.getByRole('button', { name: '重试' }).click()
  await page.getByRole('combobox').last().selectOption('43')
  await expect(page.getByRole('button', { name: '提交申请' })).toBeEnabled()
})

test('手机上清楚展示未占用原因和后续操作', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const { mine } = await setup(page, 'applicant')
  mine.push({ ...sample, status: 'SEAT_CONFLICT' })
  await page.getByRole('link', { name: '我的申请' }).click()
  await expect(page.locator('.badge')).toHaveText('预约未成功')
  await expect(page.getByText(/教室不可用或时段冲突/)).toBeVisible()
  await expect(page.getByRole('button', { name: '撤销申请' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})

test('跨日时段须有有效结束日期，按上海本地时间提交', async ({ page }) => {
  const { writes } = await setup(page, 'applicant')
  await page.getByRole('combobox').last().selectOption('42')
  await page.getByLabel('申请用途').fill('晚间研讨')
  await page.getByLabel('开始时间').fill('22:00')
  await page.getByLabel('结束时间').fill('01:30')
  await page.getByLabel('跨日使用').check()
  const submit = page.getByRole('button', { name: '提交申请' })
  await expect(submit).toBeDisabled()
  const selected = await page.locator('.days [aria-pressed=true]').getAttribute('aria-label')
  const nextDay = new Date(Date.parse(selected!) + 86400000).toISOString().slice(0, 10)
  await page.getByLabel('结束日期').fill(nextDay)
  await submit.click()
  await expect(page.getByText('晚间研讨')).toBeVisible()
  expect(writes[0].body).toMatchObject({ startsAt: selected + 'T22:00:00', endsAt: nextDay + 'T01:30:00' })
})

test('登录失效后收起受保护页面并要求重新登录', async ({ page }) => {
  await setup(page, 'applicant')
  await page.route('**/api/classroom/applications/mine?**', route =>
    route.fulfill({ status: 401, json: { code: 1211, msg: '未登录' } }))
  await page.getByRole('link', { name: '我的申请' }).click()
  await expect(page.getByText('登录已过期，请重新登录。')).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('platform.accessToken'))).toBeNull()
})

test('审计可按工单编号查询报修记录，切换业务不沿用旧条件', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  const requests: string[] = []
  await page.route('**/api/support/audit-events?**', async route => {
    const url = new URL(route.request().url())
    const params = url.searchParams
    expect(params.get('page')).toBe('1')
    if (params.get('moduleCode') === 'M2') {
      expect(params.get('targetType')).toBe('CLASSROOM_APPLICATION')
      expect(params.has('targetId')).toBe(false)
      return route.fallback()
    }
    expect(params.get('moduleCode')).toBe('M3')
    expect(params.get('targetType')).toBe('maintenance-ticket')
    const targetId = params.get('targetId') || ''
    requests.push(targetId)
    if (targetId === '99') return route.fulfill({ status: 503, json: { code: 503, msg: '查询暂时不可用' } })
    return route.fulfill({ json: { code: 200, data: [{
      id: 2, actionCode: 'ESCALATE', targetId: '18', occurredAt: sample.startsAt, outcome: 'SUCCESS',
      detail: { status: 'IN_PROGRESS', roomId: 42, escalationLevel: 2 },
    }] } })
  })
  await page.getByRole('link', { name: '操作审计' }).click()
  await expect(page.getByText('座位确认')).toBeVisible()
  const sources = page.getByRole('group', { name: '审计业务' })
  await sources.getByRole('button', { name: '物业报修' }).click()
  await expect(page.getByText('超时升级')).toBeVisible()
  await expect(page.getByText('维修中')).toBeVisible()
  await expect(page.getByText('工单编号 18 · 房间 #42 · 已升级 2 次')).toBeVisible()
  const field = page.getByLabel('工单编号')
  await field.fill(' 18 ')
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.getByText('超时升级')).toBeVisible()
  expect(requests).toEqual(['', '18'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await field.fill('99')
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.getByRole('alert')).toContainText('查询暂时不可用')
  await expect(page.getByText('超时升级')).toHaveCount(0)
  await sources.getByRole('button', { name: '教室预约' }).click()
  await expect(page.getByLabel('申请编号')).toHaveValue('')
  await expect(page.getByText('座位确认')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
