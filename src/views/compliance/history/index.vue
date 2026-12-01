<template>
  <div class="compliance-page">
    <a-card :bordered="false" class="header-card">
      <div class="header-row">
        <div>
          <h2 class="page-title">合规扫描历史与复查趋势</h2>
          <div class="sub-info">查看每次提审体检的合规健康分、风险项变化与所用规则集版本</div>
        </div>
        <a-space>
          <a-input-search
            v-model:value="appIdentifier"
            placeholder="按应用包名 / Bundle ID 筛选..."
            allow-clear
            style="width: 260px"
            @search="loadHistory"
          />
          <a-button :loading="loading" @click="loadHistory">刷新</a-button>
        </a-space>
      </div>
    </a-card>

    <a-card :bordered="false">
      <div class="toolbar">
        <a-space wrap>
          <a-radio-group v-model:value="platformFilter" size="small" button-style="solid">
            <a-radio-button value="all">全部平台 ({{ historyList.length }})</a-radio-button>
            <a-radio-button value="ios">iOS</a-radio-button>
            <a-radio-button value="android">Android</a-radio-button>
          </a-radio-group>
          <a-select v-model:value="riskFilter" size="small" style="width: 130px">
            <a-select-option value="all">全部状态</a-select-option>
            <a-select-option value="blocked">含必拒风险</a-select-option>
            <a-select-option value="clean">无必拒风险</a-select-option>
          </a-select>
        </a-space>
        <a-input-search
          v-model:value="localKeyword"
          placeholder="当前结果内检索包名/版本..."
          allow-clear
          size="small"
          style="width: 240px"
        />
      </div>
      <a-table
        :loading="loading"
        :data-source="filteredHistory"
        :columns="columns"
        row-key="id"
        size="small"
        :pagination="{ pageSize: 20 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'platform'">
            <a-tag :color="record.platform === 'ios' ? 'purple' : 'green'">{{ record.platform }}</a-tag>
          </template>
          <template v-else-if="column.key === 'complianceScore'">
            <a-tag :color="record.complianceScore >= 80 ? 'green' : record.complianceScore >= 50 ? 'orange' : 'red'">
              {{ record.complianceScore }} 分
            </a-tag>
          </template>
          <template v-else-if="column.key === 'blockerCount'">
            <a-tag :color="record.blockerCount > 0 ? 'red' : 'green'">{{ record.blockerCount }}</a-tag>
          </template>
        </template>
      </a-table>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getComplianceScanHistory } from '@/apis/compliance'
import type { ScanHistoryItem } from '@/apis/compliance/type'

const loading = ref(false)
const appIdentifier = ref('')
const historyList = ref<ScanHistoryItem[]>([])
const platformFilter = ref<'all' | 'ios' | 'android'>('all')
const riskFilter = ref<'all' | 'blocked' | 'clean'>('all')
const localKeyword = ref('')

const filteredHistory = computed(() => {
  const kw = localKeyword.value.trim().toLowerCase()
  return historyList.value.filter((item) => {
    if (platformFilter.value !== 'all' && item.platform.toLowerCase() !== platformFilter.value) return false
    if (riskFilter.value === 'blocked' && item.blockerCount <= 0) return false
    if (riskFilter.value === 'clean' && item.blockerCount > 0) return false
    if (!kw) return true
    return (
      item.appIdentifier.toLowerCase().includes(kw) ||
      (item.appVersion || '').toLowerCase().includes(kw) ||
      item.releaseVersion.toLowerCase().includes(kw)
    )
  })
})

const columns = [
  { title: '平台', key: 'platform', width: 90 },
  { title: '应用包名', dataIndex: 'appIdentifier', key: 'appIdentifier' },
  { title: '版本', dataIndex: 'appVersion', key: 'appVersion', width: 100 },
  { title: '规则版本', dataIndex: 'releaseVersion', key: 'releaseVersion', width: 110 },
  { title: '健康分', key: 'complianceScore', width: 95 },
  { title: '必拒', key: 'blockerCount', width: 75 },
  { title: '警告', dataIndex: 'warningCount', key: 'warningCount', width: 75 },
  { title: '通过', dataIndex: 'passedRuleCount', key: 'passedRuleCount', width: 75 },
  { title: 'SDK 数', dataIndex: 'detectedSdkCount', key: 'detectedSdkCount', width: 85 },
  { title: '扫描时间', dataIndex: 'scannedAt', key: 'scannedAt', width: 180 },
]

const loadHistory = async () => {
  loading.value = true
  try {
    const res = await getComplianceScanHistory(appIdentifier.value.trim() || undefined, 100)
    historyList.value = res.data || []
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadHistory()
})
</script>

<style scoped>
.compliance-page {
  padding: 16px;
}
.header-card {
  margin-bottom: 16px;
}
.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
.page-title {
  margin: 0 0 4px;
  font-size: 18px;
}
.sub-info {
  font-size: 13px;
  color: #555;
}
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}
</style>
