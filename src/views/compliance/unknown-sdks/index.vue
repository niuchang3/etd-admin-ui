<template>
  <div class="compliance-page">
    <a-card :bordered="false" class="header-card">
      <div class="header-row">
        <div>
          <h2 class="page-title">未知 SDK 需求池</h2>
          <div class="sub-info">
            自动汇总扫描中未命中内置目录的高频第三方依赖（按出现次数倒序），用于需求驱动扩充 SDK 指纹库
          </div>
        </div>
        <a-button :loading="loading" @click="loadUnknown">刷新统计</a-button>
      </div>
    </a-card>

    <a-card :bordered="false">
      <div class="toolbar">
        <a-radio-group v-model:value="platformFilter" size="small" button-style="solid">
          <a-radio-button value="all">全部平台 ({{ unknownList.length }})</a-radio-button>
          <a-radio-button value="ios">iOS</a-radio-button>
          <a-radio-button value="android">Android</a-radio-button>
        </a-radio-group>
        <a-input-search
          v-model:value="keyword"
          placeholder="检索未命中 SDK 标识..."
          allow-clear
          size="small"
          style="width: 260px"
        />
      </div>
      <a-table
        :loading="loading"
        :data-source="filteredUnknownList"
        :columns="columns"
        row-key="id"
        size="small"
        :pagination="{ pageSize: 20 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'platform'">
            <a-tag :color="record.platform === 'ios' ? 'purple' : 'green'">{{ record.platform }}</a-tag>
          </template>
          <template v-else-if="column.key === 'hitCount'">
            <a-tag color="blue">{{ record.hitCount }} 次</a-tag>
          </template>
        </template>
      </a-table>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getUnknownSdkStats } from '@/apis/compliance'
import type { UnknownSdkStatItem } from '@/apis/compliance/type'

const loading = ref(false)
const unknownList = ref<UnknownSdkStatItem[]>([])
const platformFilter = ref<'all' | 'ios' | 'android'>('all')
const keyword = ref('')

const filteredUnknownList = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return unknownList.value.filter((item) => {
    if (platformFilter.value !== 'all' && item.platform.toLowerCase() !== platformFilter.value) return false
    if (!kw) return true
    return item.rawIdentifier.toLowerCase().includes(kw)
  })
})

const columns = [
  { title: '来源平台', key: 'platform', width: 110 },
  { title: '原始未命中标识', dataIndex: 'rawIdentifier', key: 'rawIdentifier' },
  { title: '累计出现次数', key: 'hitCount', width: 130 },
  { title: '最近发现时间', dataIndex: 'lastSeenAt', key: 'lastSeenAt', width: 190 },
]

const loadUnknown = async () => {
  loading.value = true
  try {
    const res = await getUnknownSdkStats(100)
    unknownList.value = res.data || []
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadUnknown()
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
