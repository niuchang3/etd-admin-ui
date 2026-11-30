<template>
  <div class="compliance-workbench">
    <a-card :bordered="false" class="header-card">
      <div class="header-row">
        <div>
          <h2 class="page-title">合规扫描发动机测试台</h2>
          <div class="sub-info" v-if="engineStatus">
            当前规则版本：<a-tag color="blue">{{ engineStatus.releaseVersion }}</a-tag>
            已加载 SDK：<b>{{ engineStatus.sdkCount }}</b> ｜ 规则数：<b>{{ engineStatus.ruleCount }}</b>
          </div>
        </div>
        <a-space>
          <a-radio-group v-model:value="locale" button-style="solid" size="small" @change="loadRules">
            <a-radio-button value="zh">中文报告</a-radio-button>
            <a-radio-button value="en">English</a-radio-button>
          </a-radio-group>
          <a-button :loading="reloading" @click="handleReloadEngine">热刷新规则引擎</a-button>
        </a-space>
      </div>
    </a-card>

    <a-tabs v-model:activeKey="activeTab" class="main-tabs" @change="handleTabChange">
      <!-- Tab 1: 合规扫描测试 -->
      <a-tab-pane key="scanner" tab="扫描测试与交付物">
        <a-row :gutter="16">
          <a-col :xs="24" :lg="10">
            <a-card title="待检元数据输入（本地解析 · 零上传原包）" :bordered="false">
              <template #extra>
                <a-space size="small">
                  <a-button size="small" @click="applyPreset('ios_violation')">iOS 违规样例</a-button>
                  <a-button size="small" @click="applyPreset('android_eea_ad')">Android 欧盟广告</a-button>
                  <a-button size="small" @click="applyPreset('clean')">合规对照</a-button>
                </a-space>
              </template>

              <div class="upload-box">
                <a-upload
                  :before-upload="handleConfigFile"
                  :show-upload-list="false"
                  accept=".json,.lock,.plist,.xml,.gradle,.kts"
                  multiple
                >
                  <a-button type="dashed" block>
                    导入本地配置文件自动填充（package.json / pubspec.lock / Podfile.lock / Info.plist / AndroidManifest.xml）
                  </a-button>
                </a-upload>
              </div>

              <a-form layout="vertical" :model="form">
                <a-row :gutter="12">
                  <a-col :span="10">
                    <a-form-item label="目标平台">
                      <a-select v-model:value="form.platform">
                        <a-select-option value="ios">iOS (App Store)</a-select-option>
                        <a-select-option value="android">Android (Google Play)</a-select-option>
                      </a-select>
                    </a-form-item>
                  </a-col>
                  <a-col :span="14">
                    <a-form-item label="Bundle ID / Package Name">
                      <a-input v-model:value="form.appIdentifier" placeholder="com.example.myapp" />
                    </a-form-item>
                  </a-col>
                </a-row>

                <a-row :gutter="12">
                  <a-col :span="12">
                    <a-form-item label="目标发行市场">
                      <a-select v-model:value="form.targetMarkets" mode="multiple" placeholder="选择发行市场">
                        <a-select-option value="GLOBAL">GLOBAL (全球)</a-select-option>
                        <a-select-option value="US">US (美国)</a-select-option>
                        <a-select-option value="EEA">EEA (欧盟)</a-select-option>
                        <a-select-option value="UK">UK (英国)</a-select-option>
                        <a-select-option value="JP">JP (日本)</a-select-option>
                      </a-select>
                    </a-form-item>
                  </a-col>
                  <a-col :span="12">
                    <a-form-item label="商品变现类型">
                      <a-select v-model:value="form.businessGoodsType">
                        <a-select-option value="DIGITAL_GOODS">数字商品 / 会员 / 额度</a-select-option>
                        <a-select-option value="PHYSICAL_GOODS">实物电商 / 线下服务</a-select-option>
                        <a-select-option value="NONE">无收款</a-select-option>
                      </a-select>
                    </a-form-item>
                  </a-col>
                </a-row>

                <a-row :gutter="12">
                  <a-col :span="12" v-if="form.platform === 'android'">
                    <a-form-item label="targetSdkVersion">
                      <a-input-number v-model:value="form.targetSdkVersion" :min="21" :max="40" style="width: 100%" />
                    </a-form-item>
                  </a-col>
                  <a-col :span="form.platform === 'android' ? 12 : 24">
                    <a-form-item label="官网域名（探测 app-ads.txt & robots.txt）">
                      <a-input v-model:value="form.developerDomain" placeholder="example.com（可留空）" />
                    </a-form-item>
                  </a-col>
                </a-row>

                <a-form-item label="依赖 / SDK 列表（每行一个，支持 name:version）">
                  <a-textarea
                    v-model:value="rawDepsText"
                    :rows="4"
                    placeholder="例如：&#10;StripePaymentSheet:23.26.0&#10;FBSDKLoginKit:17.1.0&#10;GoogleMobileAds:11.3.0"
                  />
                </a-form-item>

                <a-form-item label="AdMob App ID（选填，用于检测测试 ID 残留）">
                  <a-input v-model:value="form.adMobAppId" placeholder="ca-app-pub-..." />
                </a-form-item>

                <a-form-item label="关键合规开关与业务问卷">
                  <div class="checkbox-grid">
                    <a-checkbox v-model:checked="form.hasPrivacyManifest" v-if="form.platform === 'ios'">已含 PrivacyInfo.xcprivacy</a-checkbox>
                    <a-checkbox v-model:checked="hasSiwaEntitlement" v-if="form.platform === 'ios'">已配 Sign in with Apple</a-checkbox>
                    <a-checkbox v-model:checked="hasAttKey" v-if="form.platform === 'ios'">已配 ATT 权限说明</a-checkbox>
                    <a-checkbox v-model:checked="hasEncryptionKey" v-if="form.platform === 'ios'">已配出口加密声明</a-checkbox>
                    <a-checkbox v-model:checked="form.hasConsentModeV2Keys">已配 Consent Mode v2 四键</a-checkbox>
                    <a-checkbox v-model:checked="form.facebookAutoLogAppEventsEnabled">FB 开启默认自动上报</a-checkbox>
                    <a-checkbox v-model:checked="form.supportsAccountCreation">支持账号注册</a-checkbox>
                    <a-checkbox v-model:checked="form.hasAccountDeletionFlow">已有应用内+网页删号</a-checkbox>
                    <a-checkbox v-model:checked="form.hasMonetization">含变现（付费/内购/广告）</a-checkbox>
                    <a-checkbox v-model:checked="form.hasDsaTraderVerified">已完成 EU DSA 核验</a-checkbox>
                    <a-checkbox v-model:checked="form.targetsChildrenUnder13">面向 13 岁以下儿童</a-checkbox>
                    <a-checkbox v-model:checked="form.skipDomainProbe">跳过在线域名探测</a-checkbox>
                  </div>
                </a-form-item>

                <a-button type="primary" block size="large" :loading="scanning" @click="handleScan">
                  执行合规预检扫描
                </a-button>
              </a-form>
            </a-card>
          </a-col>

          <a-col :xs="24" :lg="14">
            <a-card v-if="!report" :bordered="false" class="empty-card">
              <a-empty description="选择上方预设样例或导入配置文件后点击「执行合规预检扫描」" />
            </a-card>

            <template v-else>
              <a-row :gutter="12" class="stat-row">
                <a-col :span="6">
                  <a-card :bordered="false">
                    <a-statistic title="Blocker（必拒）" :value="report.blockerCount" :value-style="{ color: '#cf1322' }" />
                  </a-card>
                </a-col>
                <a-col :span="6">
                  <a-card :bordered="false">
                    <a-statistic title="Warning（高危）" :value="report.warningCount" :value-style="{ color: '#d46b08' }" />
                  </a-card>
                </a-col>
                <a-col :span="6">
                  <a-card :bordered="false">
                    <a-statistic title="已通过规则" :value="report.passedRuleCount" :value-style="{ color: '#389e0d' }" />
                  </a-card>
                </a-col>
                <a-col :span="6">
                  <a-card :bordered="false">
                    <a-statistic title="检出 SDK" :value="report.detectedSdks.length" />
                  </a-card>
                </a-col>
              </a-row>

              <a-card title="命中风险与修复指南" :bordered="false" class="section-card">
                <a-empty v-if="!report.findings.length" description="未命中任何风险规则，当前配置已通过全部检查！" />
                <a-collapse v-else>
                  <a-collapse-panel v-for="item in report.findings" :key="item.ruleCode">
                    <template #header>
                      <a-space>
                        <a-tag :color="item.severity === 'BLOCKER' ? 'red' : 'orange'">{{ item.severity }}</a-tag>
                        <a-tag color="geekblue">{{ item.pillar }}</a-tag>
                        <b>{{ item.title }}</b>
                      </a-space>
                    </template>
                    <p><b>政策引用：</b>{{ item.guidelineRef || '-' }}</p>
                    <p><b>风险说明：</b>{{ item.summary }}</p>
                    <div v-if="item.remediationStepsMd" class="remediation-block">
                      <b>修复步骤：</b>
                      <pre>{{ item.remediationStepsMd }}</pre>
                    </div>
                    <p v-if="item.appealHint"><b>申诉要点：</b>{{ item.appealHint }}</p>
                  </a-collapse-panel>
                </a-collapse>
              </a-card>

              <a-card title="检出 SDK 与未知依赖" :bordered="false" class="section-card">
                <a-table
                  :data-source="report.detectedSdks"
                  :columns="detectedSdkColumns"
                  :pagination="false"
                  size="small"
                  row-key="sdkCode"
                >
                  <template #bodyCell="{ column, record }">
                    <template v-if="column.key === 'versionCompliant'">
                      <a-tag :color="record.versionCompliant ? 'green' : 'red'">
                        {{ record.versionCompliant ? '达标' : '版本过旧' }}
                      </a-tag>
                    </template>
                  </template>
                </a-table>
                <div v-if="report.unknownDependencies.length" class="unknown-deps">
                  未收录依赖（已自动记入统计）：
                  <a-tag v-for="dep in report.unknownDependencies" :key="dep">{{ dep }}</a-tag>
                </div>
              </a-card>

              <a-card v-if="report.domainProbe" title="在线域名探测（app-ads.txt & robots.txt）" :bordered="false" class="section-card">
                <a-descriptions :column="2" size="small" bordered>
                  <a-descriptions-item label="目标地址">{{ report.domainProbe.appAdsTxtUrl || '-' }}</a-descriptions-item>
                  <a-descriptions-item label="HTTP 状态">{{ report.domainProbe.appAdsTxtHttpStatus }}</a-descriptions-item>
                  <a-descriptions-item label="robots.txt 拦截">
                    <a-tag :color="report.domainProbe.robotsTxtBlockingAppAds ? 'red' : 'green'">
                      {{ report.domainProbe.robotsTxtBlockingAppAds ? '已拦截（高危）' : '未拦截' }}
                    </a-tag>
                  </a-descriptions-item>
                  <a-descriptions-item label="缺失授权域名">
                    {{ report.domainProbe.missingAdDomains.join(', ') || '无' }}
                  </a-descriptions-item>
                </a-descriptions>
              </a-card>

              <a-card title="4 类商店可用交付物（一键复制 / 下载）" :bordered="false" class="section-card">
                <a-tabs size="small">
                  <a-tab-pane key="xcprivacy" tab="PrivacyInfo.xcprivacy">
                    <a-space class="artifact-actions">
                      <a-button size="small" @click="copyText(report.artifacts.applePrivacyManifestXml)">复制内容</a-button>
                      <a-button size="small" type="primary" @click="downloadFile('PrivacyInfo.xcprivacy', report.artifacts.applePrivacyManifestXml)">下载文件</a-button>
                    </a-space>
                    <pre class="code-preview">{{ report.artifacts.applePrivacyManifestXml }}</pre>
                  </a-tab-pane>
                  <a-tab-pane key="csv" tab="Google Data Safety CSV">
                    <a-space class="artifact-actions">
                      <a-button size="small" @click="copyText(report.artifacts.googleDataSafetyCsv)">复制内容</a-button>
                      <a-button size="small" type="primary" @click="downloadFile('data_safety.csv', report.artifacts.googleDataSafetyCsv)">下载 CSV</a-button>
                    </a-space>
                    <pre class="code-preview">{{ report.artifacts.googleDataSafetyCsv }}</pre>
                  </a-tab-pane>
                  <a-tab-pane key="skan" tab="缺失 SKAdNetworkItems">
                    <a-space class="artifact-actions">
                      <a-button size="small" @click="copyText(report.artifacts.missingSkAdNetworkXml)">复制片段</a-button>
                    </a-space>
                    <pre class="code-preview">{{ report.artifacts.missingSkAdNetworkXml }}</pre>
                  </a-tab-pane>
                  <a-tab-pane key="notes" tab="Notes for Reviewer">
                    <a-space class="artifact-actions">
                      <a-button size="small" @click="copyText(report.artifacts.reviewerNotesText)">复制模板</a-button>
                    </a-space>
                    <pre class="code-preview">{{ report.artifacts.reviewerNotesText }}</pre>
                  </a-tab-pane>
                </a-tabs>
              </a-card>
            </template>
          </a-col>
        </a-row>
      </a-tab-pane>

      <!-- Tab 2: SDK 指纹目录 -->
      <a-tab-pane key="sdks" tab="SDK 指纹目录">
        <a-card :bordered="false">
          <a-table :data-source="sdkList" :columns="sdkColumns" row-key="sdkCode" size="small">
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'links'">
                <a-space>
                  <a v-if="record.officialDocUrl" :href="record.officialDocUrl" target="_blank">官方文档</a>
                  <a v-if="record.sourceRepoUrl" :href="record.sourceRepoUrl" target="_blank">GitHub</a>
                </a-space>
              </template>
            </template>
          </a-table>
        </a-card>
      </a-tab-pane>

      <!-- Tab 3: 规则库目录 -->
      <a-tab-pane key="rules" tab="4 大支柱规则库">
        <a-card :bordered="false">
          <a-table :data-source="ruleList" :columns="ruleColumns" row-key="ruleCode" size="small">
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'severity'">
                <a-tag :color="record.severity === 'BLOCKER' ? 'red' : 'orange'">{{ record.severity }}</a-tag>
              </template>
              <template v-else-if="column.key === 'targetMarkets'">
                <a-tag v-for="m in record.targetMarkets" :key="m">{{ m }}</a-tag>
              </template>
            </template>
          </a-table>
        </a-card>
      </a-tab-pane>

      <!-- Tab 4: 未知 SDK 统计 -->
      <a-tab-pane key="unknown" tab="未知 SDK 发现">
        <a-card :bordered="false">
          <a-table :data-source="unknownList" :columns="unknownColumns" row-key="id" size="small" />
        </a-card>
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import {
  getComplianceEngineStatus,
  getComplianceRules,
  getComplianceSdks,
  getUnknownSdkStats,
  reloadComplianceEngine,
  runComplianceScan,
} from '@/apis/compliance'
import type {
  EngineStatusVO,
  RuleCatalogItem,
  ScanReportVO,
  ScanRequestDTO,
  SdkCatalogItem,
  UnknownSdkStatItem,
} from '@/apis/compliance/type'

const activeTab = ref('scanner')
const locale = ref<'zh' | 'en'>('zh')
const scanning = ref(false)
const reloading = ref(false)
const engineStatus = ref<EngineStatusVO | null>(null)
const report = ref<ScanReportVO | null>(null)
const sdkList = ref<SdkCatalogItem[]>([])
const ruleList = ref<RuleCatalogItem[]>([])
const unknownList = ref<UnknownSdkStatItem[]>([])

const rawDepsText = ref('StripePaymentSheet:23.26.0\nFBSDKLoginKit:17.1.0\nGoogleMobileAds:11.3.0')
const hasSiwaEntitlement = ref(false)
const hasAttKey = ref(false)
const hasEncryptionKey = ref(false)

const form = reactive<ScanRequestDTO>({
  platform: 'ios',
  inputMode: 'config',
  appIdentifier: 'com.demo.indieapp',
  appVersion: '1.0.0',
  targetSdkVersion: 35,
  developerDomain: '',
  targetMarkets: ['US', 'EEA'],
  hasPrivacyManifest: false,
  manifestKeys: {},
  entitlements: [],
  skadnetworkIds: [],
  rawDependencies: [],
  adMobAppId: '',
  hasConsentModeV2Keys: false,
  facebookAutoLogAppEventsEnabled: true,
  businessGoodsType: 'DIGITAL_GOODS',
  supportsAccountCreation: true,
  hasAccountDeletionFlow: false,
  hasMonetization: true,
  hasDsaTraderVerified: false,
  targetsChildrenUnder13: false,
  skipDomainProbe: true,
})

const detectedSdkColumns = [
  { title: 'SDK 名称', dataIndex: 'sdkName', key: 'sdkName' },
  { title: '分类', dataIndex: 'sdkCategory', key: 'sdkCategory' },
  { title: '命中标识', dataIndex: 'matchedBy', key: 'matchedBy' },
  { title: '检出版本', dataIndex: 'detectedVersion', key: 'detectedVersion' },
  { title: '版本合规', key: 'versionCompliant' },
]

const sdkColumns = [
  { title: '编码', dataIndex: 'sdkCode', key: 'sdkCode' },
  { title: '名称', dataIndex: 'sdkName', key: 'sdkName' },
  { title: '分类', dataIndex: 'sdkCategory', key: 'sdkCategory' },
  { title: 'app-ads.txt 域名', dataIndex: 'appAdsTxtDomain', key: 'appAdsTxtDomain' },
  { title: '官方核对来源', key: 'links' },
]

const ruleColumns = [
  { title: '规则编码', dataIndex: 'ruleCode', key: 'ruleCode' },
  { title: '支柱', dataIndex: 'pillar', key: 'pillar' },
  { title: '平台', dataIndex: 'platform', key: 'platform' },
  { title: '级别', key: 'severity' },
  { title: '适用市场', key: 'targetMarkets' },
  { title: '标题', dataIndex: 'title', key: 'title' },
]

const unknownColumns = [
  { title: '平台', dataIndex: 'platform', key: 'platform' },
  { title: '原始未命中标识', dataIndex: 'rawIdentifier', key: 'rawIdentifier' },
  { title: '累计出现次数', dataIndex: 'hitCount', key: 'hitCount' },
  { title: '最近发现时间', dataIndex: 'lastSeenAt', key: 'lastSeenAt' },
]

const applyPreset = (type: 'ios_violation' | 'android_eea_ad' | 'clean') => {
  if (type === 'ios_violation') {
    form.platform = 'ios'
    form.appIdentifier = 'com.demo.iospay'
    form.targetMarkets = ['US', 'EEA']
    form.businessGoodsType = 'DIGITAL_GOODS'
    form.hasPrivacyManifest = false
    hasSiwaEntitlement.value = false
    hasAttKey.value = false
    hasEncryptionKey.value = false
    form.hasConsentModeV2Keys = false
    form.facebookAutoLogAppEventsEnabled = true
    form.supportsAccountCreation = true
    form.hasAccountDeletionFlow = false
    form.hasMonetization = true
    form.hasDsaTraderVerified = false
    form.targetsChildrenUnder13 = false
    form.adMobAppId = ''
    rawDepsText.value = 'StripePaymentSheet:23.26.0\nFBSDKLoginKit:17.1.0\nGoogleMobileAds:11.3.0'
  } else if (type === 'android_eea_ad') {
    form.platform = 'android'
    form.appIdentifier = 'com.demo.androidads'
    form.targetSdkVersion = 33
    form.targetMarkets = ['EEA', 'UK']
    form.businessGoodsType = 'NONE'
    form.hasConsentModeV2Keys = false
    form.supportsAccountCreation = false
    form.hasMonetization = true
    form.hasDsaTraderVerified = false
    form.targetsChildrenUnder13 = true
    form.adMobAppId = 'ca-app-pub-3940256099942544~3347511713'
    rawDepsText.value = 'com.google.android.gms_play-services-ads:23.1.0\ncom.facebook.android_audience-network-sdk:6.17.0'
  } else {
    form.platform = 'ios'
    form.appIdentifier = 'com.demo.cleanapp'
    form.targetMarkets = ['US']
    form.businessGoodsType = 'DIGITAL_GOODS'
    form.hasPrivacyManifest = true
    hasSiwaEntitlement.value = true
    hasAttKey.value = true
    hasEncryptionKey.value = true
    form.hasConsentModeV2Keys = true
    form.facebookAutoLogAppEventsEnabled = false
    form.supportsAccountCreation = true
    form.hasAccountDeletionFlow = true
    form.hasMonetization = true
    form.hasDsaTraderVerified = true
    form.targetsChildrenUnder13 = false
    form.adMobAppId = ''
    rawDepsText.value = 'RevenueCat:4.38.0\nSentry:8.22.0'
  }
  message.success('已加载测试样例')
}

const handleConfigFile = async (file: File) => {
  const text = await file.text()
  const lowerName = file.name.toLowerCase()
  const extracted = new Set(
    rawDepsText.value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
  )

  if (lowerName === 'package.json') {
    try {
      const pkg = JSON.parse(text)
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
      Object.entries(deps).forEach(([name, ver]) => {
        const cleanVer = String(ver).replace(/^[^0-9]*/, '')
        extracted.add(cleanVer ? `${name}:${cleanVer}` : name)
      })
    } catch {
      message.warning('package.json 解析失败')
    }
  } else if (lowerName === 'podfile.lock') {
    const matches = text.matchAll(/^\s+-\s+([A-Za-z0-9_/-]+)\s+\(([^)]+)\)/gm)
    for (const m of matches) {
      extracted.add(`${m[1]}:${m[2]}`)
    }
    form.platform = 'ios'
  } else if (lowerName === 'pubspec.lock') {
    const matches = text.matchAll(/^  ([a-z0-9_]+):\n[\s\S]*?version:\s*"([^"]+)"/gm)
    for (const m of matches) {
      extracted.add(`${m[1]}:${m[2]}`)
    }
  } else if (lowerName.endsWith('.plist')) {
    form.platform = 'ios'
    hasAttKey.value = text.includes('NSUserTrackingUsageDescription')
    hasEncryptionKey.value = text.includes('ITSAppUsesNonExemptEncryption')
    const bundleMatch = text.match(/<key>CFBundleIdentifier<\/key>\s*<string>([^<]+)<\/string>/)
    if (bundleMatch) form.appIdentifier = bundleMatch[1]
  } else if (lowerName === 'androidmanifest.xml') {
    form.platform = 'android'
    const pkgMatch = text.match(/package="([^"]+)"/)
    if (pkgMatch) form.appIdentifier = pkgMatch[1]
    const admobMatch = text.match(/APPLICATION_ID"[^>]*android:value="([^"]+)"/)
    if (admobMatch) form.adMobAppId = admobMatch[1]
  }

  rawDepsText.value = Array.from(extracted).join('\n')
  message.success(`已从 ${file.name} 提取配置与依赖`)
  return false
}

const buildPayload = (): ScanRequestDTO => {
  const manifestKeys: Record<string, string> = {}
  if (hasAttKey.value) manifestKeys.NSUserTrackingUsageDescription = 'Used to deliver personalized ads.'
  if (hasEncryptionKey.value) manifestKeys.ITSAppUsesNonExemptEncryption = 'false'
  const entitlements: string[] = []
  if (hasSiwaEntitlement.value) entitlements.push('com.apple.developer.applesignin')
  const deps = rawDepsText.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  return {
    ...form,
    manifestKeys,
    entitlements,
    rawDependencies: deps,
  }
}

const handleScan = async () => {
  scanning.value = true
  try {
    const res = await runComplianceScan(buildPayload(), locale.value)
    report.value = res.data
    message.success('扫描完成')
  } catch (err: any) {
    message.error(err?.message || '扫描请求失败，请确认 etd-business-compliance (8400) 已启动')
  } finally {
    scanning.value = false
  }
}

const loadStatus = async () => {
  try {
    const res = await getComplianceEngineStatus()
    engineStatus.value = res.data
  } catch {
    engineStatus.value = null
  }
}

const loadSdks = async () => {
  try {
    const res = await getComplianceSdks()
    sdkList.value = res.data || []
  } catch {
    sdkList.value = []
  }
}

const loadRules = async () => {
  try {
    const res = await getComplianceRules(locale.value)
    ruleList.value = res.data || []
  } catch {
    ruleList.value = []
  }
}

const loadUnknownSdks = async () => {
  try {
    const res = await getUnknownSdkStats(50)
    unknownList.value = res.data || []
  } catch {
    unknownList.value = []
  }
}

const handleReloadEngine = async () => {
  reloading.value = true
  try {
    const res = await reloadComplianceEngine()
    engineStatus.value = res.data
    await Promise.all([loadSdks(), loadRules()])
    message.success(`规则引擎已热刷新至版本 ${res.data.releaseVersion}`)
  } catch (err: any) {
    message.error(err?.message || '热刷新失败')
  } finally {
    reloading.value = false
  }
}

const handleTabChange = (key: string) => {
  if (key === 'sdks') loadSdks()
  if (key === 'rules') loadRules()
  if (key === 'unknown') loadUnknownSdks()
}

const copyText = async (content: string) => {
  await navigator.clipboard.writeText(content)
  message.success('已复制到剪贴板')
}

const downloadFile = (filename: string, content: string) => {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

onMounted(() => {
  loadStatus()
})
</script>

<style scoped>
.compliance-workbench {
  padding: 16px;
}
.header-card {
  margin-bottom: 16px;
}
.header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.page-title {
  margin: 0 0 4px;
  font-size: 18px;
}
.sub-info {
  color: #666;
  font-size: 13px;
}
.upload-box {
  margin-bottom: 16px;
}
.checkbox-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.stat-row,
.section-card {
  margin-bottom: 16px;
}
.empty-card {
  min-height: 420px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.remediation-block pre,
.code-preview {
  background: #f6f8fa;
  padding: 12px;
  border-radius: 6px;
  overflow-x: auto;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
}
.unknown-deps {
  margin-top: 12px;
}
.artifact-actions {
  margin-bottom: 8px;
}
</style>
