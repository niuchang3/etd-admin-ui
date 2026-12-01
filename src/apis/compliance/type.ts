export interface ScanRequestDTO {
  platform: 'ios' | 'android'
  inputMode: 'binary' | 'config'
  appIdentifier: string
  appVersion?: string
  targetSdkVersion?: number
  developerDomain?: string
  targetMarkets: string[]
  hasPrivacyManifest: boolean
  manifestKeys: Record<string, string>
  entitlements: string[]
  skadnetworkIds: string[]
  rawDependencies: string[]
  adMobAppId?: string
  hasConsentModeV2Keys: boolean
  facebookAutoLogAppEventsEnabled: boolean
  businessGoodsType: 'DIGITAL_GOODS' | 'PHYSICAL_GOODS' | 'NONE'
  supportsAccountCreation: boolean
  hasAccountDeletionFlow: boolean
  hasMonetization: boolean
  hasDsaTraderVerified: boolean
  targetsChildrenUnder13: boolean
  skipDomainProbe: boolean
  permissions?: string[]
  debuggable?: boolean
  usesCleartextTraffic?: boolean
  allowBackup?: boolean
  nativeAbis?: string[]
  hasNativeSoLibs?: boolean
  atsAllowsArbitraryLoads?: boolean
  backgroundModes?: string[]
  querySchemes?: string[]
  hasSubscriptionModel?: boolean
  hasRestorePurchasesVerified?: boolean
  metaLduEnabled?: boolean
  iosBuildSdkVersion?: string
  declaredRequiredReasonApis?: string[]
  privacyPolicyUrl?: string
  hasUgcOrAiContent?: boolean
  hasContentModerationFlow?: boolean
}

export interface DetectedSdkVO {
  sdkCode: string
  sdkName: string
  sdkCategory: string
  matchedBy: string
  detectedVersion?: string
  minCompliantVersion?: string
  versionCompliant: boolean
  appAdsTxtDomain?: string
  skadnetworkIds?: string[]
}

export interface ComplianceFindingVO {
  ruleCode: string
  seoSlug?: string
  pillar: string
  severity: 'BLOCKER' | 'WARNING' | 'INFO'
  status?: 'FAILED' | 'PASSED'
  guidelineRef?: string
  officialDocUrl?: string
  title: string
  summary: string
  remediationStepsMd?: string
  appealHint?: string
  freePreview: boolean
  params?: Record<string, string>
}

export interface AppAdsTxtProbeVO {
  domain?: string
  appAdsTxtUrl?: string
  appAdsTxtReachable: boolean
  appAdsTxtHttpStatus: number
  robotsTxtBlockingAppAds: boolean
  foundAdDomains: string[]
  missingAdDomains: string[]
  errorMessage?: string
  privacyPolicyUrl?: string
  privacyPolicyHttps?: boolean
  privacyPolicyReachable?: boolean
  privacyPolicyHttpStatus?: number
  privacyPolicyError?: string
}

export interface ArtifactsBundleVO {
  applePrivacyManifestXml: string
  googleDataSafetyCsv: string
  missingSkAdNetworkXml: string
  reviewerNotesText: string
}

export interface ScanReportVO {
  releaseVersion: string
  platform: string
  appIdentifier: string
  appVersion?: string
  locale: string
  scannedAt: string
  blockerCount: number
  warningCount: number
  infoCount: number
  passedRuleCount: number
  detectedSdks: DetectedSdkVO[]
  unknownDependencies: string[]
  findings: ComplianceFindingVO[]
  passedChecks?: ComplianceFindingVO[]
  domainProbe?: AppAdsTxtProbeVO
  artifacts: ArtifactsBundleVO
}

export interface EngineStatusVO {
  releaseVersion: string
  loadedAt: string
  sdkCount: number
  ruleCount: number
}

export interface SdkCatalogItem {
  id: string | number
  sdkCode: string
  sdkName: string
  sdkCategory: string
  minCompliantVersion?: Record<string, string>
  appAdsTxtDomain?: string
  officialDocUrl?: string
  dataSafetyDocUrl?: string
  sourceRepoUrl?: string
  verifiedAt?: string
}

export interface RuleCatalogItem {
  id: string | number
  ruleCode: string
  seoSlug?: string
  pillar: string
  platform: string
  severity: string
  guidelineRef?: string
  officialDocUrl?: string
  evaluatorType: string
  targetMarkets: string[]
  freePreview: boolean
  title: string
  summary: string
  remediationStepsMd?: string
}

export interface UnknownSdkStatItem {
  id: string | number
  platform: string
  rawIdentifier: string
  hitCount: number
  lastSeenAt: string
}
