import { expect, test, type Page } from '@playwright/test'

const location = { campusId: 1, campusName: '邯郸校区', buildingName: '文科图书馆', floorName: '三楼',
  roomName: '自习室 301', seatCode: 'A01' }
const seat = { id: 42, code: 'A01', seatType: 'STANDARD', features: ['POWER', 'WINDOW'] }
const history = { id: 'original', userId: 7, seatId: 42, startsAt: '2025-01-10T09:00:00',
  endsAt: '2025-01-10T11:00:00', status: 'NO_SHOW', deadline: '2025-01-10T09:15:00', location }
async function setup(page: Page, admin = false) {
  const rows = [{ ...history }]
  const requests: Record<string, unknown>[] = []
  await page.addInitScript(() => sessionStorage.setItem('platform.accessToken', 'sample'))
  await page.route('**/api/**', async route => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.slice(4)
    const ok = (data: unknown) => route.fulfill({ json: { code: 200, data } })
    if (path === '/identity/me') return ok({ id: 7, username: 'student', displayName: '张同学' })
    if (path === '/resources/campuses') return ok([{ id: 1, name: location.campusName, status: 'ACTIVE' }])
    if (path === '/resources/campuses/1/buildings') return ok([])
    if (path === '/seat/rules') return ok({ openHour: 0, closeHour: 24, graceMinutes: 15, checkInEarlyMinutes: 15 })
    if (path === '/seat/search') return ok(url.searchParams.get('afterId') === '0'
      ? { seats: [], locations: {}, nextAfterId: 41 } : { seats: [seat], locations: { 42: location } })
    if (path === '/seat/reservations/mine') return ok(url.searchParams.get('violationsOnly') === 'true'
      ? rows.filter(row => row.status === 'NO_SHOW') : rows)
    if (path === '/seat/reservations') {
      const body = req.postDataJSON()
      requests.push(body)
      rows.unshift({ ...body, id: 'new', userId: 7, location, status: 'BOOKED',
        checkInFrom: '2025-01-01T00:00:00', deadline: body.endsAt })
      return ok(rows[0])
    }
    if (path.endsWith('/new/check-in') || path.endsWith('/new/cancel')) {
      rows[0].status = path.endsWith('/cancel') ? 'CANCELLED' : 'CHECKED_IN'
      return ok(rows[0])
    }
    if (admin && path === '/support/audit-events') return ok([])
    if (admin && path === '/seat/statistics') return ok({ total: 8, attended: 5, noShows: 1, cancelled: 2, excused: 0 })
    if (admin && path === '/seat/sources') return ok([{ type: 'M3_MAINTENANCE', sourceId: '203' }])
    return route.fulfill({ status: 403, json: { code: 1231 } })
  })
  await page.goto('/#/seat')
  await expect(page.getByRole('button', { name: '查找空座' })).toBeEnabled()
  return requests
}

test('空候选页继续翻页，预约后可以签到，普通用户看不到统计', async ({ page }) => {
  const requests = await setup(page)
  await expect(page.getByText('运营统计')).toHaveCount(0)
  await page.getByText('查找空座').click()
  await expect(page.getByText(/文科图书馆/)).toBeVisible()
  await page.getByRole('button', { name: '预约', exact: true }).click()
  await page.getByText('确认预约').click()
  await expect(page.getByRole('status').filter({ hasText: 'A01 预约成功' })).toBeVisible()
  expect(requests[0]).toMatchObject({ campusId: 1, seatId: 42 })
  await page.getByText('立即签到').click()
  await expect(page.getByText('已签到', { exact: true })).toBeVisible()
})

test('手机端复用历史座位和时间，取消后保留违约历史', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const requests = await setup(page)
  await page.getByText('违约记录', { exact: true }).click()
  await page.getByText('再约一次').click()
  await expect(page.getByLabel('预约开始')).toHaveValue(/T09:00/)
  await page.getByText('确认预约').click()
  await page.getByText('取消预约', { exact: true }).click()
  await page.getByText('确认取消').click()
  await expect(page.getByText('已取消', { exact: true })).toBeVisible()
  await expect(page.getByText('签到违约', { exact: true })).toBeVisible()
  expect(requests).toHaveLength(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('预约冲突保留输入，不显示成功', async ({ page }) => {
  await setup(page)
  await page.route('**/api/seat/reservations', route => route.fulfill({ json: { code: 7113, msg: '时段已占用' } }))
  await page.getByText('我的预约', { exact: true }).click()
  await page.getByText('再约一次').click()
  await page.getByText('确认预约').click()
  await expect(page.getByRole('alert')).toHaveText('时段已占用')
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('审计人员查看运营统计和维修来源', async ({ page }) => {
  await setup(page, true)
  await page.getByText('运营统计').click()
  await expect(page.getByText('预约总数').locator('..')).toContainText('8')
  await page.getByLabel('座位 ID').fill('42')
  await page.getByText('查询来源').click()
  await expect(page.getByText('维修工单')).toBeVisible()
})
