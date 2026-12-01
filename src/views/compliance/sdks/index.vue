<template>
  <div class="compliance-page">
    <a-card :bordered="false" class="header-card">
      <div class="header-row">
        <div>
          <h2 class="page-title">第三方 SDK 指纹目录</h2>
          <div class="sub-info">
            已收录 <b>{{ sdkList.length }}</b> 个主流出海 SDK，覆盖广告变现、三方支付、官方内购、认证 CMP、社交登录与 AI 大模型
          </div>
        </div>
        <a-button :loading="loading" @click="loadSdks">刷新目录</a-button>
      </div>
    </a-card>

    <a-card :bordered="false">
      <div class="toolbar">
        <a-radio-group v-model:value="categoryFilter" size="small" button-style="solid">
          <a-radio-button value="all">全部 ({{ sdkList.length }})</a-radio-button>
          <a-radio-button v-for="cat in categoryStats" :key="cat.key" :value="cat.key">
            {{ cat.label }} ({{ cat.count }})
          </a-radio-button>
        </a-radio-group>
        <a-input-search
          v-model:value="keyword"
          placeholder="搜索 SDK 名称或编码..."
          allow-clear
          size="small"
          style="width: 240px"
        />
      </div>

      <a-table
        :loading="loading"
        :data-source="filteredSdks"
        :columns="columns"
        row-key="sdkCode"
        size="small"
        :pagination="{ pageSize: 20 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'sdkCategory'">
            <a-tag color="geekblue">{{ formatCategory(record.sdkCategory) }}</a-tag>
          </template>
          <template v-else-if="column.key === 'minCompliantVersion'">
            <a-space wrap size="small">
              <a-tag v-if="record.minCompliantVersion?.ios" color="purple">
                iOS ≥ {{ record.minCompliantVersion.ios }}
              </a-tag>
              <a-tag v-if="record.minCompliantVersion?.android" color="green">
                Android ≥ {{ record.minCompliantVersion.android }}
              </a-tag>
              <span v-if="!record.minCompliantVersion?.ios && !record.minCompliantVersion?.android">-</span>
            </a-space>
          </template>
          <template v-else-if="column.key === 'links'">
            <a-space>
              <a v-if="record.officialDocUrl" :href="record.officialDocUrl" target="_blank" rel="noopener noreferrer">官方文档</a>
              <a v-if="record.dataSafetyDocUrl" :href="record.dataSafetyDocUrl" target="_blank" rel="noopener noreferrer">Data Safety</a>
              <a v-if="record.sourceRepoUrl" :href="record.sourceRepoUrl" target="_blank" rel="noopener noreferrer">GitHub</a>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getComplianceSdks } from '@/apis/compliance'
import type { SdkCatalogItem } from '@/apis/compliance/type'

const loading = ref(false)
const sdkList = ref<SdkCatalogItem[]>([])
const categoryFilter = ref('all')
const keyword = ref('')

const columns = [
  { title: 'SDK 编码', dataIndex: 'sdkCode', key: 'sdkCode', width: 190 },
  { title: 'SDK 名称', dataIndex: 'sdkName', key: 'sdkName' },
  { title: '分类', key: 'sdkCategory', width: 110 },
  { title: '最低合规版本', key: 'minCompliantVersion', width: 220 },
  { title: 'app-ads.txt 域名', dataIndex: 'appAdsTxtDomain', key: 'appAdsTxtDomain', width: 170 },
  { title: '官方核对来源', key: 'links', width: 200 },
]

const formatCategory = (category: string) => {
  const map: Record<string, string> = {
    AD_NETWORK: '广告变现',
    CMP: '欧盟同意弹窗',
    ANALYTICS: '数据统计',
    CRASH: '崩溃监控',
    OFFICIAL_IAP: '官方内购',
    THIRD_PARTY_PAYMENT: '三方支付',
    SOCIAL_LOGIN: '社交登录',
    MMP: '买量归因',
    AI_PROVIDER: 'AI 大模型',
    BACKEND: '后端服务',
  }
  return map[category] || category
}

const categoryStats = computed(() => {
  const counts = new Map<string, number>()
  for (const sdk of sdkList.value) {
    counts.set(sdk.sdkCategory, (counts.get(sdk.sdkCategory) || 0) + 1)
  }
  return Array.from(counts.entries()).map(([key, count]) => ({
    key,
    label: formatCategory(key),
    count,
  }))
})

const filteredSdks = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return sdkList.value.filter((sdk) => {
    if (categoryFilter.value !== 'all' && sdk.sdkCategory !== categoryFilter.value) return false
    if (!kw) return true
    return (
      sdk.sdkName.toLowerCase().includes(kw) ||
      sdk.sdkCode.toLowerCase().includes(kw) ||
      (sdk.appAdsTxtDomain || '').toLowerCase().includes(kw)
    )
  })
})

const loadSdks = async () => {
  loading.value = true
  try {
    const res = await getComplianceSdks()
    sdkList.value = res.data || []
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadSdks()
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
