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
