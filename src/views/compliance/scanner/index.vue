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
                    <a-select-option value="CH">瑞士 (CH)</a-select-option>
                    <a-select-option value="CA">加拿大 (CA)</a-select-option>
                    <a-select-option value="AU">澳大利亚 (AU)</a-select-option>
                    <a-select-option value="JP">日本 (JP)</a-select-option>
                    <a-select-option value="KR">韩国 (KR)</a-select-option>
                    <a-select-option value="BR">巴西 (BR)</a-select-option>
                    <a-select-option value="SG">新加坡 (SG)</a-select-option>
                    <a-select-option value="TH">泰国 (TH)</a-select-option>
                    <a-select-option value="IN">印度 (IN)</a-select-option>
                    <a-select-option value="SA">沙特阿拉伯 (SA)</a-select-option>
                    <a-select-option value="AE">阿联酋 (AE)</a-select-option>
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
                  <a-checkbox v-model:checked="form.hasEaaAccessibilityChecked" v-if="form.targetMarkets.includes('EEA')">
                    已完成欧盟无障碍法案 (EAA) 自查
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasBrLgpdCompliance" v-if="form.targetMarkets.includes('BR')">
                    已完成巴西 LGPD 隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasJpAppiCompliance" v-if="form.targetMarkets.includes('JP')">
                    已完成日本 APPI 跨境传输披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasSeaPdpaCompliance" v-if="form.targetMarkets.includes('SG') || form.targetMarkets.includes('TH')">
                    已完成东南亚 PDPA（新加坡/泰国）隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasKrPipaCompliance" v-if="form.targetMarkets.includes('KR')">
                    已完成韩国 PIPA 分项同意与披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasInDpdpCompliance" v-if="form.targetMarkets.includes('IN')">
                    已完成印度 DPDP Act 隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasSaPdplCompliance" v-if="form.targetMarkets.includes('SA')">
                    已完成沙特阿拉伯 PDPL 隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasAePdplCompliance" v-if="form.targetMarkets.includes('AE')">
                    已完成阿联酋 UAE PDPL 隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasCaPipedaCompliance" v-if="form.targetMarkets.includes('CA')">
                    已完成加拿大 PIPEDA / 魁北克 Law 25 隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasAuPrivacyActCompliance" v-if="form.targetMarkets.includes('AU')">
                    已完成澳大利亚 Privacy Act / APP 隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasChFadpCompliance" v-if="form.targetMarkets.includes('CH')">
                    已完成瑞士 revFADP 隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasPlayCsaeCompliance" v-if="form.platform === 'android' && form.hasUgcOrAiContent">
                    已完成 Google Play 2025 CSAE 儿童安全标准声明
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasSubscriptionModel">
                    采用自动续费订阅模式
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasRestorePurchasesVerified" v-if="form.hasSubscriptionModel">
                    已核验“恢复购买”按钮与 EULA 链接
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasAssnV2Configured" v-if="form.platform === 'ios' && form.hasSubscriptionModel">
                    已配置 App Store Server Notifications V2
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasDemoAccountReady" v-if="form.platform === 'ios' && form.supportsAccountCreation">
                    已准备 Apple 审核专用演示账号（Guideline 2.1）
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.requiresLoginWithoutGuestMode" v-if="form.platform === 'ios' && form.supportsAccountCreation">
                    非核心账号功能强制登录且无游客模式（5.1.1(v) 风险）
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.idfaCollectedAfterAtt" v-if="form.platform === 'ios' && form.hasMonetization">
                    确认仅在用户同意 ATT 弹窗后才采集 IDFA
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.usPrivacySignalConfigured" v-if="form.targetMarkets.includes('US')">
                    已配置美国多州隐私（GPP / CCPA）信号
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.metaLduEnabled" v-if="form.targetMarkets.includes('US')">
                    已为美国区 Meta SDK 开启 LDU
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasWaMhmdaCompliance" v-if="form.targetMarkets.includes('US') && (form.verticalCategories || []).includes('HEALTH')">
                    已完成美国华盛顿州 MHMDA 健康隐私披露
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasUkAadcCompliance" v-if="form.targetMarkets.includes('UK')">
                    已完成英国 UK AADC 未成年人默认高隐私保护
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasAiDataSharingDisclosure" v-if="form.hasUgcOrAiContent">
                    已履行 Apple 5.1.2(i) 第三方 AI 数据共享告知与同意
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasEuAiActCompliance" v-if="form.hasUgcOrAiContent && form.targetMarkets.includes('EEA')">
                    已完成欧盟 AI Act 交互告知与合成内容标识
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.isNewPersonalPlayAccount" v-if="form.platform === 'android'">
                    属于新注册 Google Play 个人开发者账号
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasProminentDisclosure" v-if="form.platform === 'android'">
                    敏感权限已提供申请前显式披露（Prominent Disclosure）弹窗
                  </a-checkbox>
                  <a-checkbox
                    v-model:checked="form.hasGoogleExternalBillingDeclared"
                    v-if="form.platform === 'android' && form.businessGoodsType === 'DIGITAL_GOODS' && (form.targetMarkets.includes('EEA') || form.targetMarkets.includes('KR') || form.targetMarkets.includes('US'))"
                  >
                    已向 Google Play 报备外部支付（User Choice Billing / External Offers）
                  </a-checkbox>
                  <a-checkbox
                    v-model:checked="form.hasSca3ds2Verified"
                    v-if="form.targetMarkets.includes('EEA') || form.targetMarkets.includes('UK')"
                  >
                    欧盟/英国三方支付已开启原生强客户认证（SCA / EMV 3DS2）
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasMiniAppsOrDynamicCode">
                    应用内嵌入 HTML5 小程序 / 小游戏
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasMiniAppComplianceReady" v-if="form.hasMiniAppsOrDynamicCode">
                    已完成内嵌小程序年龄分级与 API 隔离
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasAgeRestrictedContent">
                    含 18+ 年龄限制内容（约会/AI 伴侣/位置共享等）
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasAgeAssuranceReady" v-if="form.hasAgeRestrictedContent">
                    已接入区域年龄验证（Age Assurance）
                  </a-checkbox>
                  <a-checkbox v-model:checked="form.hasXDeveloperPolicyCompliance">
                    如接入 X(Twitter) SDK，已确认遵守 X 开发者数据政策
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
                      <a-checkbox v-model:checked="form.skipDomainProbe">跳过在线域名探测</a-checkbox>
                    </a-space>
                  </a-form>
                </a-collapse-panel>
              </a-collapse>
            </a-card>
          </a-col>

          <a-col :xs="24" :lg="15">
            <a-card v-if="!report" :bordered="false" class="capability-overview-card">
              <template #title>
                <span>支持检测项全景概览（按平台与业务场景分类）</span>
              </template>
              <template #extra>
                <a-radio-group
                  v-model:value="overviewPlatform"
                  size="small"
                  button-style="solid"
                  @change="handleOverviewPlatformChange"
                >
                  <a-radio-button value="ios">
                    iOS / App Store ({{ overviewCatalog?.iosApplicableCount || 0 }})
                  </a-radio-button>
                  <a-radio-button value="android">
                    Android / Play ({{ overviewCatalog?.androidApplicableCount || 0 }})
                  </a-radio-button>
                  <a-radio-button value="all">
                    全部 ({{ overviewCatalog?.totalRuleCount || 0 }})
                  </a-radio-button>
                </a-radio-group>
              </template>
              <p class="overview-tip">
                拖入左侧 <code>.ipa / .apk / .aab</code> 安装包或点「演示」立即开始体检；下方场景与检测项均由后端分类治理表动态下发（点击卡片可查看明细）：
              </p>
              <a-row :gutter="[12, 12]">
                <a-col
                  v-for="group in overviewCatalog?.categories || []"
                  :key="group.categoryCode"
                  :xs="24"
                  :md="12"
                >
                  <div class="scenario-card" @click="jumpToRuleCatalog(overviewPlatform, group.categoryCode)">
                    <div class="scenario-card-header">
                      <span class="scenario-title">{{ group.name }}</span>
                      <a-space size="small">
                        <a-tag color="blue">{{ group.totalCount }} 项</a-tag>
                        <a-tag v-if="group.blockerCount > 0" color="red">必拒 {{ group.blockerCount }}</a-tag>
                      </a-space>
                    </div>
                    <p class="scenario-desc">{{ group.description }}</p>
                    <div class="scenario-preview-list">
                      <div v-for="item in group.rules.slice(0, 4)" :key="item.ruleCode" class="scenario-preview-item">
                        <a-tag :color="item.severity === 'BLOCKER' ? 'red' : 'orange'" class="mini-tag">
                          {{ item.severity === 'BLOCKER' ? '必拒' : '警告' }}
                        </a-tag>
                        <span class="preview-title">{{ item.title }}</span>
                      </div>
                      <div v-if="group.rules.length > 4" class="scenario-more">
                        查看全部 {{ group.totalCount }} 项检测明细 →
                      </div>
                    </div>
                  </div>
                </a-col>
              </a-row>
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
                  <a-space wrap size="small">
                    <a-input-search
                      v-model:value="reportKeyword"
                      placeholder="检索检测项/条款..."
                      allow-clear
                      size="small"
                      style="width: 180px"
                    />
                    <a-select v-model:value="reportPillarFilter" size="small" style="width: 120px">
                      <a-select-option value="all">全部场景</a-select-option>
                      <a-select-option value="STORE_READINESS">商店审核</a-select-option>
                      <a-select-option value="AD_SAFETY">广告防限流</a-select-option>
                      <a-select-option value="PAYMENT">支付合规</a-select-option>
                      <a-select-option value="PRIVACY_LAW">隐私与法规</a-select-option>
                      <a-select-option value="SECURITY_BINARY">安全与二进制</a-select-option>
                    </a-select>
                    <a-radio-group v-model:value="checkFilter" size="small" button-style="solid">
                      <a-radio-button value="all">全部 ({{ totalCheckedCount }})</a-radio-button>
                      <a-radio-button value="failed">风险项 ({{ report.findings.length }})</a-radio-button>
                      <a-radio-button value="passed">已通过 ({{ (report.passedChecks || []).length }})</a-radio-button>
                      <a-radio-button value="skipped">未检测 ({{ (report.skippedChecks || []).length }})</a-radio-button>
                    </a-radio-group>
                  </a-space>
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

              <a-card v-if="report.domainProbe" title="官网在线探测（app-ads.txt / 隐私政策 / Deep Link）" :bordered="false" class="section-card">
                <a-descriptions :column="2" size="small" bordered>
                  <template v-if="report.domainProbe.appAdsTxtUrl">
                    <a-descriptions-item label="app-ads.txt 地址">{{ report.domainProbe.appAdsTxtUrl }}</a-descriptions-item>
                    <a-descriptions-item label="app-ads.txt 状态">
                      <a-tag :color="report.domainProbe.appAdsTxtReachable ? 'green' : 'red'">
                        HTTP {{ report.domainProbe.appAdsTxtHttpStatus || '不可达' }}
                      </a-tag>
                    </a-descriptions-item>
                    <a-descriptions-item label="robots.txt 拦截">
                      <a-tag :color="report.domainProbe.robotsTxtBlockingAppAds ? 'red' : 'green'">
                        {{ report.domainProbe.robotsTxtBlockingAppAds ? '已拦截（高危）' : '未拦截' }}
                      </a-tag>
                    </a-descriptions-item>
                    <a-descriptions-item label="缺失授权广告商">
                      {{ (report.domainProbe.missingAdDomains || []).join(', ') || '无' }}
                    </a-descriptions-item>
                  </template>
                  <template v-if="report.domainProbe.privacyPolicyUrl">
                    <a-descriptions-item label="隐私政策链接">{{ report.domainProbe.privacyPolicyUrl }}</a-descriptions-item>
                    <a-descriptions-item label="隐私政策探测">
                      <a-tag :color="report.domainProbe.privacyPolicyReachable && report.domainProbe.privacyPolicyHttps ? 'green' : 'red'">
                        {{
                          report.domainProbe.privacyPolicyReachable
                            ? `HTTPS 正常 (HTTP ${report.domainProbe.privacyPolicyHttpStatus})`
                            : report.domainProbe.privacyPolicyError || '不可达'
                        }}
                      </a-tag>
                    </a-descriptions-item>
                    <a-descriptions-item
                      v-if="report.domainProbe.privacyPolicyReachable"
                      label="隐私政策未披露 SDK"
                      :span="2"
                    >
                      <template v-if="(report.domainProbe.privacyPolicyMissingSdkMentions || []).length">
                        <a-tag
                          v-for="sdk in report.domainProbe.privacyPolicyMissingSdkMentions"
                          :key="sdk"
                          color="orange"
                        >
                          {{ sdk }}
                        </a-tag>
                      </template>
                      <a-tag v-else color="green">已核对通过（或 SPA 页面跳过）</a-tag>
                    </a-descriptions-item>
                  </template>
                  <template v-if="report.domainProbe.deepLinkWellKnownUrl">
                    <a-descriptions-item label="Deep Link 配置地址">{{ report.domainProbe.deepLinkWellKnownUrl }}</a-descriptions-item>
                    <a-descriptions-item label="Deep Link 校验">
                      <a-tag :color="report.domainProbe.deepLinkReachable && report.domainProbe.deepLinkAppIdMatched ? 'green' : 'red'">
                        {{
                          report.domainProbe.deepLinkReachable && report.domainProbe.deepLinkAppIdMatched
                            ? '可达且包名匹配'
                            : report.domainProbe.deepLinkError || '未通过'
                        }}
                      </a-tag>
                    </a-descriptions-item>
                  </template>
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
                  <a-tab-pane key="csv" tab="谷歌数据安全参考表 (Data Safety CSV)">
                    <a-alert
                      type="info"
                      show-icon
                      style="margin-bottom: 10px"
                      message="该 CSV 为基于包内 SDK 汇总生成的预填参考清单；导入 Play Console 前请对照官方最新导出模板核对各细项 Question ID。"
                    />
                    <a-space class="artifact-actions">
                      <a-button size="small" @click="copyText(report.artifacts.googleDataSafetyCsv)">复制内容</a-button>
                      <a-button size="small" type="primary" @click="downloadFile('data_safety_reference.csv', report.artifacts.googleDataSafetyCsv)">下载参考 CSV</a-button>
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
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import {
  getComplianceCatalog,
  getComplianceEngineStatus,
  reloadComplianceEngine,
  runComplianceScan,
} from '@/apis/compliance'
import type {
  ComplianceCatalogVO,
  EngineStatusVO,
  ScanReportVO,
  ScanRequestDTO,
} from '@/apis/compliance/type'
import { parseAppPackageInWorker } from '@/utils/appPackageParserClient'

const router = useRouter()
const locale = ref<'zh' | 'en'>('zh')
const scanning = ref(false)
const reloading = ref(false)
const engineStatus = ref<EngineStatusVO | null>(null)
const report = ref<ScanReportVO | null>(null)
const scanDiff = ref<{ fixedCount: number; addedCount: number; remainingCount: number } | null>(null)
const checkFilter = ref<'all' | 'failed' | 'passed' | 'skipped'>('all')
const reportPillarFilter = ref<string>('all')
const reportKeyword = ref('')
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
  let base = [...failed, ...passed, ...skipped]
  if (checkFilter.value === 'failed') base = failed
  else if (checkFilter.value === 'passed') base = passed
  else if (checkFilter.value === 'skipped') base = skipped

  const kw = reportKeyword.value.trim().toLowerCase()
  return base.filter((item) => {
    if (reportPillarFilter.value !== 'all' && item.pillar !== reportPillarFilter.value) return false
    if (!kw) return true
    return (
      item.title.toLowerCase().includes(kw) ||
      item.ruleCode.toLowerCase().includes(kw) ||
      (item.guidelineRef || '').toLowerCase().includes(kw)
    )
  })
})

const overviewCatalog = ref<ComplianceCatalogVO | null>(null)
const overviewPlatform = ref<'ios' | 'android' | 'all'>('ios')

const loadOverviewCatalog = async () => {
  try {
    const res = await getComplianceCatalog(overviewPlatform.value, locale.value)
    overviewCatalog.value = res.data
  } catch {
    // ignore
  }
}

const handleOverviewPlatformChange = () => {
  loadOverviewCatalog()
}

const jumpToRuleCatalog = (platform: 'ios' | 'android' | 'all', categoryCode: string) => {
  router.push({
    path: '/compliance/catalog',
    query: { platform, category: categoryCode },
  })
}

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
  detectedRequiredReasonApis: [],
  missingPurposeStrings: [],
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
  hasSca3ds2Verified: false,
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
  hasServiceMissingFgsType: false,
  detectedPrivateApiSymbols: [],
  templateSpamIndicators: [],
  hasMiniAppsOrDynamicCode: false,
  hasMiniAppComplianceReady: false,
  hasAgeRestrictedContent: false,
  hasAgeAssuranceReady: false,
  asiSecurityFindings: [],
  packageSizeBytes: 0,
  hasEuAiActCompliance: false,
  hasUkAadcCompliance: false,
  hasWaMhmdaCompliance: false,
  hasBrLgpdCompliance: false,
  hasJpAppiCompliance: false,
  hasSeaPdpaCompliance: false,
  hasKrPipaCompliance: false,
  hasInDpdpCompliance: false,
  hasSaPdplCompliance: false,
  hasXDeveloperPolicyCompliance: false,
})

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

const handleFileDrop = async (file: File) => {
  const hideLoading = message.loading(`正在本地后台解析 ${file.name}（绝不上传原包）...`, 0)
  try {
    const parsed = await parseAppPackageInWorker(file)
    hideLoading()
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
    form.detectedRequiredReasonApis = parsed.detectedRequiredReasonApis || []
    form.missingPurposeStrings = parsed.missingPurposeStrings || []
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
    form.hasServiceMissingFgsType = Boolean(parsed.hasServiceMissingFgsType)
    form.usesDeprecatedSafetyNet = Boolean(parsed.usesDeprecatedSafetyNet)
    form.locksOrientationOrNonResizable = Boolean(parsed.locksOrientationOrNonResizable)
    form.adTestModeIndicators = parsed.adTestModeIndicators || []
    form.asiSecurityFindings = parsed.asiSecurityFindings || []
    form.detectedPrivateApiSymbols = parsed.detectedPrivateApiSymbols || []
    form.templateSpamIndicators = parsed.templateSpamIndicators || []
    form.usesStoreKit1 = Boolean(parsed.usesStoreKit1)
    form.isWebViewWrapper = Boolean(parsed.isWebViewWrapper)
    form.binaryHygieneFlags = parsed.binaryHygieneFlags || []
    form.packageSizeBytes = parsed.packageSizeBytes || 0
    if (!form.developerDomain && parsed.appLinkHosts && parsed.appLinkHosts.length > 0) {
      const ownHost = parsed.appLinkHosts.find(
        (h) => !/(google|facebook|firebase|stripe|onelink|app\.link)/i.test(h)
      )
      if (ownHost) form.developerDomain = ownHost
    }
    form.manifestKeys = parsed.manifestKeys
    form.entitlements = parsed.entitlements
    hasAttKey.value = Boolean(parsed.manifestKeys.NSUserTrackingUsageDescription)
    hasEncryptionKey.value = Boolean(parsed.manifestKeys.ITSAppUsesNonExemptEncryption)
    hasSiwaEntitlement.value = parsed.entitlements.includes('com.apple.developer.applesignin')
    rawDepsText.value = parsed.rawDependencies.join('\n')
    message.success(`本地自动解析完成：${file.name}`)
    await handleScan()
  } catch (err: any) {
    hideLoading()
    message.error(err?.message || '文件解析失败，请确认文件格式有效')
  }
  return false
}

const resetParsedTechnicalFields = () => {
  form.manifestKeys = {}
  form.entitlements = []
  form.skadnetworkIds = []
  form.permissions = []
  form.nativeAbis = []
  form.hasNativeSoLibs = false
  form.debuggable = false
  form.usesCleartextTraffic = false
  form.allowBackup = false
  form.atsAllowsArbitraryLoads = false
  form.backgroundModes = []
  form.querySchemes = []
  form.iosBuildSdkVersion = ''
  form.iosMinimumOsVersion = ''
  form.iosIconHasAlphaChannel = false
  form.declaredRequiredReasonApis = []
  form.detectedRequiredReasonApis = []
  form.missingPurposeStrings = []
  form.detectedSecretTypes = []
  form.unprotectedExportedComponents = []
  form.debugSigned = false
  form.devEndpoints = []
  form.unaligned16KbSoLibs = []
  form.registeredUrlSchemes = []
  form.appLinkHosts = []
  form.unverifiedHttpLinkHosts = []
  form.unsignedSdkFrameworks = []
  form.bonjourServices = []
  form.foregroundServiceTypes = []
  form.hasServiceMissingFgsType = false
  form.usesDeprecatedSafetyNet = false
  form.locksOrientationOrNonResizable = false
  form.adTestModeIndicators = []
  form.asiSecurityFindings = []
  form.detectedPrivateApiSymbols = []
  form.templateSpamIndicators = []
  form.usesStoreKit1 = false
  form.isWebViewWrapper = false
  form.binaryHygieneFlags = []
  form.packageSizeBytes = 0
}

const runDemo = async (type: 'ios_violation' | 'android_eea_ad' | 'clean') => {
  resetParsedTechnicalFields()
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
  const manifestKeys: Record<string, string> = { ...(form.manifestKeys || {}) }
  if (hasAttKey.value) {
    if (!manifestKeys.NSUserTrackingUsageDescription) {
      manifestKeys.NSUserTrackingUsageDescription = 'Used to deliver personalized ads.'
    }
  } else {
    delete manifestKeys.NSUserTrackingUsageDescription
  }
  if (hasEncryptionKey.value) {
    if (!manifestKeys.ITSAppUsesNonExemptEncryption) {
      manifestKeys.ITSAppUsesNonExemptEncryption = 'false'
    }
  } else {
    delete manifestKeys.ITSAppUsesNonExemptEncryption
  }

  const entitlementSet = new Set<string>(form.entitlements || [])
  if (hasSiwaEntitlement.value) {
    entitlementSet.add('com.apple.developer.applesignin')
  } else {
    entitlementSet.delete('com.apple.developer.applesignin')
  }

  const deps = rawDepsText.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const noProbeTarget = !form.developerDomain?.trim() && !form.privacyPolicyUrl?.trim()
  return {
    ...form,
    manifestKeys,
    entitlements: Array.from(entitlementSet),
    rawDependencies: deps,
    skipDomainProbe: Boolean(form.skipDomainProbe) || noProbeTarget,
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
  loadOverviewCatalog()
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

const handleReloadEngine = async () => {
  reloading.value = true
  try {
    const res = await reloadComplianceEngine()
    engineStatus.value = res.data
    await loadOverviewCatalog()
    message.success(`规则引擎已热刷新至版本 ${res.data.releaseVersion}`)
  } catch (err: any) {
    message.error(err?.message || '热刷新失败')
  } finally {
    reloading.value = false
  }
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
  loadOverviewCatalog()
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
.capability-overview-card {
  min-height: 420px;
}
.overview-tip {
  margin: 0 0 14px;
  font-size: 13px;
  color: #595959;
}
.scenario-card {
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  padding: 12px 14px;
  background: #fafafa;
  cursor: pointer;
  height: 100%;
  transition: all 0.2s ease;
}
.scenario-card:hover {
  border-color: #1677ff;
  background: #f0f7ff;
}
.scenario-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.scenario-title {
  font-size: 14px;
  font-weight: 600;
  color: #1f1f1f;
}
.scenario-desc {
  margin: 0 0 10px;
  font-size: 12px;
  color: #8c8c8c;
  line-height: 1.5;
}
.scenario-preview-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.scenario-preview-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #262626;
}
.mini-tag {
  margin-right: 0;
  font-size: 11px;
  line-height: 16px;
  padding: 0 4px;
}
.preview-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.scenario-more {
  margin-top: 4px;
  font-size: 12px;
  color: #1677ff;
  font-weight: 500;
}
.catalog-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}
.catalog-collapse {
  background: #fff;
}
.group-desc-inline {
  font-size: 12px;
  color: #8c8c8c;
  font-weight: 400;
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
