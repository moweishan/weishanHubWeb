<template>
  <section class="reminder-confirm" aria-live="polite">
    <template v-if="reminder.status === 'ACTIVE'">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="这是一条需要确认的重复提醒"
        :description="repeatDescription"
      />
      <el-button
        class="reminder-confirm__button"
        type="primary"
        size="large"
        :loading="submitting"
        :disabled="submitting"
        @click="handleConfirm"
      >
        确认已知悉，停止本轮催办
      </el-button>
      <p class="reminder-confirm__hint">点击确认即表示你已知悉；确认只停止本轮催办。每天、工作日等重复计划仍会在下一次计划时间提醒。</p>
    </template>

    <el-alert
      v-else-if="reminder.status === 'CONFIRMED'"
      type="success"
      :closable="false"
      show-icon
      title="本轮已确认，催办已停止"
      :description="confirmedDescription"
    />

    <el-alert
      v-else-if="reminder.status === 'CANCELLED'"
      type="info"
      :closable="false"
      show-icon
      title="提醒已取消"
      description="创建者或管理员已取消该提醒，不会继续发送，无需确认。"
    />

    <el-alert
      v-else-if="reminder.status === 'SUPERSEDED'"
      type="warning"
      :closable="false"
      show-icon
      title="本次提醒已被新一轮替代"
      description="这条通知尚未确认，下一计划时间已经到来并开始了新一轮；本页只读，请打开最新收到的提醒确认。"
    />

    <el-alert
      v-else
      type="info"
      :closable="false"
      show-icon
      title="提醒状态已更新"
      description="当前提醒不可再确认，请返回通知查看最新状态。"
    />
  </section>
</template>

<script setup>
import { computed, getCurrentInstance, ref } from 'vue'
import { confirmNotificationReminder } from '@/api/notification/public'

defineOptions({ name: 'NotificationReminderConfirm' })

const props = defineProps({
  token: { type: String, required: true },
  reminder: { type: Object, required: true }
})
const emit = defineEmits(['updated', 'access-error'])
const { proxy } = getCurrentInstance()
const submitting = ref(false)

const repeatDescription = computed(() => {
  const minutes = Number(props.reminder.intervalMinutes) || 0
  return minutes > 0
    ? `尚未确认时将每 ${minutes} 分钟再次提醒，直到本轮被确认、被下一计划替代或整条取消。`
    : '尚未确认时将继续提醒，直到本轮被确认、被下一计划替代或整条取消。'
})

const confirmedDescription = computed(() => {
  return props.reminder.confirmedAt
    ? `确认时间：${proxy.parseTime(props.reminder.confirmedAt)}。本轮催办已停止，本页仅供查看。`
    : '本轮催办已停止，本页仅供查看。'
})

async function handleConfirm() {
  if (submitting.value) {
    return
  }
  submitting.value = true
  try {
    const response = await confirmNotificationReminder(props.token)
    emit('updated', response.data || null)
  } catch (error) {
    const code = error && typeof error === 'object' ? error.code : null
    if (code === 401 || code === 403) {
      emit('access-error')
    } else if (code === 409) {
      proxy.$modal.msgWarning((error && error.msg) || '提醒状态已变化，请刷新后查看')
      emit('access-error')
    } else {
      proxy.$modal.msgError((error && error.msg) || '确认失败，请稍后重试')
    }
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.reminder-confirm {
  margin-top: 26px;
  padding-top: 22px;
  border-top: 1px solid #ebeef5;
}

.reminder-confirm__button {
  width: 100%;
  min-height: 48px;
  margin-top: 18px;
  font-size: 16px;
  font-weight: 600;
}

.reminder-confirm__hint {
  margin: 12px 0 0;
  color: #909399;
  font-size: 13px;
  line-height: 1.7;
  text-align: center;
}
</style>
