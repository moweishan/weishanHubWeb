// 隔离 Vite + Chromium 验收后台工作日历维护；全部接口为合成响应，不访问真实后端或数据库。
import { createServer } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { host: '127.0.0.1', port: 0, strictPort: false, open: false } })
await server.listen()
const base = `http://127.0.0.1:${server.httpServer.address().port}`
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
await context.addCookies([{ name: 'Admin-Token', value: 'synthetic-browser-fixture', url: base }])
const page = await context.newPage()
const errors = []
page.on('pageerror', error => errors.push(error.message))
let rows = [{ workDate: '2026-12-25', dayType: 'HOLIDAY', label: '合成节假日', source: 'BUILTIN', updateBy: 'builtin', updateTime: '2026-11-05 10:00:00' }]
let added = null, updated = null, deleted = null

await page.route('**/*', async route => {
  const url = new URL(route.request().url())
  if (url.origin !== base) return route.abort()
  if (!url.pathname.startsWith('/dev-api/')) return route.continue()
  const path = url.pathname.slice('/dev-api'.length)
  const method = route.request().method()
  const data = x => route.fulfill({ json: { code: 200, msg: '操作成功', data: x } })
  if (path === '/getInfo') return route.fulfill({ json: { code: 200, user: { userId: 1, userName: 'admin', nickName: '管理员', avatar: '', dept: { deptName: '合成部门' } }, roles: ['admin'], permissions: ['*:*:*'] } })
  if (path === '/getRouters') return data([{
    name: 'Notification', path: '/notification', hidden: false, redirect: 'noRedirect', component: 'Layout', alwaysShow: true,
    meta: { title: '通知中心', icon: 'message', noCache: false }, children: [{ name: 'NotificationWorkday', path: 'workday', hidden: false, component: 'notification/workday/index', meta: { title: '工作日历', icon: 'date', noCache: false } }]
  }])
  if (path === '/notification/workday/list') return data(rows)
  if (path === '/notification/workday' && method === 'POST') {
    added = route.request().postDataJSON()
    rows = rows.concat([{ ...added, source: 'ADMIN', updateBy: 'admin', updateTime: '2026-12-22 15:00:00' }])
    return data(added)
  }
  if (path === '/notification/workday' && method === 'PUT') {
    updated = route.request().postDataJSON()
    rows = rows.map(r => r.workDate === updated.workDate ? { ...r, ...updated, source: 'ADMIN', updateBy: 'admin', updateTime: '2026-12-22 15:01:00' } : r)
    return data(updated)
  }
  const dm = path.match(/^\/notification\/workday\/(\d{4}-\d{2}-\d{2})$/)
  if (dm && method === 'DELETE') {
    deleted = dm[1]
    rows = rows.filter(r => r.workDate !== deleted)
    return data({})
  }
  return route.fulfill({ json: { code: 200, rows: [], total: 0, data: [] } })
})

try {
  await page.goto(`${base}/notification/workday`)
  await page.getByRole('button', { name: '新增例外日期', exact: true }).waitFor({ timeout: 30000 })
  await page.getByText('合成节假日', { exact: true }).waitFor()
  await page.getByText('内置', { exact: true }).waitFor()

  await page.getByRole('button', { name: '新增例外日期', exact: true }).click()
  let dialog = page.locator('.el-dialog').filter({ hasText: '新增工作日例外' })
  await dialog.waitFor()
  const dateInput = dialog.locator('input[placeholder="选择公历日期"]')
  await dateInput.fill('2028-10-02')
  await dateInput.press('Enter')
  await dialog.locator('input[placeholder*="国庆节"]').fill('合成国庆节')
  await dialog.getByRole('button', { name: '保 存', exact: true }).click()
  await page.getByText('合成国庆节', { exact: true }).waitFor()
  assert.deepEqual(added, { workDate: '2028-10-02', dayType: 'HOLIDAY', label: '合成国庆节' })

  const newRow = page.locator('.el-table__body-wrapper tbody tr').filter({ hasText: '合成国庆节' })
  await newRow.getByRole('button', { name: '编辑', exact: true }).click()
  dialog = page.locator('.el-dialog').filter({ hasText: '编辑工作日例外' })
  await dialog.waitFor()
  assert.equal(await dialog.locator('input[placeholder="选择公历日期"]').isDisabled(), true)
  await dialog.getByText('调休上班日（照常提醒）', { exact: true }).click()
  await dialog.locator('input[placeholder*="国庆节"]').fill('合成国庆调休')
  await dialog.getByRole('button', { name: '保 存', exact: true }).click()
  await page.getByText('合成国庆调休', { exact: true }).waitFor()
  assert.deepEqual(updated, { workDate: '2028-10-02', dayType: 'WORKDAY', label: '合成国庆调休' })

  const updatedRow = page.locator('.el-table__body-wrapper tbody tr').filter({ hasText: '合成国庆调休' })
  await updatedRow.getByText('调休上班日', { exact: true }).waitFor()
  await updatedRow.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('button', { name: '确定', exact: true }).click()
  await page.getByText('合成国庆调休', { exact: true }).waitFor({ state: 'detached' })
  assert.equal(deleted, '2028-10-02')
  assert.equal(rows.length, 1)
  assert.deepEqual(errors, [])
  console.log('PASS：工作日历后台加载内置例外、日期选择新增、禁用改日期并编辑为调休上班日、删除及操作权限渲染')
} finally { await browser.close(); await server.close() }
