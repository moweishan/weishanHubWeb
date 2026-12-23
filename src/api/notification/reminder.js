import request from '@/utils/request'

// 定时提醒分页列表：普通用户只返回自己创建的记录
export function listReminder(query) {
  return request({
    url: '/notification/reminder/list',
    method: 'get',
    params: query
  })
}

// 定时提醒详情与最近投递记录
export function getReminder(reminderId) {
  return request({
    url: '/notification/reminder/' + reminderId,
    method: 'get'
  })
}

// 可选的已启用通知渠道（不包含任何 Secret）
export function reminderChannelOptions() {
  return request({
    url: '/notification/reminder/channel-options',
    method: 'get'
  })
}

// 创建一条定时提醒
export function addReminder(data) {
  return request({
    url: '/notification/reminder',
    method: 'post',
    data,
    headers: { repeatSubmit: false }
  })
}

// 修改进行中重复提醒的计划、时刻、星期、间隔、渠道与内容；保存后对当前轮后续催办及未来计划即时生效
export function updateReminder(reminderId, data) {
  return request({
    url: '/notification/reminder/' + reminderId,
    method: 'put',
    data,
    headers: { repeatSubmit: false }
  })
}

// 对表单当前未保存草稿真实发送测试消息；返回 {success,status,message,testId}，不创建/修改提醒
export function sendReminderTest(data) {
  return request({
    url: '/notification/reminder/test-send',
    method: 'post',
    data,
    headers: { repeatSubmit: false }
  })
}

// 取消未确认的提醒，不能修改进行中的内容或计划
export function cancelReminder(reminderId) {
  return request({
    url: '/notification/reminder/' + reminderId + '/cancel',
    method: 'put',
    headers: { repeatSubmit: false }
  })
}
