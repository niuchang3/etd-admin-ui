<template>
  <div class="compliance-page">
    <a-card :bordered="false" class="header-card">
      <div class="header-row">
        <div>
          <h2 class="page-title">检测项与场景目录</h2>
          <div class="sub-info" v-if="catalog">
            规则版本：<a-tag color="blue">{{ catalog.releaseVersion }}</a-tag>
            全部规则：<b>{{ catalog.totalRuleCount }}</b> 条 ｜ iOS 适用：<b>{{ catalog.iosApplicableCount }}</b> ｜ Android 适用：<b>{{ catalog.androidApplicableCount }}</b>
          </div>
        </div>
        <a-space>
          <a-radio-group v-model:value="locale" button-style="solid" size="small" @change="loadCatalog">
            <a-radio-button value="zh">中文</a-radio-button>
            <a-radio-button value="en">English</a-radio-button>
          </a-radio-group>
          <a-button :loading="reloading" @click="handleReload">热刷新规则</a-button>
        </a-space>
      </div>
    </a-card>

    <a-card :bordered="false" class="section-card">
      <div class="toolbar">
        <a-space wrap>
          <a-radio-group v-model:value="platformFilter" size="small" button-style="solid" @change="loadCatalog">
            <a-radio-button value="all">全部平台 ({{ catalog?.totalRuleCount || 0 }})</a-radio-button>
            <a-radio-button value="ios">iOS 适用 ({{ catalog?.iosApplicableCount || 0 }})</a-radio-button>
            <a-radio-button value="android">Android 适用 ({{ catalog?.androidApplicableCount || 0 }})</a-radio-button>
            <a-radio-button value="ios_only">仅 iOS ({{ catalog?.iosOnlyCount || 0 }})</a-radio-button>
            <a-radio-button value="android_only">仅 Android ({{ catalog?.androidOnlyCount || 0 }})</a-radio-button>
            <a-radio-button value="both">双端通用 ({{ catalog?.bothPlatformCount || 0 }})</a-radio-button>
          </a-radio-group>
          <a-select v-model:value="severityFilter" size="small" style="width: 110px">
            <a-select-option value="all">全部级别</a-select-option>
            <a-select-option value="BLOCKER">必拒风险</a-select-option>
            <a-select-option value="WARNING">高危警告</a-select-option>
            <a-select-option value="INFO">提示</a-select-option>
          </a-select>
          <a-select v-model:value="marketFilter" size="small" style="width: 120px">
            <a-select-option value="all">全部市场</a-select-option>
            <a-select-option value="GLOBAL">全球 (GLOBAL)</a-select-option>
            <a-select-option value="US">美国 (US)</a-select-option>
            <a-select-option value="EEA">欧盟 (EEA)</a-select-option>
            <a-select-option value="UK">英国 (UK)</a-select-option>
            <a-select-option value="CH">瑞士 (CH)</a-select-option>
            <a-select-option value="CA">加拿大 (CA)</a-select-option>
            <a-select-option value="AU">澳大利亚 (AU)</a-select-option>
            <a-select-option value="JP">日本 (JP)</a-select-option>
            <a-select-option value="KR">韩国 (KR)</a-select-option>
            <a-select-option value="BR">巴西 (BR)</a-select-option>
            <a-select-option value="IN">印度 (IN)</a-select-option>
            <a-select-option value="SA">沙特 (SA)</a-select-option>
            <a-select-option value="AE">阿联酋 (AE)</a-select-option>
          </a-select>
        </a-space>
        <a-input-search
          v-model:value="keyword"
          placeholder="搜索规则标题、编码或条款..."
          allow-clear
          size="small"
          style="width: 260px"
        />
      </div>

      <a-row :gutter="[12, 12]" class="category-cards" v-if="filteredGroups.length">
        <a-col v-for="group in filteredGroups" :key="group.categoryCode" :xs="24" :md="12" :xl="8">
          <div
            class="category-summary-card"
            :class="{ active: expandedKeys.length === 1 && expandedKeys[0] === group.categoryCode }"
            @click="focusCategory(group.categoryCode)"
          >
            <div class="cat-header">
              <span class="cat-name">{{ group.name }}</span>
              <a-space size="small">
                <a-tag color="blue">{{ group.rules.length }} 项</a-tag>
                <a-tag v-if="group.blockerCount > 0" color="red">必拒 {{ group.blockerCount }}</a-tag>
              </a-space>
            </div>
            <p class="cat-desc">{{ group.description }}</p>
          </div>
        </a-col>
      </a-row>

      <a-spin :spinning="loading">
        <a-empty v-if="!filteredGroups.length" description="当前筛选条件下无匹配检测项" />
        <a-collapse v-else v-model:activeKey="expandedKeys" class="catalog-collapse">
          <a-collapse-panel v-for="group in filteredGroups" :key="group.categoryCode">
            <template #header>
              <a-space wrap>
                <b>{{ group.name }}</b>
                <span class="group-desc">{{ group.description }}</span>
                <a-tag color="blue">共 {{ group.rules.length }} 项</a-tag>
                <a-tag v-if="group.blockerCount > 0" color="red">必拒 {{ group.blockerCount }}</a-tag>
              </a-space>
            </template>
            <a-table
              :data-source="group.rules"
              :columns="columns"
              row-key="ruleCode"
              size="small"
              :pagination="false"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'platform'">
                  <a-tag :color="record.platform === 'ios' ? 'purple' : record.platform === 'android' ? 'green' : 'geekblue'">
                    {{ formatPlatform(record.platform) }}
                  </a-tag>
                </template>
                <template v-else-if="column.key === 'severity'">
                  <a-tag :color="record.severity === 'BLOCKER' ? 'red' : record.severity === 'WARNING' ? 'orange' : 'blue'">
                    {{ formatSeverity(record.severity) }}
                  </a-tag>
                </template>
                <template v-else-if="column.key === 'targetMarkets'">
                  <a-tag v-for="m in record.targetMarkets" :key="m">{{ m }}</a-tag>
                </template>
                <template v-else-if="column.key === 'officialDocUrl'">
                  <a v-if="record.officialDocUrl" :href="record.officialDocUrl" target="_blank" rel="noopener noreferrer">
                    官方出处 ↗
                  </a>
                  <span v-else>-</span>
                </template>
              </template>
            </a-table>
          </a-collapse-panel>
        </a-collapse>
      </a-spin>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { getComplianceCatalog, reloadComplianceEngine } from '@/apis/compliance'
import type { ComplianceCatalogVO, RuleCategoryGroupVO } from '@/apis/compliance/type'

const route = useRoute()
const locale = ref<'zh' | 'en'>('zh')
const platformFilter = ref<string>('all')
const severityFilter = ref<string>('all')
const marketFilter = ref<string>('all')
const keyword = ref('')
const loading = ref(false)
const reloading = ref(false)
const catalog = ref<ComplianceCatalogVO | null>(null)
const expandedKeys = ref<string[]>([])

const columns = [
  { title: '适用平台', key: 'platform', width: 120 },
  { title: '级别', key: 'severity', width: 95 },
  { title: '检测项说明', dataIndex: 'title', key: 'title' },
  { title: '适用市场', key: 'targetMarkets', width: 150 },
  { title: '规则编码', dataIndex: 'ruleCode', key: 'ruleCode', width: 230 },
  { title: '官方证据', key: 'officialDocUrl', width: 95 },
]

const filteredGroups = computed<RuleCategoryGroupVO[]>(() => {
  const categories = catalog.value?.categories || []
  const kw = keyword.value.trim().toLowerCase()
  const result: RuleCategoryGroupVO[] = []
  for (const cat of categories) {
    const matched = cat.rules.filter((r) => {
      if (severityFilter.value !== 'all' && r.severity !== severityFilter.value) return false
      if (marketFilter.value !== 'all' && !(r.targetMarkets || []).includes(marketFilter.value)) return false
      if (!kw) return true
      return (
        r.title.toLowerCase().includes(kw) ||
        r.ruleCode.toLowerCase().includes(kw) ||
        (r.guidelineRef || '').toLowerCase().includes(kw)
      )
    })
    if (matched.length > 0) {
      result.push({
        ...cat,
        rules: matched,
        blockerCount: matched.filter((r) => r.severity === 'BLOCKER').length,
      })
    }
  }
  return result
})

const formatPlatform = (p: string) => (p === 'ios' ? 'iOS' : p === 'android' ? 'Android' : 'iOS + Android')
const formatSeverity = (s: string) => (s === 'BLOCKER' ? '必拒风险' : s === 'WARNING' ? '高危警告' : '提示')

const focusCategory = (code: string) => {
  if (expandedKeys.value.length === 1 && expandedKeys.value[0] === code) {
    expandedKeys.value = filteredGroups.value.map((g) => g.categoryCode)
  } else {
    expandedKeys.value = [code]
  }
}

const loadCatalog = async () => {
  loading.value = true
  try {
    const res = await getComplianceCatalog(platformFilter.value, locale.value)
    catalog.value = res.data
    if (expandedKeys.value.length === 0) {
      expandedKeys.value = (res.data?.categories || []).map((c) => c.categoryCode)
    }
  } finally {
    loading.value = false
  }
}

const handleReload = async () => {
  reloading.value = true
  try {
    const res = await reloadComplianceEngine()
    message.success(`规则快照已热刷新至版本 ${res.data.releaseVersion}`)
    await loadCatalog()
  } finally {
    reloading.value = false
  }
}

onMounted(async () => {
  const qPlatform = typeof route.query.platform === 'string' ? route.query.platform : 'all'
  const qCategory = typeof route.query.category === 'string' ? route.query.category : ''
  platformFilter.value = qPlatform
  await loadCatalog()
  if (qCategory) {
    expandedKeys.value = [qCategory]
  }
})
</script>

<style scoped>
.compliance-page {
  padding: 16px;
}
.header-card,
.section-card {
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
  margin-bottom: 16px;
}
.category-cards {
  margin-bottom: 16px;
}
.category-summary-card {
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  padding: 12px 14px;
  background: #fafafa;
  cursor: pointer;
  height: 100%;
  transition: all 0.2s;
}
.category-summary-card:hover,
.category-summary-card.active {
  border-color: #1677ff;
  background: #f0f7ff;
}
.cat-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.cat-name {
  font-size: 14px;
  font-weight: 600;
}
.cat-desc {
  margin: 0;
  font-size: 12px;
  color: #8c8c8c;
  line-height: 1.5;
}
.catalog-collapse {
  background: #fff;
}
.group-desc {
  font-size: 12px;
  color: #8c8c8c;
  font-weight: 400;
}
</style>
