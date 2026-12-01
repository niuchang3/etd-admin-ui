<template>
  <div class="compliance-page">
    <a-card :bordered="false" class="header-card">
      <div class="header-row">
        <div>
          <h2 class="page-title">官方政策与 SDK 文档变更巡检</h2>
          <div class="sub-info">
            每日凌晨 04:00 自动抓取官方政策页并对比正文 SHA-256 Hash，支持一键即时巡检
          </div>
        </div>
        <a-button type="primary" :loading="checking" @click="handleCheck">
          立即巡检全部官方源
        </a-button>
      </div>
    </a-card>

    <a-card :bordered="false">
      <div class="toolbar">
        <a-radio-group v-model:value="platformFilter" size="small" button-style="solid">
          <a-radio-button value="all">全部平台 ({{ policySources.length }})</a-radio-button>
          <a-radio-button v-for="plat in platformOptions" :key="plat" :value="plat">{{ plat }}</a-radio-button>
        </a-radio-group>
        <a-input-search
          v-model:value="keyword"
          placeholder="检索监控源编码或官方 URL..."
          allow-clear
          size="small"
          style="width: 260px"
        />
      </div>
      <a-table
        :loading="loading"
        :data-source="filteredSources"
        :columns="columns"
        row-key="id"
        size="small"
        :pagination="false"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'platform'">
            <a-tag color="geekblue">{{ record.platform }}</a-tag>
          </template>
          <template v-else-if="column.key === 'sourceUrl'">
            <a :href="record.sourceUrl" target="_blank" rel="noopener noreferrer">{{ record.sourceUrl }}</a>
          </template>
          <template v-else-if="column.key === 'lastContentHash'">
            <code>{{ record.lastContentHash ? record.lastContentHash.slice(0, 14) + '...' : '未初始化' }}</code>
          </template>
        </template>
      </a-table>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { getCompliancePolicySources, triggerPolicySourcesCheck } from '@/apis/compliance'
import type { PolicySourceItem } from '@/apis/compliance/type'

const loading = ref(false)
const checking = ref(false)
const policySources = ref<PolicySourceItem[]>([])
const platformFilter = ref('all')
const keyword = ref('')

const platformOptions = computed(() => {
  const set = new Set<string>()
  for (const item of policySources.value) {
    if (item.platform) set.add(item.platform)
  }
  return Array.from(set)
})

const filteredSources = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return policySources.value.filter((item) => {
    if (platformFilter.value !== 'all' && item.platform !== platformFilter.value) return false
    if (!kw) return true
    return (
      item.sourceCode.toLowerCase().includes(kw) ||
      item.sourceUrl.toLowerCase().includes(kw) ||
      item.platform.toLowerCase().includes(kw)
    )
  })
})

const columns = [
  { title: '平台', key: 'platform', width: 110 },
  { title: '监控源编码', dataIndex: 'sourceCode', key: 'sourceCode', width: 210 },
  { title: '官方 URL', key: 'sourceUrl' },
  { title: '正文 SHA-256', key: 'lastContentHash', width: 150 },
  { title: '上次巡检时间', dataIndex: 'lastCheckedAt', key: 'lastCheckedAt', width: 180 },
  { title: '最近变更时间', dataIndex: 'lastChangedAt', key: 'lastChangedAt', width: 180 },
]

const loadSources = async () => {
  loading.value = true
  try {
    const res = await getCompliancePolicySources()
    policySources.value = res.data || []
  } finally {
    loading.value = false
  }
}

const handleCheck = async () => {
  checking.value = true
  try {
    const res = await triggerPolicySourcesCheck()
    const items = res.data || []
    const changed = items.filter((i) => i.changed).length
    const failed = items.filter((i) => i.errorMessage).length
    message.success(`巡检完成：共 ${items.length} 个官方源，发现变更 ${changed} 个，异常 ${failed} 个`)
    await loadSources()
  } catch (err: any) {
    message.error(err?.message || '巡检失败')
  } finally {
    checking.value = false
  }
}

onMounted(() => {
  loadSources()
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
