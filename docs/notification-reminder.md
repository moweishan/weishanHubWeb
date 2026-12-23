# 定时提醒与工作日历前端

核对日期：2026-12-23。重复计划与工作日历已于12-22上线；12-23访谈确认的重复提醒全配置编辑与表单草稿真实测试发送**已于当日10:40上线**，前端功能提交 `22abc9f`、线上入口 SHA-256 `37b63d3d…`；后端功能提交 `5fd82c8`。功能与文档提交已推送到 origin/master。完整业务、接口与边界以 [后端规范](../../server/docs/notification-reminder.md) 和 [上线记录](../../deployments/20261223-edit-draft-test.md) 为准。

## 页面与 API

- `src/api/notification/reminder.js`：列表、渠道选项、创建、详情、修改（PUT `/notification/reminder/{id}`）、草稿测试（POST `/notification/reminder/test-send`，仅 `{channelId,title,detail}`）、取消整条系列；统一请求器，写操作 `repeatSubmit:false`；无暂停/恢复 API。
- `src/views/notification/reminder/index.vue`：创建表单支持 `ONCE`、`DAILY`、`WEEKDAYS`、`WORKDAYS`、`WEEKLY`，仅一次提交 firstSendAt，重复提交 scheduleTime/WEEKLY位掩码，默认每天09:00/间隔5。仅 ACTIVE 非一次性行且在 `notification:reminder:edit` 权限下显示“编辑”；回填详情后弹窗标题“编辑定时提醒”，计划选项排除 ONCE，渠道/标题/Markdown正文/计划时刻星期/间隔均可改，保存调用 updateReminder 并刷新列表。弹窗底部“测试发送”在创建和编辑模式均发送当前表单未保存的渠道/标题/正文，显示后端实际成功、失败或错误；发送中禁用测试与提交；不调用 add/update、不改变原提醒。一次性及终态无可编辑按钮，服务端仍独立校验。
- 列表显示计划摘要（含所选星期）、轮内间隔、状态（ACTIVE/CONFIRMED/MISSED/CANCELLED）、下次触发、最近成功送达。详情显示本轮状态/轮次、传输状态与确认状态（待确认/已确认/已被替代/已取消），最多最近 100 次投递；正文仍用 `renderNotificationMarkdown` 净化。
- `src/api/notification/workday.js` 与 `src/views/notification/workday/index.vue`：法定工作日历页 `/notification/workday`，按年查询、新增/编辑/删除例外。新增可任意选日期，编辑日期禁用；类型为法定节假日（不提醒）或调休上班日（照常提醒）；按钮 `v-hasPermi="['notification:workday:edit']"`，API 走统一请求器并关闭重复提交。页面不把内置数据写死在前端，全部由后端读取。

## 公共确认

- 继续使用 `/notification/detail/:token`；响应含正式 `reminder` 时只渲染 `NotificationReminderConfirm`，普通通知渲染原问题表单；测试草稿响应 `preview:true` 时显示“测试消息预览”和只读说明，不渲染确认组件、也不渲染普通问题表单，不请求 `/question` 或 `/confirm`。Markdown仍由统一净化渲染。
- 仅 `ACTIVE` 显示“确认已知悉，停止本轮催办”；`CONFIRMED`、`CANCELLED`、`SUPERSEDED` 只读。确认成功以返回的整页公共数据更新，401/403/409 重新加载；每轮独立票据、一小时微信 UA 窗口、正文不持久化等沿用原实现。
- 普通通知问题表单、Markdown 过滤、令牌重定向和通知管理记录页未改。

## 测试

- `tests/notification/reminder.test.js`：API 契约、权限、编辑/草稿测试页面源码、测试预览仅只读、离线迁移含快照/独立测试表/编辑权限断言，以及原有计划/确认/工作日历静态断言。
- `tests/notification/reminder.browser.mjs`：隔离 Vite+Chromium 合成 API，验证ACTIVE确认本轮、已确认/已取消/被替代只读、安全正文、草稿预览无确认按钮且不请求问题/确认接口、无横向溢出。
- `tests/notification/reminder-admin.browser.mjs`：合成后台账户与 API，验证创建/法定工作日回归；编辑弹窗“测试发送”当前未保存草稿只发送草稿、不修改原提醒；保存修改后的渠道/计划/间隔/正文请求及列表刷新；取消终态只读。所有发送为合成响应，不触达企业微信/真实数据库。
- `tests/notification/workday-admin.browser.mjs`：合成后台工作日历，验证内置例外展示、新增节假日、编辑时禁改日期并改调休上班、删除。

以上本地浏览器测试均拦截合成 API；不能证明真实企业微信实际送达或真实接收人点击预览。本轮已部署并完成真实MySQL迁移、公网受控SUCCESS预览夹具只读验证，未做真实线上测试外发或真实客户端验收。
