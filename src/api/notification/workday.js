import request from '@/utils/request'

// 法定工作日历例外列表，可按年份筛选
export function listWorkday(year) {
  return request({
    url: '/notification/workday/list',
    method: 'get',
    params: year ? { year } : {}
  })
}

export function addWorkday(data) {
  return request({
    url: '/notification/workday',
    method: 'post',
    data,
    headers: { repeatSubmit: false }
  })
}

export function updateWorkday(data) {
  return request({
    url: '/notification/workday',
    method: 'put',
    data,
    headers: { repeatSubmit: false }
  })
}

export function delWorkday(workDate) {
  return request({
    url: '/notification/workday/' + encodeURIComponent(workDate),
    method: 'delete',
    headers: { repeatSubmit: false }
  })
}
