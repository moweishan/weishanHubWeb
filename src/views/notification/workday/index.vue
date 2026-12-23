<template>
  <div class="app-container">
    <el-alert type="info" :closable="false" show-icon class="mb16">
      <template #title>法定工作日历</template>
      <div class="config-tip">
        内置国务院办公厅公布的 2026、2027 年安排：仅列出落在工作日的法定节假日和调休上班的周末，其余日期默认周一至周五上班。
        标记为节假日则跳过，标记为调休上班日则照常提醒。修改后立即重算进行中的法定工作日提醒下一次未来触发，不撤回已发通知或已开始的确认轮次。
      </div>
    </el-alert>

    <el-form :inline="true" @submit.prevent>
      <el-form-item label="年份">
        <el-input-number v-model="year" :min="2000" :max="2100" :step="1" step-strictly controls-position="right" @change="getList" />
      </el-form-item>
      <el-form-item>
        <el-button type="primary" icon="Search" @click="getList">查询</el-button>
      </el-form-item>
    </el-form>

    <el-row :gutter="10" class="mb8">
      <el-col :span="1.5">
        <el-button type="primary" plain icon="Plus" @click="openAdd" v-hasPermi="['notification:workday:edit']">新增例外日期</el-button>
      </el-col>
      <div class="year-summary">当前年份：{{ year }}，共 {{ list.length }} 条例外</div>
    </el-row>

    <el-table v-loading="loading" :data="list" empty-text="该年份没有例外，默认周一至周五上班">
      <el-table-column label="日期" prop="workDate" width="125" />
      <el-table-column label="星期" width="80" align="center">
        <template #default="scope">{{ weekdayLabel(scope.row.workDate) }}</template>
      </el-table-column>
      <el-table-column label="类型" align="center" width="120">
        <template #default="scope">
          <el-tag size="small" :type="scope.row.dayType === 'WORKDAY' ? 'success' : 'danger'">
            {{ scope.row.dayType === 'WORKDAY' ? '调休上班日' : '法定节假日' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="名称" prop="label" min-width="150" show-overflow-tooltip />
      <el-table-column label="来源" align="center" width="90">
        <template #default="scope">{{ scope.row.source === 'BUILTIN' ? '内置' : '后台维护' }}</template>
      </el-table-column>
      <el-table-column label="最近维护" prop="updateBy" width="110" show-overflow-tooltip />
      <el-table-column label="维护时间" align="center" width="165">
        <template #default="scope">{{ formatDate(scope.row.updateTime) }}</template>
      </el-table-column>
      <el-table-column label="操作" align="center" width="150" fixed="right">
        <template #default="scope">
          <el-button link type="primary" icon="Edit" @click="openEdit(scope.row)" v-hasPermi="['notification:workday:edit']">编辑</el-button>
          <el-button link type="danger" icon="Delete" @click="handleDelete(scope.row)" v-hasPermi="['notification:workday:edit']">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog :title="editing ? '编辑工作日例外' : '新增工作日例外'" v-model="open" width="540px" append-to-body :close-on-click-modal="false" @closed="resetForm">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="88px">
        <el-form-item label="日期" prop="workDate">
          <el-date-picker v-model="form.workDate" type="date" value-format="YYYY-MM-DD" format="YYYY-MM-DD" :disabled="editing" :clearable="false" placeholder="选择公历日期" style="width: 100%" @change="dateChanged" />
          <div class="form-tip">日期唯一。删除内置条目后该日恢复默认周一至周五规则。</div>
        </el-form-item>
        <el-form-item label="日期类型" prop="dayType">
          <el-radio-group v-model="form.dayType">
            <el-radio value="HOLIDAY" border>法定节假日（不提醒）</el-radio>
            <el-radio value="WORKDAY" border>调休上班日（照常提醒）</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="名称" prop="label">
          <el-input v-model="form.label" maxlength="100" show-word-limit placeholder="例如：国庆节、国庆节调休上班" />
        </el-form-item>
        <el-alert type="warning" :closable="false" show-icon title="保存即影响未来计划">
          <template #default>会重算进行中的法定工作日提醒下一次未来触发，不撤回已发送的通知和当前已开始的确认轮次。</template>
        </el-alert>
      </el-form>
      <template #footer>
        <el-button @click="open = false">取 消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">保 存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { getCurrentInstance, reactive, ref } from 'vue'
import { addWorkday, delWorkday, listWorkday, updateWorkday } from '@/api/notification/workday'

defineOptions({ name: 'NotificationWorkday' })
const { proxy } = getCurrentInstance()
const year = ref(new Date().getFullYear())
const list = ref([])
const loading = ref(false)
const open = ref(false)
const editing = ref(false)
const submitting = ref(false)
const formRef = ref(null)
const form = reactive({ workDate: '', dayType: 'HOLIDAY', label: '' })
const rules = {
  workDate: [{ required: true, message: '请选择日期', trigger: 'change' }],
  dayType: [{ required: true, message: '请选择日期类型', trigger: 'change' }],
  label: [{ max: 100, message: '名称不能超过 100 个字符', trigger: 'blur' }]
}
const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function getList() {
  if (!year.value) return
  loading.value = true
  listWorkday(year.value).then(response => {
    list.value = response.data || []
  }).catch(() => {}).finally(() => { loading.value = false })
}

function formatDate(value) {
  return value ? proxy.parseTime(value) : '-'
}

function weekdayLabel(value) {
  const date = new Date(String(value).replace(/-/g, '/') + ' 00:00:00')
  return Number.isNaN(date.getTime()) ? '-' : weekdays[date.getDay()]
}

function dateChanged(value) {
  if (value) {
    const y = Number(String(value).slice(0, 4))
    if (y >= 2000 && y <= 2100) year.value = y
  }
}

function openAdd() {
  editing.value = false
  form.workDate = ''
  form.dayType = 'HOLIDAY'
  form.label = ''
  open.value = true
}

function openEdit(row) {
  editing.value = true
  form.workDate = row.workDate
  form.dayType = row.dayType
  form.label = row.label || ''
  open.value = true
}

function resetForm() {
  if (formRef.value) formRef.value.resetFields()
}

async function submit() {
  if (!formRef.value || submitting.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    const payload = { workDate: form.workDate, dayType: form.dayType, label: form.label.trim() }
    if (editing.value) await updateWorkday(payload)
    else await addWorkday(payload)
    proxy.$modal.msgSuccess(editing.value ? '工作日历已更新' : '例外日期已添加')
    open.value = false
    getList()
  } catch (error) {
    // 统一请求器已提示错误
  } finally {
    submitting.value = false
  }
}

function handleDelete(row) {
  proxy.$modal.confirm(`删除 ${row.workDate} 的例外设置？该日将按默认周一至周五规则计算，并立即重算未来提醒。`).then(() => {
    return delWorkday(row.workDate)
  }).then(() => {
    proxy.$modal.msgSuccess('例外日期已删除')
    getList()
  }).catch(() => {})
}

getList()
</script>

<style scoped>
.mb16 { margin-bottom: 16px; }
.config-tip { line-height: 1.75; }
.year-summary { float: right; color: #909399; font-size: 13px; line-height: 32px; }
.form-tip { width: 100%; margin-top: 6px; color: #909399; font-size: 12px; line-height: 1.65; }
</style>
