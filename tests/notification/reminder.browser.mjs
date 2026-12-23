// 隔离 Vite + Chromium 验收提醒确认页；全部 API 为合成数据，不连接后端或发送真实通知。
import { createServer } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { host: '127.0.0.1', port: 0, strictPort: false, open: false } })
await server.listen()
const base = `http://127.0.0.1:${server.httpServer.address().port}`
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', error => errors.push(error.message))

let status = 'ACTIVE'
let confirmedAt = null
let cancelledAt = null
let confirmPosts = 0
let questionRequests = 0
let preview = false
const now = new Date()
const view = () => ({
  title: '晚间服药提醒',
  summary: '请打开详情确认收到提醒；未确认将继续提醒。',
  detail: '## 请在 21:00 按时服药\n\n<script>window.REMINDER_XSS=true</script>',
  messageType: 'CARD',
  accessMode: 'WECHAT',
  sentAt: now.toISOString(),
  expiresAt: new Date(now.getTime() + 3600000).toISOString(),
  serverTime: now.toISOString(),
  expired: false,
  reminder: { status, intervalMinutes: 5, confirmedAt, cancelledAt }
})
const previewView = () => ({
  title: '尚未保存的草稿标题',
  summary: '这是一条测试消息，点击只读预览；无需确认，不影响任何提醒计划。',
  detail: '## 草稿只读预览正文\n\n<script>window.DRAFT_PREVIEW_XSS=true</script>',
  messageType: 'CARD',
  accessMode: 'WECHAT',
  sentAt: now.toISOString(),
  expiresAt: new Date(now.getTime() + 3600000).toISOString(),
  serverTime: now.toISOString(),
  expired: false,
  preview: true,
  reminder: null
})
await page.route('**/*', async route => {
  const url = new URL(route.request().url())
  if (url.origin !== base) return route.abort()
  if (!url.pathname.startsWith('/dev-api/')) return route.continue()
  if (url.pathname.endsWith('/confirm') && route.request().method() === 'POST') {
    confirmPosts++
    status = 'CONFIRMED'
    confirmedAt = new Date().toISOString()
    return route.fulfill({ json: { code: 200, data: view() } })
  }
  if (url.pathname.endsWith('/question')) {
    questionRequests++
    return route.fulfill({ json: { code: 404, msg: '普通问题不存在' } })
  }
  if (url.pathname.startsWith('/dev-api/notification/detail/')) {
    return route.fulfill({ json: { code: 200, data: preview ? previewView() : view() } })
  }
  return route.fulfill({ json: { code: 200, data: {} } })
})

let serial = 0
const open = async () => page.goto(`${base}/notification/detail/${String(++serial).padEnd(43, 'R')}`)

try {
  await open()
  await page.getByRole('heading', { name: '请在 21:00 按时服药', exact: true }).waitFor()
  await page.getByText('尚未确认时将每 5 分钟再次提醒，直到本轮被确认、被下一计划替代或整条取消。', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.REMINDER_XSS), undefined)
  const button = page.getByRole('button', { name: '确认已知悉，停止本轮催办', exact: true })
  assert.equal(await button.count(), 1)
  await button.click()
  await page.getByText('本轮已确认，催办已停止', { exact: true }).first().waitFor()
  assert.equal(confirmPosts, 1)
  assert.equal(await page.getByRole('button', { name: '确认已知悉，停止本轮催办', exact: true }).count(), 0)
  await page.getByText(/确认时间：/).first().waitFor()
  assert.equal(questionRequests, 0)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await mkdir('../.cache/dsh-reminder-tests', { recursive: true })
  await page.screenshot({ path: '../.cache/dsh-reminder-tests/confirmed-mobile.png', fullPage: true })

  status = 'CANCELLED'
  confirmedAt = null
  cancelledAt = new Date().toISOString()
  await open()
  await page.getByText('提醒已取消', { exact: true }).first().waitFor()
  assert.equal(await page.getByRole('button', { name: '确认已知悉，停止本轮催办', exact: true }).count(), 0)
  assert.equal(confirmPosts, 1)
  assert.equal(questionRequests, 0)

  status = 'SUPERSEDED'
  confirmedAt = null
  await open()
  await page.getByText('本次提醒已被新一轮替代', { exact: true }).first().waitFor()
  assert.equal(await page.getByRole('button', { name: '确认已知悉，停止本轮催办', exact: true }).count(), 0)
  assert.equal(confirmPosts, 1)

  preview = true
  await open()
  await page.getByText('测试消息预览', { exact: true }).waitFor()
  await page.getByText('这是测试发送的只读预览', { exact: true }).waitFor()
  await page.getByRole('heading', { name: '草稿只读预览正文', exact: true }).waitFor()
  await page.getByText('仅用于检查当前草稿的标题、正文排版与链接访问', { exact: false }).waitFor()
  assert.equal(await page.getByRole('button', { name: '确认已知悉，停止本轮催办', exact: true }).count(), 0)
  assert.equal(await page.evaluate(() => window.DRAFT_PREVIEW_XSS), undefined)
  assert.equal(confirmPosts, 1, '打开测试预览绝不能调用确认接口')
  assert.equal(questionRequests, 0, '测试预览不得退化为普通问题表单')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.screenshot({ path: '../.cache/dsh-reminder-tests/draft-preview-mobile.png', fullPage: true })
  assert.deepEqual(errors, [])
  console.log('PASS：手机端提醒正文安全渲染、确认停止本轮、只读结果、已取消/被替代只读、草稿测试消息只读预览无确认按钮且不请求问题接口、无横向溢出')
} finally { await browser.close(); await server.close() }
