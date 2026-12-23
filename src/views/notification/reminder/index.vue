<template>
  <div class="app-container reminder-page">
    <el-alert type="info" :closable="false" show-icon class="mb16">
      <template #title>定时提醒</template>
      <div class="config-tip">
        可设置仅一次、每天、固定工作日、法定工作日或自选每周几。每轮计划触发后，未确认时按间隔持续催办；确认只结束当前轮次，下一天/下一个工作日仍会按计划提醒。
        新一轮开始时自动替代上一轮未确认提醒，旧链接只读；错过的计划不补发。每次成功发送使用独立链接，自该次成功起一小时微信内免登录查看和确认。
      </div>
    </el-alert>

    <el-form :model="queryParams" ref="queryRef" :inline="true" v-show="showSearch">
      <el-form-item label="标题" prop="title">
        <el-input v-model="queryParams.title" placeholder="提醒标题" clearable style="width: 190px" @keyup.enter="handleQuery" />
      </el-form-item>
      <el-form-item label="状态" prop="status">
        <el-select v-model="queryParams.status" placeholder="全部" clearable style="width: 140px">
          <el-option v-for="item in statusOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
      </el-form-item>
      <el-form-item label="渠道" prop="channelId">
        <el-select v-model="queryParams.channelId" placeholder="全部" clearable filterable style="width: 210px">
          <el-option v-for="item in channelOptions" :key="item.channelId" :label="channelLabel(item)" :value="item.channelId" />
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-button type="primary" icon="Search" @click="handleQuery">搜索</el-button>
        <el-button icon="Refresh" @click="resetQuery">重置</el-button>
      </el-form-item>
    </el-form>

    <el-row :gutter="10" class="mb8">
      <el-col :span="1.5">
        <el-button type="primary" plain icon="Plus" @click="openCreate" v-hasPermi="['notification:reminder:add']">新增提醒</el-button>
      </el-col>
      <right-toolbar v-model:showSearch="showSearch" @queryTable="getList"></right-toolbar>
    </el-row>

    <el-table v-loading="loading" :data="reminderList" empty-text="暂无定时提醒">
      <el-table-column label="标题" prop="title" min-width="150" show-overflow-tooltip />
      <el-table-column label="通知渠道" min-width="125" show-overflow-tooltip>
        <template #default="scope">{{ scope.row.channelName }}（{{ scope.row.channelRouteCode }}）</template>
      </el-table-column>
      <el-table-column label="提醒计划" min-width="190" show-overflow-tooltip>
        <template #default="scope">{{ scheduleLabel(scope.row) }}</template>
      </el-table-column>
      <el-table-column label="轮内间隔" align="center" width="88">
        <template #default="scope">{{ scope.row.intervalMinutes }} 分钟</template>
      </el-table-column>
      <el-table-column label="状态" align="center" width="82">
        <template #default="scope">
          <el-tag size="small" :type="statusTagType(scope.row.status)">{{ statusLabel(scope.row.status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="下次触发" align="center" width="152">
        <template #default="scope">{{ scope.row.status === 'ACTIVE' ? formatDate(scope.row.nextSendAt) : '-' }}</template>
      </el-table-column>
      <el-table-column label="最近成功送达" align="center" width="152">
        <template #default="scope">{{ formatDate(scope.row.lastSentAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" align="center" width="190" fixed="right" class-name="small-padding fixed-width">
        <template #default="scope">
          <el-button link type="primary" icon="View" @click="showDetail(scope.row)" v-hasPermi="['notification:reminder:query']">详情</el-button>
          <el-button
            v-if="canEdit(scope.row)"
            link
            type="primary"
            icon="Edit"
            @click="openEdit(scope.row)"
            v-hasPermi="['notification:reminder:edit']"
          >编辑</el-button>
          <el-button
            v-if="scope.row.status === 'ACTIVE'"
            link
            type="warning"
            icon="CircleClose"
            @click="handleCancel(scope.row)"
            v-hasPermi="['notification:reminder:cancel']"
          >取消</el-button>
        </template>
      </el-table-column>
    </el-table>

    <pagination v-show="total > 0" :total="total" v-model:page="queryParams.pageNum" v-model:limit="queryParams.pageSize" @pagination="getList" />

    <el-dialog :title="editing ? '编辑定时提醒' : '新增定时提醒'" v-model="createOpen" width="680px" append-to-body :close-on-click-modal="false" @closed="resetCreateForm">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="112px">
        <el-form-item label="通知渠道" prop="channelId">
          <el-select v-model="form.channelId" placeholder="选择一个已启用的通知渠道" filterable style="width: 100%">
            <el-option v-for="item in channelOptions" :key="item.channelId" :label="channelLabel(item)" :value="item.channelId" />
          </el-select>
          <div class="form-tip">发送给渠道配置的企业微信接收人；编辑时可切换渠道，保存后当前轮下一次催办及未来计划使用新渠道。</div>
        </el-form-item>
        <el-form-item label="提醒标题" prop="title">
          <el-input v-model="form.title" maxlength="200" show-word-limit placeholder="例如：晚间服药提醒" />
        </el-form-item>
        <el-form-item label="提醒内容" prop="detail">
          <el-input v-model="form.detail" type="textarea" :rows="8" maxlength="100000" placeholder="支持 Markdown。企业微信卡片显示固定提示，完整内容仅在企业微信内的确认页展示。" />
        </el-form-item>
        <el-form-item label="提醒计划" prop="scheduleType">
          <el-select v-model="form.scheduleType" style="width: 100%">
            <el-option v-for="item in formScheduleOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
          <div class="form-tip">{{ scheduleDescription }}</div>
        </el-form-item>
        <el-form-item v-if="form.scheduleType === 'ONCE'" label="首次发送时间" prop="firstSendAt">
          <el-date-picker
            v-model="form.firstSendAt"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm:ss"
            placeholder="选择首次发送日期和时间"
            :clearable="false"
            style="width: 100%"
          />
          <div class="form-tip">仅在指定时间提醒这一轮；确认、取消后结束，错过计划不补发。</div>
        </el-form-item>
        <template v-else>
          <el-form-item label="提醒时间" prop="scheduleTime">
            <el-time-picker
              v-model="form.scheduleTime"
              format="HH:mm"
              value-format="HH:mm"
              placeholder="选择北京时间"
              :clearable="false"
              style="width: 210px"
            />
            <span class="interval-unit">北京时间（Asia/Shanghai）</span>
            <div class="form-tip full-line">{{ recurringTimeTip }}</div>
          </el-form-item>
          <el-form-item v-if="form.scheduleType === 'WEEKLY'" label="每周几" prop="scheduleDays">
            <el-checkbox-group v-model="form.weekdayValues">
              <el-checkbox v-for="day in weekdayOptions" :key="day.value" :value="day.value" border>{{ day.label }}</el-checkbox>
            </el-checkbox-group>
            <div class="form-tip full-line">至少选择一天，可同时选择周六、周日。</div>
          </el-form-item>
        </template>
        <el-form-item label="催办间隔" prop="intervalMinutes">
          <el-input-number v-model="form.intervalMinutes" :min="1" :max="1440" :step="1" step-strictly controls-position="right" />
          <span class="interval-unit">分钟</span>
          <div class="form-tip full-line">每轮首次发送后，每隔该分钟数仍未确认就再次提醒，直到本轮确认、被下一计划替代或整条取消。可填 1–1440，默认 5 分钟。</div>
        </el-form-item>
        <el-alert type="warning" :closable="false" show-icon :title="editing ? '保存后立即生效' : '先确认规则，再创建提醒'">
          <template #default>
            {{ editing
              ? '仅能修改进行中的重复提醒。保存后已发出的消息与旧链接保持原内容；当前未确认轮次从下一次催办起使用新标题、正文、渠道与间隔，并立即按新计划重算后续触发。'
              : '仅一次：创建后不可修改，确认或取消后结束。重复计划：确认只停止本轮，下一次计划仍会再次提醒；创建后可修改全部配置，但已发出的消息与旧链接保持原内容。服务不可用而错过的计划不补发。' }}
          </template>
        </el-alert>
      </el-form>
      <template #footer>
        <el-button type="success" plain :loading="testing" :disabled="testing || submitting" @click="handleTestSend">测试发送</el-button>
        <el-button @click="createOpen = false">取 消</el-button>
        <el-button type="primary" :loading="submitting" :disabled="testing" @click="submitCreate">{{ editing ? '保存修改' : '创建提醒' }}</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="detailOpen" title="定时提醒详情" size="min(780px, 96vw)" append-to-body :destroy-on-close="true" @closed="clearDetail">
      <div v-loading="detailLoading" class="reminder-detail">
        <template v-if="currentDetail && currentDetail.reminder">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="标题" :span="2">{{ currentDetail.reminder.title }}</el-descriptions-item>
            <el-descriptions-item label="状态">
              <el-tag size="small" :type="statusTagType(currentDetail.reminder.status)">{{ statusLabel(currentDetail.reminder.status) }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="通知渠道">{{ currentDetail.reminder.channelName }}（{{ currentDetail.reminder.channelRouteCode }}）</el-descriptions-item>
            <el-descriptions-item label="提醒计划" :span="2">{{ scheduleLabel(currentDetail.reminder) }}</el-descriptions-item>
            <el-descriptions-item label="首次触发">{{ formatDate(currentDetail.reminder.firstSendAt) }}</el-descriptions-item>
            <el-descriptions-item label="轮内催办间隔">每 {{ currentDetail.reminder.intervalMinutes }} 分钟</el-descriptions-item>
            <el-descriptions-item label="本轮状态">{{ roundStateLabel(currentDetail.reminder.roundState) }}（第 {{ currentDetail.reminder.roundNo || 0 }} 轮）</el-descriptions-item>
            <el-descriptions-item label="下次触发">{{ currentDetail.reminder.status === 'ACTIVE' ? formatDate(currentDetail.reminder.nextSendAt) : '-' }}</el-descriptions-item>
            <el-descriptions-item label="最近成功送达">{{ formatDate(currentDetail.reminder.lastSentAt) }}</el-descriptions-item>
            <el-descriptions-item label="创建人">{{ currentDetail.reminder.createBy || '-' }}</el-descriptions-item>
            <el-descriptions-item label="创建时间">{{ formatDate(currentDetail.reminder.createTime) }}</el-descriptions-item>
            <el-descriptions-item v-if="currentDetail.reminder.confirmedAt" label="确认时间">{{ formatDate(currentDetail.reminder.confirmedAt) }}</el-descriptions-item>
            <el-descriptions-item v-if="currentDetail.reminder.confirmedAt" label="确认来源">{{ confirmedViaLabel(currentDetail.reminder.confirmedVia) }}</el-descriptions-item>
            <el-descriptions-item v-if="currentDetail.reminder.cancelledAt" label="取消时间">{{ formatDate(currentDetail.reminder.cancelledAt) }}</el-descriptions-item>
            <el-descriptions-item v-if="currentDetail.reminder.cancelledAt" label="取消人">{{ currentDetail.reminder.cancelledBy || '-' }}</el-descriptions-item>
          </el-descriptions>

          <el-divider content-position="left">提醒正文</el-divider>
          <div class="detail-markdown" v-html="detailHtml"></div>

          <el-divider content-position="left">最近投递记录（最多 100 条）</el-divider>
          <el-table :data="currentDetail.deliveries || []" size="small" border empty-text="尚未到首次发送时间">
            <el-table-column label="序号" prop="sequenceNo" align="center" width="58" />
            <el-table-column label="轮次" prop="roundNo" align="center" width="58" />
            <el-table-column label="计划时间" align="center" width="158">
              <template #default="scope">{{ formatDate(scope.row.scheduledAt) }}</template>
            </el-table-column>
            <el-table-column label="投递状态" align="center" width="92">
              <template #default="scope">
                <el-tag size="small" :type="deliveryStatusType(scope.row.status)">{{ deliveryStatusLabel(scope.row.status) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="确认状态" align="center" width="96">
              <template #default="scope">
                <el-tag size="small" :type="ackStatusType(scope.row)">{{ ackStatusLabel(scope.row) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="尝试" align="center" prop="attemptCount" width="58" />
            <el-table-column label="成功送达" align="center" width="158">
              <template #default="scope">{{ formatDate(scope.row.sentAt) }}</template>
            </el-table-column>
            <el-table-column label="本次免登录截止" align="center" width="158">
              <template #default="scope">{{ formatDate(scope.row.expiresAt) }}</template>
            </el-table-column>
            <el-table-column label="失败原因" prop="errorMessage" min-width="180" show-overflow-tooltip />
            <el-table-column label="消息 ID" prop="wecomMsgId" min-width="150" show-overflow-tooltip />
          </el-table>
          <p class="detail-footnote">每次成功发送使用独立链接。确认只作用于所属轮次；已被新轮替代或整条取消的未确认链接只读，无法再操作。重复计划确认本轮后，下次触发时间是下一个日历计划。</p>
        </template>
      </div>
      <template #footer>
        <el-button v-if="currentDetail && currentDetail.reminder && currentDetail.reminder.status === 'ACTIVE'" type="warning" plain @click="handleCancel(currentDetail.reminder)" v-hasPermi="['notification:reminder:cancel']">取消提醒</el-button>
        <el-button @click="detailOpen = false">关 闭</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { getCurrentInstance, nextTick, reactive, ref, toRefs } from 'vue'
import { computed } from 'vue'
import { addReminder, cancelReminder, getReminder, listReminder, reminderChannelOptions, sendReminderTest, updateReminder } from '@/api/notification/reminder'
import { renderNotificationMarkdown } from '@/utils/notification/markdown'

defineOptions({ name: 'NotificationReminder' })

const { proxy } = getCurrentInstance()
const reminderList = ref([])
const channelOptions = ref([])
const loading = ref(true)
const showSearch = ref(true)
const total = ref(0)
const createOpen = ref(false)
const submitting = ref(false)
const testing = ref(false)
const editing = ref(false)
const editingId = ref(null)
const formRef = ref(null)
const detailOpen = ref(false)
const detailLoading = ref(false)
const currentDetail = ref(null)
const detailHtml = ref('')

const statusOptions = [
  { value: 'ACTIVE', label: '进行中' },
  { value: 'CONFIRMED', label: '已确认结束' },
  { value: 'MISSED', label: '已错过' },
  { value: 'CANCELLED', label: '已取消' }
]

const scheduleOptions = [
  { value: 'ONCE', label: '仅一次' },
  { value: 'DAILY', label: '每天' },
  { value: 'WEEKDAYS', label: '固定工作日（周一至周五）' },
  { value: 'WORKDAYS', label: '法定工作日（按节假日与调休）' },
  { value: 'WEEKLY', label: '自定义每周几' }
]

const weekdayOptions = [
  { value: 1, label: '周一' }, { value: 2, label: '周二' }, { value: 4, label: '周三' },
  { value: 8, label: '周四' }, { value: 16, label: '周五' }, { value: 32, label: '周六' }, { value: 64, label: '周日' }
]

const formScheduleOptions = computed(() => editing.value
  ? scheduleOptions.filter(item => item.value !== 'ONCE')
  : scheduleOptions)

const data = reactive({
  queryParams: {
    pageNum: 1,
    pageSize: 10,
    title: undefined,
    status: undefined,
    channelId: undefined
  }
})
const { queryParams } = toRefs(data)

const form = reactive({
  channelId: undefined,
  title: '',
  detail: '',
  scheduleType: 'DAILY',
  scheduleTime: '09:00',
  weekdayValues: [],
  firstSendAt: '',
  intervalMinutes: 5
})

const scheduleDescription = computed(() => {
  if (form.scheduleType === 'ONCE') return '只在指定日期时间触发一轮，确认后结束。'
  if (form.scheduleType === 'DAILY') return '每天到点触发一轮；今天确认只结束今天，明天同一时间仍会提醒。'
  if (form.scheduleType === 'WEEKDAYS') return '固定周一至周五触发，不识别法定节假日和调休。'
  if (form.scheduleType === 'WORKDAYS') return '按系统法定工作日历触发：法定节假日跳过，调休上班的周末照常提醒；管理员维护日历后立即重算未来计划。'
  return '仅在勾选的星期几触发。'
})

const recurringTimeTip = computed(() => {
  if (form.scheduleType === 'DAILY') return '若今天该时刻已过去，从明天开始第一次。'
  if (form.scheduleType === 'WEEKDAYS') return '若今天该时刻已过去或今天不是周一至周五，则从下一个周一至周五开始。'
  if (form.scheduleType === 'WORKDAYS') return '若今天该时刻已过去或今天不是法定工作日，则从下一个法定工作日开始。'
  return '若今天该时刻已过去或今天未勾选，则从下一个符合星期条件的日期开始。'
})

const rules = {
  channelId: [{ required: true, message: '请选择一个已启用的通知渠道', trigger: 'change' }],
  title: [
    { required: true, message: '请填写提醒标题', trigger: 'blur' },
    { max: 200, message: '提醒标题不能超过 200 个字符', trigger: 'blur' }
  ],
  detail: [
    { required: true, message: '请填写提醒内容', trigger: 'blur' },
    { max: 100000, message: '提醒内容不能超过 100000 个字符', trigger: 'blur' }
  ],
  firstSendAt: [
    {
      validator: (rule, value, callback) => {
        if (form.scheduleType !== 'ONCE') {
          callback()
        } else if (!value) {
          callback(new Error('请选择首次发送时间'))
        } else if (new Date(String(value).replace(' ', 'T')).getTime() <= Date.now()) {
          callback(new Error('首次发送时间必须晚于当前时间'))
        } else {
          callback()
        }
      },
      trigger: 'change'
    }
  ],
  scheduleType: [{ required: true, message: '请选择提醒计划', trigger: 'change' }],
  scheduleTime: [
    {
      validator: (rule, value, callback) => {
        if (form.scheduleType !== 'ONCE' && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''))) {
          callback(new Error('请选择合法的提醒时间'))
        } else {
          callback()
        }
      },
      trigger: 'change'
    }
  ],
  scheduleDays: [
    {
      validator: (rule, value, callback) => {
        if (form.scheduleType === 'WEEKLY' && !form.weekdayValues.length) {
          callback(new Error('自定义每周提醒至少选择一天'))
        } else {
          callback()
        }
      },
      trigger: 'change'
    }
  ],
  intervalMinutes: [{ required: true, type: 'number', min: 1, max: 1440, message: '重复间隔必须是 1–1440 的整数', trigger: 'change' }]
}

function getList() {
  loading.value = true
  listReminder(queryParams.value).then(response => {
    reminderList.value = response.rows || []
    total.value = response.total || 0
  }).catch(() => {
    // 统一请求器已提示错误；保留当前列表避免把加载失败误显示为空数据
  }).finally(() => {
    loading.value = false
  })
}

function loadChannelOptions() {
  reminderChannelOptions().then(response => {
    channelOptions.value = response.data || []
  }).catch(() => {
    channelOptions.value = []
  })
}

function channelLabel(item) {
  return (item.channelName || '未命名渠道') + '（' + (item.routeCode || '-') + '）'
}

function handleQuery() {
  queryParams.value.pageNum = 1
  getList()
}

function resetQuery() {
  proxy.resetForm('queryRef')
  handleQuery()
}

function formatDate(value) {
  return value ? proxy.parseTime(value) : '-'
}

function statusLabel(status) {
  const item = statusOptions.find(option => option.value === status)
  return item ? item.label : status || '-'
}

function scheduleLabel(row) {
  const time = row.scheduleTime || ''
  const type = row.scheduleType || 'ONCE'
  if (type === 'ONCE') return '仅一次 · ' + formatDate(row.firstSendAt)
  if (type === 'DAILY') return '每天 ' + time
  if (type === 'WEEKDAYS') return '固定工作日（周一至周五）' + (time ? ' ' + time : '')
  if (type === 'WORKDAYS') return '法定工作日 ' + time
  if (type === 'WEEKLY') {
    const names = weekdayOptions.filter(day => ((row.scheduleDays || 0) & day.value) !== 0).map(day => day.label)
    return '每周 ' + (names.length ? names.join('、') : '未选择') + ' ' + time
  }
  return type + ' ' + time
}

function roundStateLabel(state) {
  if (state === 'WAITING') return '本轮等待确认'
  if (state === 'CONFIRMED') return '本轮已确认'
  return '尚未开始'
}

function statusTagType(status) {
  if (status === 'CONFIRMED') return 'success'
  if (status === 'ACTIVE') return 'warning'
  if (status === 'MISSED') return 'danger'
  return 'info'
}

function confirmedViaLabel(via) {
  if (via === 'WECHAT') return '微信 / 企业微信免登录'
  if (via === 'LOGIN') return '后台登录'
  return via || '-'
}

function deliveryStatusLabel(status) {
  if (status === 'SUCCESS') return '发送成功'
  if (status === 'FAILED') return '发送失败'
  if (status === 'SENDING') return '发送中'
  if (status === 'CANCELLED') return '已取消'
  return '待发送'
}

function deliveryStatusType(status) {
  if (status === 'SUCCESS') return 'success'
  if (status === 'FAILED') return 'danger'
  if (status === 'SENDING') return 'warning'
  return 'info'
}

function ackStatusLabel(row) {
  if (row.ackState === 'CONFIRMED') return '已确认'
  if (row.ackState === 'SUPERSEDED') return '已被替代'
  if (row.status === 'CANCELLED') return '已取消'
  if (row.status === 'SUCCESS') return '待确认'
  return '-'
}

function ackStatusType(row) {
  if (row.ackState === 'CONFIRMED') return 'success'
  if (row.ackState === 'SUPERSEDED' || row.status === 'CANCELLED') return 'info'
  if (row.status === 'SUCCESS') return 'warning'
  return 'info'
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function defaultFirstSendAt() {
  const date = new Date(Date.now() + 5 * 60000)
  date.setSeconds(0, 0)
  date.setMinutes(date.getMinutes() + ((5 - date.getMinutes() % 5) % 5))
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`
}

function canEdit(row) {
  return row && row.status === 'ACTIVE' && ['DAILY', 'WEEKDAYS', 'WORKDAYS', 'WEEKLY'].includes(row.scheduleType)
}

function openCreate() {
  editing.value = false
  editingId.value = null
  testing.value = false
  form.channelId = undefined
  form.title = ''
  form.detail = ''
  form.scheduleType = 'DAILY'
  form.scheduleTime = '09:00'
  form.weekdayValues = []
  form.firstSendAt = defaultFirstSendAt()
  form.intervalMinutes = 5
  createOpen.value = true
  loadChannelOptions()
  nextTick(() => {
    if (formRef.value) {
      formRef.value.clearValidate()
    }
  })
}

function openEdit(row) {
  getReminder(row.reminderId).then(response => {
    const reminder = response.data && response.data.reminder
    if (!reminder || !canEdit(reminder)) {
      proxy.$modal.msgWarning('只有进行中的非一次性提醒可以编辑')
      getList()
      return
    }
    editing.value = true
    editingId.value = reminder.reminderId
    testing.value = false
    form.channelId = reminder.channelId
    form.title = reminder.title || ''
    form.detail = reminder.detail || ''
    form.scheduleType = reminder.scheduleType
    form.scheduleTime = reminder.scheduleTime || '09:00'
    form.weekdayValues = weekdayOptions.filter(day => ((reminder.scheduleDays || 0) & day.value) !== 0).map(day => day.value)
    form.firstSendAt = defaultFirstSendAt()
    form.intervalMinutes = reminder.intervalMinutes || 5
    createOpen.value = true
    loadChannelOptions()
    nextTick(() => {
      if (formRef.value) formRef.value.clearValidate()
    })
  }).catch(() => {})
}

function resetCreateForm() {
  if (formRef.value) {
    formRef.value.resetFields()
  }
  editing.value = false
  editingId.value = null
  testing.value = false
}

async function submitCreate() {
  if (!formRef.value || submitting.value) {
    return
  }
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) {
    return
  }
  submitting.value = true
  try {
    const payload = {
      channelId: form.channelId,
      title: form.title.trim(),
      detail: form.detail,
      scheduleType: form.scheduleType,
      intervalMinutes: form.intervalMinutes
    }
    if (form.scheduleType === 'ONCE') {
      payload.firstSendAt = form.firstSendAt
    } else {
      payload.scheduleTime = form.scheduleTime
      if (form.scheduleType === 'WEEKLY') payload.scheduleDays = form.weekdayValues.reduce((sum, day) => sum + day, 0)
    }
    if (editing.value) {
      await updateReminder(editingId.value, payload)
      proxy.$modal.msgSuccess('提醒已更新，后续催办及未来计划已按新配置生效')
    } else {
      await addReminder(payload)
      proxy.$modal.msgSuccess('定时提醒已创建')
    }
    createOpen.value = false
    handleQuery()
    if (editing.value && detailOpen.value && editingId.value) showDetail({ reminderId: editingId.value })
  } catch (error) {
    // 统一请求器已展示服务端错误；保留表单内容便于修正
  } finally {
    submitting.value = false
  }
}

async function handleTestSend() {
  if (testing.value || submitting.value) return
  const title = form.title.trim()
  const detail = form.detail
  if (!form.channelId) {
    proxy.$modal.msgWarning('请先选择通知渠道')
    return
  }
  if (!title) {
    proxy.$modal.msgWarning('请填写提醒标题后再测试')
    return
  }
  if (!String(detail || '').trim()) {
    proxy.$modal.msgWarning('请填写提醒内容后再测试')
    return
  }
  testing.value = true
  try {
    const response = await sendReminderTest({ channelId: form.channelId, title, detail })
    const result = response.data || {}
    if (result.success) {
      proxy.$modal.msgSuccess(result.message || '测试消息已发送，请在微信中打开只读预览')
    } else {
      proxy.$modal.msgError(result.message || '测试发送失败，请检查渠道配置')
    }
  } catch (error) {
    // 统一请求器已提示错误
  } finally {
    testing.value = false
  }
}

function showDetail(row) {
  detailOpen.value = true
  detailLoading.value = true
  currentDetail.value = null
  detailHtml.value = ''
  getReminder(row.reminderId).then(response => {
    currentDetail.value = response.data || null
    const reminder = currentDetail.value && currentDetail.value.reminder
    if (reminder) {
      try {
        detailHtml.value = renderNotificationMarkdown(reminder.detail || '')
      } catch (error) {
        detailHtml.value = ''
        proxy.$modal.msgError('提醒正文渲染失败，请稍后重试')
      }
    }
  }).catch(() => {
    currentDetail.value = null
    detailHtml.value = ''
  }).finally(() => {
    detailLoading.value = false
  })
}

function clearDetail() {
  currentDetail.value = null
  detailHtml.value = ''
}

function handleCancel(row) {
  proxy.$modal.confirm('取消会停止整条提醒的所有后续计划与当前催办，已发出的消息不会撤回；记录保留且不能恢复。是否继续？').then(() => {
    return cancelReminder(row.reminderId)
  }).then(() => {
    proxy.$modal.msgSuccess('提醒已取消')
    getList()
    if (detailOpen.value) {
      showDetail(row)
    }
  }).catch(() => {})
}

getList()
loadChannelOptions()
</script>

<style scoped>
.mb16 {
  margin-bottom: 16px;
}

.config-tip {
  line-height: 1.7;
}

.form-tip {
  width: 100%;
  margin-top: 6px;
  color: #909399;
  font-size: 12px;
  line-height: 1.65;
}

.full-line {
  clear: both;
}

.interval-unit {
  margin-left: 10px;
  color: #606266;
}

.reminder-detail {
  min-height: 180px;
}

.detail-markdown {
  max-height: 360px;
  overflow: auto;
  padding: 12px 16px;
  border-radius: 8px;
  border: 1px solid #ebeef5;
  background: #fafafa;
  line-height: 1.75;
  word-break: break-word;
}

.detail-markdown :deep(pre) {
  padding: 12px;
  border-radius: 6px;
  background: #f5f7fa;
  white-space: pre-wrap;
}

.detail-markdown :deep(a) {
  color: #337ecc;
}

.detail-footnote {
  margin: 14px 0 0;
  color: #909399;
  font-size: 12px;
  line-height: 1.7;
}
</style>
