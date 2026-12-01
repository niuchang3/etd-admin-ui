<template>
  <div class="compliance-workbench">
    <a-card :bordered="false" class="header-card">
      <div class="header-row">
        <div>
          <h2 class="page-title">App 上架与变现合规预检</h2>
          <div class="sub-info" v-if="engineStatus">
            规则版本：<a-tag color="blue">{{ engineStatus.releaseVersion }}</a-tag>
            内置 SDK：<b>{{ engineStatus.sdkCount }}</b> ｜ 规则：<b>{{ engineStatus.ruleCount }}</b> 条
          </div>
        </div>
        <a-space>
          <a-radio-group v-model:value="locale" button-style="solid" size="small" @change="handleLocaleChange">
            <a-radio-button value="zh">中文</a-radio-button>
            <a-radio-button value="en">English</a-radio-button>
          </a-radio-group>
          <a-button :loading="reloading" @click="handleReloadEngine">刷新规则</a-button>
        </a-space>
      </div>
    </a-card>

    <a-tabs v-model:activeKey="activeTab" class="main-tabs" @change="handleTabChange">
      <!-- Tab 1: 极简拖包扫描 -->
      <a-tab-pane key="scanner" tab="拖包体检">
        <a-row :gutter="16">
          <a-col :xs="24" :lg="9">
            <a-card :bordered="false" title="1. 拖入安装包自动识别">
              <div class="upload-box">
                <a-upload-dragger
                  :before-upload="handleFileDrop"
                  :show-upload-list="false"
                  accept=".ipa,.apk,.aab,.xapk,.apks,.json,.lock,.plist,.xml"
                >
                  <p class="upload-title">拖入 .ipa / .apk / .aab / .xapk 安装包</p>
                  <p class="upload-hint">
                    或拖入 package.json / pubspec.lock / Podfile.lock（浏览器本地秒级解析，绝不上传原包）
                  </p>
                </a-upload-dragger>
              </div>

              <a-alert
                v-if="parsedSummary.length"
                type="success"
                show-icon
                class="parsed-alert"
                :message="`已自动识别：${parsedFileName}`"
              >
                <template #description>
                  <a-space wrap size="small">
                    <a-tag v-for="tag in parsedSummary" :key="tag" color="green">{{ tag }}</a-tag>
                  </a-space>
                </template>
              </a-alert>

              <div class="demo-bar">
                <span class="demo-label">手头没包？点样例直接看效果：</span>
                <a-space wrap size="small">
                  <a-button size="small" @click="runDemo('ios_violation')">iOS 踩雷演示</a-button>
                  <a-button size="small" @click="runDemo('android_eea_ad')">Android 欧盟广告</a-button>
                  <a-button size="small" @click="runDemo('clean')">合规演示</a-button>
                </a-space>
              </div>

              <a-divider style="margin: 16px 0" />

              <div class="step-title">2. 补充 3 项业务情况（包体里看不出来的商业信息）</div>
              <a-form layout="vertical" :model="form">
                <a-form-item label="打算上架哪些地区？">
                  <a-select v-model:value="form.targetMarkets" mode="multiple" placeholder="选择目标地区">
                    <a-select-option value="US">美国 (US)</a-select-option>
                    <a-select-option value="EEA">欧盟 (EEA)</a-select-option>
                    <a-select-option value="UK">英国 (UK)</a-select-option>
                    <a-select-option value="CN">中国大陆 (CN)</a-select-option>
                    <a-select-option value="JP">日本 (JP)</a-select-option>
                    <a-select-option value="KR">韩国 (KR)</a-select-option>
                    <a-select-option value="BR">巴西 (BR)</a-select-option>
                    <a-select-option value="SG">新加坡 (SG)</a-select-option>
                    <a-select-option value="TH">泰国 (TH)</a-select-option>
                    <a-select-option value="GLOBAL">全球发行</a-select-option>
                  </a-select>
                </a-form-item>

                <a-form-item label="App 内卖什么？">
                  <a-select v-model:value="form.businessGoodsType">
                    <a-select-option value="DIGITAL_GOODS">数字会员 / 虚拟额度 / 功能解锁</a-select-option>
                    <a-select-option value="PHYSICAL_GOODS">实物商品 / 线下服务</a-select-option>
                    <a-select-option value="NONE">完全免费 / 无内购</a-select-option>
                  </a-select>
                </a-form-item>

                <a-form-item label="开发者官网域名（选填，用来在线查 app-ads.txt / 深度链接）">
                  <a-input v-model:value="form.developerDomain" placeholder="例如 example.com，不测可留空" />
                </a-form-item>

                <a-form-item label="隐私政策页面链接（选填，在线探测 HTTPS 与 200 可达性）">
                  <a-input v-model:value="form.privacyPolicyUrl" placeholder="例如 https://example.com/privacy，不测可留空" />
                </a-form-item>

                <a-form-item label="是否涉及特殊监管行业（选填，可多选）">
                  <a-select v-model:value="form.verticalCategories" mode="multiple" placeholder="普通应用留空即可">
                    <a-select-option value="FINANCE_CRYPTO">金融 / 借贷 / 加密钱包 / NFT</a-select-option>
                    <a-select-option value="HEALTH">医疗健康 / 健身数据</a-select-option>
                    <a-select-option value="LOOT_BOX">游戏抽卡 / 盲盒概率公示</a-select-option>
                  </a-select>
                </a-form-item>

                <div class="simple-checks">
                  <a-checkbox v-model:checked="form.supportsAccountCreation">App 支持用户注册账号</a-checkbox>
                  <a-checkbox v-model:checked="form.hasAccountDeletionFlow" v-if="form.supportsAccountCreation">
                    已做应用内 + 网页删除账号
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasUgcOrAiContent">含社区内容（UGC）或生成式 AI</a-checkbox>
                  <a-checkbox v-model:checked="form.hasContentModerationFlow" v-if="form.hasUgcOrAiContent">
                    已做应用内举报、拉黑与内容审核
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasMonetization">App 有赚钱（付费 / 内购 / 广告）</a-checkbox>
                  <a-checkbox v-model:checked="form.targetsChildrenUnder13">面向 13 岁以下儿童</a-checkbox>
                  <a-checkbox v-model:checked="form.checkDeepLinks" v-if="form.developerDomain">
                    同时探测官网 Universal Links / App Links 配置
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasChinaIcpFiling" v-if="form.targetMarkets.includes('CN')">
                    已完成中国工信部 App ICP 备案
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.isGameApp" v-if="form.targetMarkets.includes('CN')">
                    属于游戏类应用（需查游戏版号）
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasChinaGameIsbn" v-if="form.targetMarkets.includes('CN') && form.isGameApp">
                    已取得国家新闻出版署游戏版号 (ISBN)
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasEaaAccessibilityChecked" v-if="form.targetMarkets.includes('EEA')">
                    已完成欧盟无障碍法案 (EAA) 自查
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasRegionalPrivacyCompliance" v-if="hasNonEuRegionalMarket">
                    已完成目标地区本地隐私披露 (LGPD/APPI/PDPA/PIPA)
                  </a-checkbox>
                </div>

                <a-button type="primary" block size="large" class="scan-btn" :loading="scanning" @click="handleScan">
                  开始合规体检
                </a-button>
              </a-form>

              <!-- 底层自动识别参数默认折叠，仅调试时展开 -->
              <a-collapse ghost class="advanced-collapse">
                <a-collapse-panel key="adv" header="查看 / 微调自动识别的底层技术参数（一般无需修改）">
                  <a-form layout="vertical" size="small">
                    <a-row :gutter="8">
                      <a-col :span="10">
                        <a-form-item label="平台">
                          <a-select v-model:value="form.platform">
                            <a-select-option value="ios">iOS</a-select-option>
                            <a-select-option value="android">Android</a-select-option>
                          </a-select>
                        </a-form-item>
                      </a-col>
                      <a-col :span="14">
                        <a-form-item label="包名">
                          <a-input v-model:value="form.appIdentifier" />
                        </a-form-item>
                      </a-col>
                    </a-row>
                    <a-form-item label="targetSdkVersion" v-if="form.platform === 'android'">
                      <a-input-number v-model:value="form.targetSdkVersion" :min="21" :max="40" style="width: 100%" />
                    </a-form-item>
                    <a-form-item label="自动提取的 SDK / 依赖列表">
                      <a-textarea v-model:value="rawDepsText" :rows="3" />
                    </a-form-item>
                    <a-form-item label="AdMob App ID">
                      <a-input v-model:value="form.adMobAppId" />
                    </a-form-item>
                    <a-form-item label="商店提审文案（选填，检测跨平台违禁词如 iOS 提 Android）">
                      <a-textarea v-model:value="form.storeDescriptionText" :rows="2" placeholder="粘贴应用标题与简介..." />
                    </a-form-item>
                    <a-space wrap>
                      <a-checkbox v-model:checked="form.hasPrivacyManifest" v-if="form.platform === 'ios'">PrivacyInfo</a-checkbox>
                      <a-checkbox v-model:checked="hasSiwaEntitlement" v-if="form.platform === 'ios'">Sign in with Apple</a-checkbox>
                      <a-checkbox v-model:checked="hasAttKey" v-if="form.platform === 'ios'">ATT</a-checkbox>
                      <a-checkbox v-model:checked="hasEncryptionKey" v-if="form.platform === 'ios'">出口加密</a-checkbox>
                      <a-checkbox v-model:checked="form.hasConsentModeV2Keys">Consent Mode v2</a-checkbox>
                      <a-checkbox v-model:checked="form.facebookAutoLogAppEventsEnabled">FB 自动上报</a-checkbox>
                      <a-checkbox v-model:checked="form.hasDsaTraderVerified">EU DSA 已核验</a-checkbox>
                    </a-space>
                  </a-form>
                </a-collapse-panel>
              </a-collapse>
            </a-card>
          </a-col>

          <a-col :xs="24" :lg="15">
            <a-card v-if="!report" :bordered="false" class="empty-card">
              <a-empty description="拖入 .ipa / .apk / .aab 安装包，或点左侧「iOS 踩雷演示」立即查看体检报告" />
            </a-card>

            <template v-else>
              <a-alert
                v-if="scanDiff"
                type="info"
                show-icon
                style="margin-bottom: 12px"
                :message="`版本修复对比（${report.appIdentifier}）：较上次扫描已修复 ${scanDiff.fixedCount} 项，新增 ${scanDiff.addedCount} 项，剩余 ${scanDiff.remainingCount} 项`"
              />
              <a-row :gutter="12" class="stat-row">
                <a-col :span="6">
                  <a-card :bordered="false">
                    <a-statistic title="必拒风险（必须改）" :value="report.blockerCount" :value-style="{ color: '#cf1322' }" />
                  </a-card>
                </a-col>
                <a-col :span="6">
                  <a-card :bordered="false">
                    <a-statistic title="高危警告（建议改）" :value="report.warningCount" :value-style="{ color: '#d46b08' }" />
                  </a-card>
                </a-col>
                <a-col :span="6">
                  <a-card :bordered="false">
                    <a-statistic title="已通过检查" :value="report.passedRuleCount" :value-style="{ color: '#389e0d' }" />
                  </a-card>
                </a-col>
                <a-col :span="6">
                  <a-card :bordered="false">
                    <a-statistic title="识别出 SDK" :value="report.detectedSdks.length" />
                  </a-card>
                </a-col>
              </a-row>

              <a-card :bordered="false" class="section-card">
                <template #title>
                  <span>全量官方条款逐条体检单（共检测 {{ totalCheckedCount }} 项）</span>
                </template>
                <template #extra>
                  <a-radio-group v-model:value="checkFilter" size="small" button-style="solid">
                    <a-radio-button value="all">全部 ({{ totalCheckedCount }})</a-radio-button>
                    <a-radio-button value="failed">风险项 ({{ report.findings.length }})</a-radio-button>
                    <a-radio-button value="passed">已通过 ({{ (report.passedChecks || []).length }})</a-radio-button>
                    <a-radio-button value="skipped">未检测 ({{ (report.skippedChecks || []).length }})</a-radio-button>
                  </a-radio-group>
                </template>

                <a-empty v-if="!filteredChecks.length" description="当前筛选下无记录" />
                <a-collapse v-else v-model:activeKey="expandedFindings">
                  <a-collapse-panel v-for="item in filteredChecks" :key="item.ruleCode">
                    <template #header>
                      <a-space wrap>
                        <a-tag v-if="item.status === 'PASSED'" color="green">已通过</a-tag>
                        <a-tag v-else-if="item.status === 'SKIPPED'" color="default">未检测（待补充）</a-tag>
                        <a-tag v-else :color="item.severity === 'BLOCKER' ? 'red' : 'orange'">
                          {{ formatSeverity(item.severity) }}
                        </a-tag>
                        <a-tag color="geekblue">{{ formatPillar(item.pillar) }}</a-tag>
                        <b>{{ item.title }}</b>
                      </a-space>
                    </template>
                    <p class="finding-meta">
                      <b>官方条款依据：</b>{{ item.guidelineRef || '-' }}
                      <a
                        v-if="item.officialDocUrl"
                        :href="item.officialDocUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="official-link"
                      >
                        查看官方原文出处 ↗
                      </a>
                    </p>
                    <p class="finding-meta">
                      <b>{{ item.status === 'PASSED' ? '检测说明：' : '为什么会被拒：' }}</b>{{ item.summary }}
                    </p>
                    <div v-if="item.status !== 'PASSED' && item.remediationStepsMd" class="remediation-block">
                      <div class="remediation-title">怎么修复：</div>
                      <div class="markdown-rendered" v-html="renderSimpleMarkdown(item.remediationStepsMd)" />
                    </div>
                    <p v-if="item.status !== 'PASSED' && item.appealHint" class="appeal-hint">
                      <b>审核申诉提示：</b>{{ item.appealHint }}
                    </p>
                  </a-collapse-panel>
                </a-collapse>
              </a-card>

              <a-card title="识别出的第三方 SDK" :bordered="false" class="section-card">
                <a-table
                  :data-source="report.detectedSdks"
                  :columns="detectedSdkColumns"
                  :pagination="false"
                  size="small"
                  row-key="sdkCode"
                >
                  <template #bodyCell="{ column, record }">
                    <template v-if="column.key === 'sdkCategory'">
                      <a-tag>{{ formatCategory(record.sdkCategory) }}</a-tag>
                    </template>
                    <template v-else-if="column.key === 'versionCompliant'">
                      <a-tag :color="record.versionCompliant ? 'green' : 'red'">
                        {{ record.versionCompliant ? '版本达标' : '版本过旧' }}
                      </a-tag>
                    </template>
                  </template>
                </a-table>
                <div v-if="report.unknownDependencies.length" class="unknown-deps">
                  未收录依赖（已自动记入统计）：
                  <a-tag v-for="dep in report.unknownDependencies" :key="dep">{{ dep }}</a-tag>
                </div>
              </a-card>

              <a-card v-if="report.domainProbe" title="官网在线探测（app-ads.txt & robots.txt）" :bordered="false" class="section-card">
                <a-descriptions :column="2" size="small" bordered>
                  <a-descriptions-item label="探测地址">{{ report.domainProbe.appAdsTxtUrl || '-' }}</a-descriptions-item>
                  <a-descriptions-item label="HTTP 状态">{{ report.domainProbe.appAdsTxtHttpStatus }}</a-descriptions-item>
                  <a-descriptions-item label="robots.txt 拦截">
                    <a-tag :color="report.domainProbe.robotsTxtBlockingAppAds ? 'red' : 'green'">
                      {{ report.domainProbe.robotsTxtBlockingAppAds ? '已拦截（高危）' : '未拦截' }}
                    </a-tag>
                  </a-descriptions-item>
                  <a-descriptions-item label="缺失授权广告商">
                    {{ report.domainProbe.missingAdDomains.join(', ') || '无' }}
                  </a-descriptions-item>
                </a-descriptions>
              </a-card>

              <a-card title="自动生成的商店交付文件（一键复制 / 下载）" :bordered="false" class="section-card">
                <a-tabs size="small">
                  <a-tab-pane key="xcprivacy" tab="苹果隐私清单 (PrivacyInfo.xcprivacy)">
                    <a-space class="artifact-actions">
                      <a-button size="small" @click="copyText(report.artifacts.applePrivacyManifestXml)">复制内容</a-button>
                      <a-button size="small" type="primary" @click="downloadFile('PrivacyInfo.xcprivacy', report.artifacts.applePrivacyManifestXml)">下载文件</a-button>
                    </a-space>
                    <pre class="code-preview">{{ report.artifacts.applePrivacyManifestXml }}</pre>
                  </a-tab-pane>
                  <a-tab-pane key="csv" tab="谷歌数据安全表 (Data Safety CSV)">
                    <a-space class="artifact-actions">
                      <a-button size="small" @click="copyText(report.artifacts.googleDataSafetyCsv)">复制内容</a-button>
                      <a-button size="small" type="primary" @click="downloadFile('data_safety.csv', report.artifacts.googleDataSafetyCsv)">下载 CSV</a-button>
                    </a-space>
                    <pre class="code-preview">{{ report.artifacts.googleDataSafetyCsv }}</pre>
                  </a-tab-pane>
                  <a-tab-pane key="skan" tab="缺失的广告 SKAN XML">
                    <a-space class="artifact-actions">
                      <a-button size="small" @click="copyText(report.artifacts.missingSkAdNetworkXml)">复制片段</a-button>
                    </a-space>
                    <pre class="code-preview">{{ report.artifacts.missingSkAdNetworkXml }}</pre>
                  </a-tab-pane>
                  <a-tab-pane key="notes" tab="苹果审核备注模板">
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
      <a-tab-pane key="sdks" tab="内置 SDK 目录">
        <a-card :bordered="false">
          <a-table :data-source="sdkList" :columns="sdkColumns" row-key="sdkCode" size="small">
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'sdkCategory'">
                <a-tag>{{ formatCategory(record.sdkCategory) }}</a-tag>
              </template>
              <template v-else-if="column.key === 'links'">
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
      <a-tab-pane key="rules" tab="内置校验规则">
        <a-card :bordered="false">
          <a-table :data-source="ruleList" :columns="ruleColumns" row-key="ruleCode" size="small">
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'pillar'">
                <a-tag color="geekblue">{{ formatPillar(record.pillar) }}</a-tag>
              </template>
              <template v-else-if="column.key === 'severity'">
                <a-tag :color="record.severity === 'BLOCKER' ? 'red' : 'orange'">{{ formatSeverity(record.severity) }}</a-tag>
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
        </a-card>
      </a-tab-pane>

      <!-- Tab 4: 未知 SDK 统计 -->
      <a-tab-pane key="unknown" tab="未知 SDK 统计">
        <a-card :bordered="false">
          <a-table :data-source="unknownList" :columns="unknownColumns" row-key="id" size="small" />
        </a-card>
      </a-tab-pane>

      <!-- Tab 5: 扫描历史与趋势 -->
      <a-tab-pane key="history" tab="扫描历史">
        <a-card :bordered="false">
          <a-table :data-source="historyList" :columns="historyColumns" row-key="id" size="small">
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'complianceScore'">
                <a-tag :color="record.complianceScore >= 80 ? 'green' : record.complianceScore >= 50 ? 'orange' : 'red'">
                  {{ record.complianceScore }} 分
                </a-tag>
              </template>
            </template>
          </a-table>
        </a-card>
      </a-tab-pane>

      <!-- Tab 6: 官方政策变更巡检 -->
      <a-tab-pane key="policy" tab="政策变更巡检">
        <a-card :bordered="false">
          <div style="margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center">
            <span style="color: #555; font-size: 13px">每日 04:00 自动定时巡检，支持一键手动抓取并对比 SHA-256 变更</span>
            <a-button type="primary" :loading="checkingPolicies" @click="handleCheckPolicies">
              立即巡检全部官方源
            </a-button>
          </div>
          <a-table :data-source="policySources" :columns="policyColumns" row-key="id" size="small">
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'sourceUrl'">
                <a :href="record.sourceUrl" target="_blank" rel="noopener noreferrer">{{ record.sourceUrl }}</a>
              </template>
              <template v-else-if="column.key === 'lastContentHash'">
                <code>{{ record.lastContentHash ? record.lastContentHash.slice(0, 12) + '...' : '未初始化' }}</code>
              </template>
            </template>
          </a-table>
        </a-card>
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import {
  getComplianceEngineStatus,
  getCompliancePolicySources,
  getComplianceRules,
  getComplianceScanHistory,
  getComplianceSdks,
  getUnknownSdkStats,
  reloadComplianceEngine,
  runComplianceScan,
  triggerPolicySourcesCheck,
} from '@/apis/compliance'
import type {
  EngineStatusVO,
  PolicySourceItem,
  RuleCatalogItem,
  ScanHistoryItem,
  ScanReportVO,
  ScanRequestDTO,
  SdkCatalogItem,
  UnknownSdkStatItem,
} from '@/apis/compliance/type'
import { parseAppPackageOrConfig } from '@/utils/appPackageParser'

const activeTab = ref('scanner')
const locale = ref<'zh' | 'en'>('zh')
const scanning = ref(false)
const reloading = ref(false)
const engineStatus = ref<EngineStatusVO | null>(null)
const report = ref<ScanReportVO | null>(null)
const scanDiff = ref<{ fixedCount: number; addedCount: number; remainingCount: number } | null>(null)
const checkFilter = ref<'all' | 'failed' | 'passed' | 'skipped'>('all')
const expandedFindings = ref<string[]>([])

const totalCheckedCount = computed(() => {
  if (!report.value) return 0
  return (
    report.value.findings.length +
    (report.value.passedChecks?.length || 0) +
    (report.value.skippedChecks?.length || 0)
  )
})

const filteredChecks = computed(() => {
  if (!report.value) return []
  const failed = report.value.findings || []
  const passed = report.value.passedChecks || []
  const skipped = report.value.skippedChecks || []
  if (checkFilter.value === 'failed') return failed
  if (checkFilter.value === 'passed') return passed
  if (checkFilter.value === 'skipped') return skipped
  return [...failed, ...passed, ...skipped]
})
const sdkList = ref<SdkCatalogItem[]>([])
const ruleList = ref<RuleCatalogItem[]>([])
const unknownList = ref<UnknownSdkStatItem[]>([])
const historyList = ref<ScanHistoryItem[]>([])
const policySources = ref<PolicySourceItem[]>([])
const checkingPolicies = ref(false)

const historyColumns = [
  { title: '平台', dataIndex: 'platform', key: 'platform', width: 80 },
  { title: '应用包名', dataIndex: 'appIdentifier', key: 'appIdentifier' },
  { title: '版本', dataIndex: 'appVersion', key: 'appVersion', width: 90 },
  { title: '健康分', dataIndex: 'complianceScore', key: 'complianceScore', width: 90 },
  { title: '必拒', dataIndex: 'blockerCount', key: 'blockerCount', width: 70 },
  { title: '警告', dataIndex: 'warningCount', key: 'warningCount', width: 70 },
  { title: '通过', dataIndex: 'passedRuleCount', key: 'passedRuleCount', width: 70 },
  { title: 'SDK 数', dataIndex: 'detectedSdkCount', key: 'detectedSdkCount', width: 80 },
  { title: '扫描时间', dataIndex: 'scannedAt', key: 'scannedAt', width: 170 },
]

const policyColumns = [
  { title: '平台', dataIndex: 'platform', key: 'platform', width: 90 },
  { title: '监控源编码', dataIndex: 'sourceCode', key: 'sourceCode', width: 190 },
  { title: '官方 URL', dataIndex: 'sourceUrl', key: 'sourceUrl' },
  { title: '内容 Hash', dataIndex: 'lastContentHash', key: 'lastContentHash', width: 130 },
  { title: '上次巡检', dataIndex: 'lastCheckedAt', key: 'lastCheckedAt', width: 170 },
  { title: '最近变更', dataIndex: 'lastChangedAt', key: 'lastChangedAt', width: 170 },
]

const parsedFileName = ref('')
const parsedSummary = ref<string[]>([])

const rawDepsText = ref('')
const hasSiwaEntitlement = ref(false)
const hasAttKey = ref(false)
const hasEncryptionKey = ref(false)

const form = reactive<ScanRequestDTO>({
  platform: 'ios',
  inputMode: 'binary',
  appIdentifier: 'com.demo.app',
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
  facebookAutoLogAppEventsEnabled: false,
  businessGoodsType: 'DIGITAL_GOODS',
  supportsAccountCreation: true,
  hasAccountDeletionFlow: false,
  hasMonetization: true,
  hasDsaTraderVerified: false,
  targetsChildrenUnder13: false,
  skipDomainProbe: false,
  privacyPolicyUrl: '',
  hasUgcOrAiContent: false,
  hasContentModerationFlow: false,
  iosBuildSdkVersion: '',
  declaredRequiredReasonApis: [],
  detectedSecretTypes: [],
  unprotectedExportedComponents: [],
  debugSigned: false,
  devEndpoints: [],
  unaligned16KbSoLibs: [],
  checkDeepLinks: false,
  storeDescriptionText: '',
  verticalCategories: [],
  registeredUrlSchemes: [],
  appLinkHosts: [],
  unverifiedHttpLinkHosts: [],
  usPrivacySignalConfigured: false,
  adTestModeIndicators: [],
  usesStoreKit1: false,
  hasAssnV2Configured: false,
  hasGoogleExternalBillingDeclared: false,
  hasChinaIcpFiling: false,
  isGameApp: false,
  hasChinaGameIsbn: false,
  hasRegionalPrivacyCompliance: false,
  hasEaaAccessibilityChecked: false,
  unsignedSdkFrameworks: [],
  bonjourServices: [],
  isWebViewWrapper: false,
  hasDemoAccountReady: true,
  idfaCollectedAfterAtt: true,
  foregroundServiceTypes: [],
  usesDeprecatedSafetyNet: false,
  locksOrientationOrNonResizable: false,
  isNewPersonalPlayAccount: false,
  iosMinimumOsVersion: '',
  hasAiDataSharingDisclosure: false,
  requiresLoginWithoutGuestMode: false,
  iosIconHasAlphaChannel: false,
  hasProminentDisclosure: false,
})

const hasNonEuRegionalMarket = computed(() =>
  form.targetMarkets.some((m) => ['BR', 'JP', 'KR', 'SG', 'TH'].includes(m))
)

const formatSeverity = (severity: string) => {
  if (severity === 'BLOCKER') return '必拒风险'
  if (severity === 'WARNING') return '高危警告'
  return '提示'
}

const formatPillar = (pillar: string) => {
  const map: Record<string, string> = {
    STORE_READINESS: '商店审核',
    PRIVACY_LAW: '隐私与法规',
    PAYMENT: '支付合规',
    AD_SAFETY: '广告防限流',
    SECURITY_BINARY: '安全与二进制',
  }
  return map[pillar] || pillar
}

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
  }
  return map[category] || category
}

const escapeHtml = (str: string) =>
  str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const renderSimpleMarkdown = (raw: string) => {
  const normalized = raw.replace(/\\n/g, '\n')
  const parts = normalized.split(/```[a-zA-Z]*\n([\s\S]*?)```/g)
  let html = ''
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      html += `<pre class="md-code-block"><code>${escapeHtml(parts[i].trim())}</code></pre>`
    } else {
      let segment = escapeHtml(parts[i])
      segment = segment.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      segment = segment.replace(/`([^`]+)`/g, '<code class="md-inline-code">$1</code>')
      segment = segment.replace(/\n/g, '<br/>')
      html += segment
    }
  }
  return html
}

const detectedSdkColumns = [
  { title: 'SDK 名称', dataIndex: 'sdkName', key: 'sdkName' },
  { title: '分类', key: 'sdkCategory' },
  { title: '命中标识', dataIndex: 'matchedBy', key: 'matchedBy' },
  { title: '检出版本', dataIndex: 'detectedVersion', key: 'detectedVersion' },
  { title: '版本状态', key: 'versionCompliant' },
]

const sdkColumns = [
  { title: '编码', dataIndex: 'sdkCode', key: 'sdkCode' },
  { title: '名称', dataIndex: 'sdkName', key: 'sdkName' },
  { title: '分类', key: 'sdkCategory' },
  { title: 'app-ads.txt 域名', dataIndex: 'appAdsTxtDomain', key: 'appAdsTxtDomain' },
  { title: '官方核对来源', key: 'links' },
]

const ruleColumns = [
  { title: '规则编码', dataIndex: 'ruleCode', key: 'ruleCode' },
  { title: '支柱', key: 'pillar' },
  { title: '平台', dataIndex: 'platform', key: 'platform' },
  { title: '级别', key: 'severity' },
  { title: '适用市场', key: 'targetMarkets' },
  { title: '标题', dataIndex: 'title', key: 'title' },
  { title: '官方证据', key: 'officialDocUrl' },
]

const unknownColumns = [
  { title: '平台', dataIndex: 'platform', key: 'platform' },
  { title: '原始未命中标识', dataIndex: 'rawIdentifier', key: 'rawIdentifier' },
  { title: '累计出现次数', dataIndex: 'hitCount', key: 'hitCount' },
  { title: '最近发现时间', dataIndex: 'lastSeenAt', key: 'lastSeenAt' },
]

const handleFileDrop = async (file: File) => {
  try {
    const parsed = await parseAppPackageOrConfig(file)
    parsedFileName.value = parsed.fileName
    parsedSummary.value = parsed.autoSummary
    form.platform = parsed.platform
    form.inputMode = parsed.inputMode
    form.appIdentifier = parsed.appIdentifier
    form.appVersion = parsed.appVersion
    if (parsed.targetSdkVersion) form.targetSdkVersion = parsed.targetSdkVersion
    form.hasPrivacyManifest = parsed.hasPrivacyManifest
    form.skadnetworkIds = parsed.skadnetworkIds
    form.adMobAppId = parsed.adMobAppId
    form.hasConsentModeV2Keys = parsed.hasConsentModeV2Keys
    form.facebookAutoLogAppEventsEnabled = parsed.facebookAutoLogAppEventsEnabled
    form.permissions = parsed.permissions
    form.debuggable = parsed.debuggable
    form.usesCleartextTraffic = parsed.usesCleartextTraffic
    form.allowBackup = parsed.allowBackup
    form.nativeAbis = parsed.nativeAbis
    form.hasNativeSoLibs = parsed.hasNativeSoLibs
    form.atsAllowsArbitraryLoads = parsed.atsAllowsArbitraryLoads
    form.backgroundModes = parsed.backgroundModes
    form.querySchemes = parsed.querySchemes
    form.iosBuildSdkVersion = parsed.iosBuildSdkVersion || ''
    form.iosMinimumOsVersion = parsed.iosMinimumOsVersion || ''
    form.iosIconHasAlphaChannel = Boolean(parsed.iosIconHasAlphaChannel)
    form.declaredRequiredReasonApis = parsed.declaredRequiredReasonApis || []
    form.detectedSecretTypes = parsed.detectedSecretTypes || []
    form.unprotectedExportedComponents = parsed.unprotectedExportedComponents || []
    form.debugSigned = Boolean(parsed.debugSigned)
    form.devEndpoints = parsed.devEndpoints || []
    form.unaligned16KbSoLibs = parsed.unaligned16KbSoLibs || []
    form.registeredUrlSchemes = parsed.registeredUrlSchemes || []
    form.appLinkHosts = parsed.appLinkHosts || []
    form.unverifiedHttpLinkHosts = parsed.unverifiedHttpLinkHosts || []
    form.unsignedSdkFrameworks = parsed.unsignedSdkFrameworks || []
    form.bonjourServices = parsed.bonjourServices || []
    form.foregroundServiceTypes = parsed.foregroundServiceTypes || []
    form.usesDeprecatedSafetyNet = Boolean(parsed.usesDeprecatedSafetyNet)
    form.locksOrientationOrNonResizable = Boolean(parsed.locksOrientationOrNonResizable)
    form.adTestModeIndicators = parsed.adTestModeIndicators || []
    if (!form.developerDomain && parsed.appLinkHosts && parsed.appLinkHosts.length > 0) {
      const ownHost = parsed.appLinkHosts.find(
        (h) => !/(google|facebook|firebase|stripe|onelink|app\.link)/i.test(h)
      )
      if (ownHost) form.developerDomain = ownHost
    }
    form.manifestKeys = parsed.manifestKeys
    hasAttKey.value = Boolean(parsed.manifestKeys.NSUserTrackingUsageDescription)
    hasEncryptionKey.value = Boolean(parsed.manifestKeys.ITSAppUsesNonExemptEncryption)
    hasSiwaEntitlement.value = parsed.entitlements.includes('com.apple.developer.applesignin')
    rawDepsText.value = parsed.rawDependencies.join('\n')
    message.success(`本地自动解析完成：${file.name}`)
    await handleScan()
  } catch (err: any) {
    message.error(err?.message || '文件解析失败，请确认文件格式有效')
  }
  return false
}

const runDemo = async (type: 'ios_violation' | 'android_eea_ad' | 'clean') => {
  if (type === 'ios_violation') {
    parsedFileName.value = 'DemoPayApp.ipa（模拟）'
    parsedSummary.value = ['平台：iOS (.ipa)', '包名：com.demo.iospay', '识别框架：3 个', '隐私清单：缺失']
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
    parsedFileName.value = 'DemoAdsApp.aab（模拟）'
    parsedSummary.value = ['平台：Android (.aab)', '包名：com.demo.androidads', 'targetSdk：33', '识别依赖：2 个']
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
    form.permissions = ['android.permission.QUERY_ALL_PACKAGES', 'android.permission.READ_MEDIA_IMAGES']
    form.nativeAbis = ['armeabi-v7a']
    form.hasNativeSoLibs = true
    form.usesCleartextTraffic = true
    rawDepsText.value = 'com.google.android.gms_play-services-ads:23.1.0\ncom.facebook.android_audience-network-sdk:6.17.0'
  } else {
    parsedFileName.value = 'CleanApp.ipa（模拟）'
    parsedSummary.value = ['平台：iOS (.ipa)', '包名：com.demo.cleanapp', '隐私清单：已包含', '识别框架：2 个']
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
  await handleScan()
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
    skipDomainProbe: !form.developerDomain?.trim() && !form.privacyPolicyUrl?.trim(),
  }
}

const computeScanDiff = (appId: string, currentCodes: string[]) => {
  const storageKey = `etd_compliance_last_scan_${appId}`
  try {
    const prevRaw = localStorage.getItem(storageKey)
    const currentSet = new Set(currentCodes)
    if (prevRaw) {
      const prevCodes: string[] = JSON.parse(prevRaw)
      const prevSet = new Set(prevCodes)
      const fixedCount = prevCodes.filter((c) => !currentSet.has(c)).length
      const addedCount = currentCodes.filter((c) => !prevSet.has(c)).length
      scanDiff.value = { fixedCount, addedCount, remainingCount: currentCodes.length }
    } else {
      scanDiff.value = null
    }
    localStorage.setItem(storageKey, JSON.stringify(currentCodes))
  } catch {
    scanDiff.value = null
  }
}

const handleScan = async () => {
  scanning.value = true
  try {
    const res = await runComplianceScan(buildPayload(), locale.value)
    report.value = res.data
    const failedCodes = (res.data?.findings || []).map((item) => item.ruleCode)
    computeScanDiff(res.data?.appIdentifier || form.appIdentifier, failedCodes)
    expandedFindings.value = failedCodes.slice(0, 3)
  } catch (err: any) {
    message.error(err?.message || '扫描请求失败，请确认 etd-business-compliance (8400) 已启动')
  } finally {
    scanning.value = false
  }
}

const handleLocaleChange = () => {
  loadRules()
  if (report.value) {
    handleScan()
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

const loadHistory = async () => {
  try {
    const res = await getComplianceScanHistory(undefined, 50)
    historyList.value = res.data || []
  } catch {
    historyList.value = []
  }
}

const loadPolicySources = async () => {
  try {
    const res = await getCompliancePolicySources()
    policySources.value = res.data || []
  } catch {
    policySources.value = []
  }
}

const handleCheckPolicies = async () => {
  checkingPolicies.value = true
  try {
    const res = await triggerPolicySourcesCheck()
    const items = res.data || []
    const changed = items.filter((i) => i.changed).length
    const failed = items.filter((i) => i.errorMessage).length
    message.success(`巡检完成：共 ${items.length} 个官方源，发现变更 ${changed} 个，异常 ${failed} 个`)
    await loadPolicySources()
  } catch (err: any) {
    message.error(err?.message || '巡检失败')
  } finally {
    checkingPolicies.value = false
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
  if (key === 'history') loadHistory()
  if (key === 'policy') loadPolicySources()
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
  color: #555;
  font-size: 13px;
}
.upload-box {
  margin-bottom: 12px;
}
.upload-title {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 600;
  color: #262626;
}
.upload-hint {
  margin: 0;
  font-size: 12px;
  color: #8c8c8c;
}
.parsed-alert {
  margin-bottom: 12px;
}
.demo-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.demo-label {
  font-size: 12px;
  color: #8c8c8c;
}
.step-title {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 12px;
  color: #262626;
}
.simple-checks {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}
.scan-btn {
  margin-bottom: 12px;
}
.advanced-collapse {
  margin-top: 4px;
  background: #fafafa;
  border-radius: 6px;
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
.finding-meta {
  margin: 0 0 8px;
  line-height: 1.6;
}
.official-link {
  margin-left: 10px;
  font-weight: 500;
}
.remediation-block {
  margin: 10px 0;
  padding: 12px;
  background: #fafafa;
  border: 1px solid #f0f0f0;
  border-radius: 6px;
}
.remediation-title {
  font-weight: 600;
  margin-bottom: 6px;
}
.markdown-rendered {
  line-height: 1.7;
  font-size: 13px;
  color: #262626;
}
.markdown-rendered :deep(.md-inline-code) {
  background: #f0f2f5;
  padding: 1px 5px;
  border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}
.markdown-rendered :deep(.md-code-block) {
  background: #1f2937;
  color: #f9fafb;
  padding: 10px 12px;
  border-radius: 6px;
  margin: 8px 0;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.5;
}
.appeal-hint {
  margin: 8px 0 0;
  color: #595959;
  font-size: 13px;
}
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
