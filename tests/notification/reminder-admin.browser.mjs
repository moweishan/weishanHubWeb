// 隔离 Vite + Chromium 验收后台定时提醒页面；所有接口为合成响应，不访问真实后端/企业微信/数据库。
import { createServer } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { host: '127.0.0.1', port: 0, strictPort: false, open: false } })
await server.listen()
const base = `http://127.0.0.1:${server.httpServer.address().port}`
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
await context.addCookies([{ name: 'Admin-Token', value: 'synthetic-browser-fixture', url: base }])
const page = await context.newPage()
const errors = []
page.on('pageerror', error => errors.push(error.message))

let nextId = 2
let createdPayload = null
let cancelCalls = 0
let updatedPayload = null
let draftTestPayload = null
let draftTestCalls = 0
let updateCalls = 0
const reminders = [
  {
    reminderId: 1, channelId: 7, channelName: '合成渠道', channelRouteCode: 'wxapp', title: '既有提醒',
    detail: '## 既有正文', intervalMinutes: 5, scheduleType: 'WEEKLY', scheduleTime: '09:00', scheduleDays: 9,
    firstSendAt: '2026-12-22 09:00:00', nextSendAt: '2026-12-22 09:35:00', lastSentAt: '2026-12-22 09:30:00',
    status: 'ACTIVE', roundNo: 1, roundState: 'WAITING', roundScheduledAt: '2026-12-22 09:30:00', createBy: 'admin', createTime: '2026-12-22 08:00:00'
  }
]
const delivery = id => ({
  deliveryId: id, reminderId: id, sequenceNo: 1, roundNo: 1, scheduledAt: '2026-12-22 09:30:00', status: 'SUCCESS', ackState: 'OPEN',
  attemptCount: 1, sentAt: '2026-12-22 09:30:01', expiresAt: '2026-12-22 10:30:01', wecomMsgId: 'synthetic-msg'
})

await page.route('**/*', async route => {
  const url = new URL(route.request().url())
  if (url.origin !== base) return route.abort()
  if (!url.pathname.startsWith('/dev-api/')) return route.continue()
  const path = url.pathname.slice('/dev-api'.length)
  const method = route.request().method()
  const json = data => route.fulfill({ json: { code: 200, msg: '操作成功', data } })
  if (path === '/getInfo') return route.fulfill({ json: { code: 200, user: { userId: 1, userName: 'admin', nickName: '管理员', avatar: '', dept: { deptName: '合成部门' } }, roles: ['admin'], permissions: ['*:*:*'] } })
  if (path === '/getRouters') return json([{
    name: 'Notification', path: '/notification', hidden: false, redirect: 'noRedirect', component: 'Layout', alwaysShow: true,
    meta: { title: '通知中心', icon: 'message', noCache: false }, children: [{ name: 'NotificationReminder', path: 'reminder', hidden: false, component: 'notification/reminder/index', meta: { title: '定时提醒', icon: 'bell', noCache: false } }]
  }])
  if (path === '/notification/reminder/channel-options') return json([{ channelId: 7, routeCode: 'wxapp', channelName: '合成渠道', provider: 'WECOM_APP' }, { channelId: 8, routeCode: 'wxalt', channelName: '备用渠道', provider: 'WECOM_APP' }])
  if (path === '/notification/reminder/list' && method === 'GET') return route.fulfill({ json: { code: 200, rows: reminders, total: reminders.length } })
  if (path === '/notification/reminder' && method === 'POST') {
    createdPayload = route.request().postDataJSON()
    const id = nextId++
    const item = { reminderId: id, channelId: 7, channelName: '合成渠道', channelRouteCode: 'wxapp', title: createdPayload.title, detail: createdPayload.detail, intervalMinutes: createdPayload.intervalMinutes, scheduleType: createdPayload.scheduleType, scheduleTime: createdPayload.scheduleTime, scheduleDays: createdPayload.scheduleDays || null, firstSendAt: '2026-12-23 09:00:00', nextSendAt: '2026-12-23 09:00:00', status: 'ACTIVE', roundNo: 0, roundState: 'NONE', createBy: 'admin', createTime: '2026-12-22 09:40:00', deliveries: [] }
    item.deliveries = [delivery(id)]
    reminders.unshift(item)
    return json(item)
  }
  const detailMatch = path.match(/^\/notification\/reminder\/(\d+)$/)
  if (path === '/notification/reminder/test-send' && method === 'POST') {
    draftTestCalls++
    draftTestPayload = route.request().postDataJSON()
    return json({ success: true, status: 'SUCCESS', message: '测试消息已发送，点击消息可只读预览', testId: 99 })
  }
  if (detailMatch && method === 'PUT') {
    updateCalls++
    updatedPayload = route.request().postDataJSON()
    const reminder = reminders.find(item => item.reminderId === Number(detailMatch[1]))
    Object.assign(reminder, {
      channelId: updatedPayload.channelId,
      channelName: updatedPayload.channelId === 8 ? '备用渠道' : '合成渠道',
      channelRouteCode: updatedPayload.channelId === 8 ? 'wxalt' : 'wxapp',
      title: updatedPayload.title,
      detail: updatedPayload.detail,
      scheduleType: updatedPayload.scheduleType,
      scheduleTime: updatedPayload.scheduleTime,
      scheduleDays: updatedPayload.scheduleDays || null,
      intervalMinutes: updatedPayload.intervalMinutes
    })
    return json({ reminder })
  }
  if (detailMatch && method === 'GET') {
    const reminder = reminders.find(item => item.reminderId === Number(detailMatch[1]))
    return json({ reminder, deliveries: reminder.deliveries || [] })
  }
  const cancelMatch = path.match(/^\/notification\/reminder\/(\d+)\/cancel$/)
  if (cancelMatch && method === 'PUT') {
    cancelCalls++
    const reminder = reminders.find(item => item.reminderId === Number(cancelMatch[1]))
    reminder.status = 'CANCELLED'
    reminder.cancelledAt = '2026-12-22 09:41:00'
    reminder.cancelledBy = 'admin'
    reminder.nextSendAt = null
    return json({})
  }
  return route.fulfill({ json: { code: 200, rows: [], total: 0, data: [] } })
})

try {
  await page.goto(`${base}/notification/reminder`)
  await page.getByRole('button', { name: '新增提醒', exact: true }).waitFor({ timeout: 30000 })
  await page.getByText('既有提醒', { exact: true }).waitFor()
  await page.getByText('每周 周一、周四 09:00', { exact: true }).waitFor()

  await page.getByRole('button', { name: '新增提醒', exact: true }).click()
  const dialog = page.locator('.el-dialog').filter({ hasText: '新增定时提醒' })
  await dialog.waitFor()
  await dialog.locator('.el-select').first().click()
  await page.getByRole('option', { name: /合成渠道/ }).click()
  await dialog.locator('input[placeholder="例如：晚间服药提醒"]').fill('  合成测试提醒  ')
  await dialog.locator('textarea').fill('## 合成正文\n\n请确认已知悉。')
  assert.equal(await dialog.locator('.el-input-number input').inputValue(), '5')
  await dialog.getByRole('button', { name: '创建提醒', exact: true }).click()
  await page.getByText('合成测试提醒', { exact: true }).waitFor()
  assert.equal(createdPayload.channelId, 7)
  assert.equal(createdPayload.title, '合成测试提醒')
  assert.equal(createdPayload.detail, '## 合成正文\n\n请确认已知悉。')
  assert.equal(createdPayload.intervalMinutes, 5)
  assert.equal(createdPayload.scheduleType, 'DAILY')
  assert.equal(createdPayload.scheduleTime, '09:00')
  assert.equal(createdPayload.firstSendAt, undefined)

  // 回归：从默认每天切换到法定工作日时，隐藏的“首次发送时间”不得再参与校验或进入请求
  await page.getByRole('button', { name: '新增提醒', exact: true }).click()
  const workdayDialog = page.locator('.el-dialog:visible').filter({ hasText: '新增定时提醒' })
  await workdayDialog.waitFor()
  await workdayDialog.locator('.el-select').first().click()
  await page.getByRole('option', { name: /合成渠道/ }).click()
  await workdayDialog.locator('.el-select').nth(1).click()
  await page.getByRole('option', { name: '法定工作日（按节假日与调休）', exact: true }).click()
  await workdayDialog.locator('input[placeholder="例如：晚间服药提醒"]').fill('法定工作日合成提醒')
  await workdayDialog.locator('textarea').fill('## 法定工作日正文\n\n跳过节假日，调休上班日提醒。')
  await workdayDialog.getByRole('button', { name: '创建提醒', exact: true }).click()
  await page.getByText('法定工作日合成提醒', { exact: true }).waitFor()
  assert.equal(createdPayload.scheduleType, 'WORKDAYS')
  assert.equal(createdPayload.scheduleTime, '09:00')
  assert.equal(createdPayload.firstSendAt, undefined)
  assert.equal(await workdayDialog.getByText('请选择首次发送时间', { exact: true }).count(), 0)
  await workdayDialog.waitFor({ state: 'hidden' })

  // 进行中重复提醒：编辑表单用未保存草稿真实测试发送，再保存全部配置并即时刷新列表
  const workdayRow = page.locator('.el-table__body-wrapper tbody tr').filter({ hasText: '法定工作日合成提醒' })
  await workdayRow.getByRole('button', { name: '编辑', exact: true }).click()
  const editDialog = page.locator('.el-dialog:visible').filter({ hasText: '编辑定时提醒' })
  await editDialog.waitFor()
  await editDialog.locator('input[placeholder="例如：晚间服药提醒"]').fill('尚未保存的草稿标题')
  await editDialog.locator('textarea').fill('## 尚未保存的草稿正文\n\n测试发送不能改动原提醒。')
  await editDialog.getByRole('button', { name: '测试发送', exact: true }).click()
  await page.getByText('测试消息已发送，点击消息可只读预览', { exact: true }).waitFor()
  assert.equal(draftTestCalls, 1)
  assert.deepEqual(draftTestPayload, { channelId: 7, title: '尚未保存的草稿标题', detail: '## 尚未保存的草稿正文\n\n测试发送不能改动原提醒。' })
  assert.equal(reminders.find(item => item.reminderId === 3).title, '法定工作日合成提醒')
  assert.equal(updateCalls, 0)

  await editDialog.locator('input[placeholder="例如：晚间服药提醒"]').fill('已编辑的每日提醒')
  await editDialog.locator('textarea').fill('## 编辑后的正文\n\n立即用于后续催办。')
  await editDialog.locator('.el-select').first().click()
  await page.getByRole('option', { name: /备用渠道/ }).click()
  await editDialog.locator('.el-select').nth(1).click()
  await page.getByRole('option', { name: '每天', exact: true }).click()
  await editDialog.locator('.el-input-number input').fill('12')
  await editDialog.locator('.el-input-number input').press('Tab')
  await editDialog.getByRole('button', { name: '保存修改', exact: true }).click()
  await page.getByText('已编辑的每日提醒', { exact: true }).waitFor()
  assert.equal(updateCalls, 1)
  assert.equal(updatedPayload.channelId, 8)
  assert.equal(updatedPayload.title, '已编辑的每日提醒')
  assert.equal(updatedPayload.detail, '## 编辑后的正文\n\n立即用于后续催办。')
  assert.equal(updatedPayload.scheduleType, 'DAILY')
  assert.equal(updatedPayload.scheduleTime, '09:00')
  assert.equal(updatedPayload.intervalMinutes, 12)
  assert.equal(updatedPayload.firstSendAt, undefined)
  assert.equal(updatedPayload.scheduleDays, undefined)
  const editedRow = page.locator('.el-table__body-wrapper tbody tr').filter({ hasText: '已编辑的每日提醒' })
  await editedRow.getByText('每天 09:00', { exact: true }).waitFor()
  await editedRow.getByText('12 分钟', { exact: true }).waitFor()
  await editedRow.getByText('备用渠道（wxalt）', { exact: true }).waitFor()
  await editDialog.waitFor({ state: 'hidden' })

  const newRow = page.locator('.el-table__body-wrapper tbody tr').filter({ hasText: '合成测试提醒' })
  await newRow.getByRole('button', { name: '详情', exact: true }).click()
  const drawer = page.locator('.el-drawer').filter({ hasText: '定时提醒详情' })
  await drawer.waitFor()
  await drawer.getByRole('heading', { name: '合成正文', exact: true }).waitFor()
  await drawer.getByText('发送成功', { exact: true }).waitFor()
  await drawer.getByText('待确认', { exact: true }).waitFor()
  await drawer.getByText('synthetic-msg', { exact: true }).waitFor()
  await drawer.getByRole('button', { name: '取消提醒', exact: true }).click()
  await page.getByRole('button', { name: '确定', exact: true }).click()
  await drawer.getByText('已取消', { exact: true }).first().waitFor()
  assert.equal(cancelCalls, 1)
  assert.equal(reminders.find(item => item.reminderId === 2).status, 'CANCELLED')
  assert.equal(await drawer.getByRole('button', { name: '取消提醒', exact: true }).count(), 0)
  await drawer.getByRole('button', { name: '关 闭', exact: true }).click()
  await page.waitForTimeout(350)
  const cancelledRow = page.locator('.el-table__body-wrapper tbody tr').filter({ hasText: '合成测试提醒' })
  await cancelledRow.getByText('已取消', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  await mkdir('../.cache/dsh-reminder-tests', { recursive: true })
  await page.screenshot({ path: '../.cache/dsh-reminder-tests/admin-list.png', fullPage: true })
  console.log('PASS：后台合成渠道与每天计划选择、创建校验提交、法定工作日回归、未保存草稿真实测试发送不计入提醒轮次、重复提醒编辑渠道/计划/间隔/内容即时刷新、取消终态只读')
} catch (error) {
  await page.screenshot({ path: '../.cache/reminder-tests/admin-test-fail.png', fullPage: true })
  console.error('drawerTexts=' + JSON.stringify(await page.locator('.el-drawer').allTextContents()).slice(0, 900))
  throw error
} finally { await browser.close(); await server.close() }
