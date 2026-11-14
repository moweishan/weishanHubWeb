// 启动隔离本地 Vite；所有 API 由合成应答器处理，不连接后端或通知服务。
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
let type, questions, context, state, answer, submitted
await page.route('**/*', async route => {
  const url = new URL(route.request().url())
  if (url.origin !== base) return route.abort()
  if (!url.pathname.startsWith('/dev-api/')) return route.continue()
  let data = {}
  if (url.pathname.endsWith('/answer')) {
    submitted = route.request().postDataJSON(); answer = submitted; state = 'ANSWERED'
    data = { interactionType: type, questions, context, state, answer }
  } else if (url.pathname.endsWith('/question')) data = type ? { interactionType: type, questions, context, state, answer, source: 'REMOTE' } : null
  else if (url.pathname.startsWith('/dev-api/notification/detail/')) data = {
    title: type ? '合成介入通知' : 'DeepSeek 执行轮次异常结束', summary: '合成测试',
    detail: type ? '# 任务详情' : '该轮次因异常结束，请返回 DeepSeek 查看。本通知不提供远程重试。',
    messageType: 'CARD', accessMode: 'WECHAT', sentAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(), serverTime: new Date().toISOString()
  }
  return route.fulfill({ json: { code: 200, data } })
})
let serial = 0
const open = async () => {
  state = 'WAITING'; answer = submitted = undefined
  await page.goto(`${base}/notification/detail/${String(++serial).padEnd(43, 'Q')}`)
}
const confirm = () => page.getByRole('button', { name: '确定', exact: true }).click()
try {
  type = 'APPROVAL'
  questions = [{ id: 'approval', question: '是否允许本次操作？', options: [{ label: '允许一次' }, { label: '拒绝' }] }]
  context = { toolName: 'pwsh', reason: '合成申请', operation: '{"command":"Get-ChildItem"}', actionable: true }
  for (const decision of ['允许一次', '拒绝']) {
    await open()
    await page.getByText(context.operation, { exact: true }).waitFor()
    assert.equal(await page.locator('textarea').count(), 0)
    await page.getByRole('button', { name: decision, exact: true }).click(); await confirm()
    await page.getByText('决定已提交，等待本机审批服务采用', { exact: true }).waitFor()
    assert.deepEqual(submitted, { answers: [{ id: 'approval', selected: [decision] }] })
    state = 'APPLIED'
    await page.getByText(`本机已${decision}（远程决定）`, { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: decision, exact: true }).count(), 0)
  }
  type = 'PLAN_REVIEW'; context = null
  questions = [{ id: 'p', question: '计划审阅', detail: '# 执行计划\n\n先检查，再执行。\n\n<script>window.PLAN_XSS=true</script>',
    intent: { kind: 'plan-review', approve: '同意' }, options: [{ label: '同意' }] }]
  await open()
  await page.getByRole('heading', { name: '执行计划', exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.PLAN_XSS), undefined)
  assert(await page.getByRole('button', { name: '提交修改意见', exact: true }).isDisabled())
  await page.getByLabel('修改意见', { exact: true }).fill('请先备份，再执行')
  await page.getByRole('button', { name: '提交修改意见', exact: true }).click(); await confirm()
  await page.getByText('答案已提交，等待 DeepSeek 应用', { exact: true }).waitFor()
  assert.deepEqual(submitted, { answers: [{ id: 'p', selected: [], custom: '请先备份，再执行' }] })
  await open(); await page.getByRole('button', { name: '同意执行', exact: true }).click(); await confirm()
  await page.getByText('答案已提交，等待 DeepSeek 应用', { exact: true }).waitFor()
  assert.deepEqual(submitted, { answers: [{ id: 'p', selected: ['同意'] }] })
  type = 'QUESTION'; context = null
  questions = [{ id: 'q', question: '普通问题', options: [{ label: '选项 A' }, { label: '选项 B' }] }]
  await open(); await page.locator('label.el-radio').filter({ hasText: '选项 B' }).click()
  await page.getByRole('button', { name: '提交答案', exact: true }).click(); await confirm()
  await page.getByText('答案已提交，等待 DeepSeek 应用', { exact: true }).waitFor()
  assert.deepEqual(submitted, { answers: [{ id: 'q', selected: ['选项 B'] }] })
  type = null; await open()
  await page.getByRole('heading', { name: 'DeepSeek 执行轮次异常结束', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: /重试|允许一次|提交答案/ }).count(), 0)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  assert.deepEqual(errors, [])
  await mkdir('../.cache/dsh-phase1-tests', { recursive: true })
  await page.screenshot({ path: '../.cache/dsh-phase1-tests/failure-mobile.png', fullPage: true })
  console.log('PASS：手机审批允许/拒绝、计划同意/修改、安全正文、普通问题回归、失败只读、无横向溢出')
} finally { await browser.close(); await server.close() }
