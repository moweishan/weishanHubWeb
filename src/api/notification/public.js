import request from '@/utils/request'

/**
 * 公共通知详情。
 *
 * - 通过统一请求器，自动携带现有系统 token（供过期后已登录有权限者查看）
 * - skipAuthHandler：401 时不弹全局“重新登录”确认框，由详情页展示登录链接
 * - 不把 token 放入查询参数、不持久化正文
 */
export function getNotificationDetail(token) {
  return request({
    url: '/notification/detail/' + encodeURIComponent(token),
    method: 'get',
    skipAuthHandler: true
  })
}

export function getNotificationQuestion(token) {
  return request({ url: '/notification/detail/' + encodeURIComponent(token) + '/question', method: 'get', skipAuthHandler: true })
}

export function submitNotificationAnswer(token, data) {
  return request({ url: '/notification/detail/' + encodeURIComponent(token) + '/answer', method: 'post', data, skipAuthHandler: true })
}

// 确认已知悉并停止定时提醒；同样由后端逐次判断微信免登录窗口或后台登录权限
export function confirmNotificationReminder(token) {
  return request({
    url: '/notification/detail/' + encodeURIComponent(token) + '/confirm',
    method: 'post',
    skipAuthHandler: true,
    headers: { repeatSubmit: false }
  })
}
