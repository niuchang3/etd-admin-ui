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
  detectedSecretTypes?: string[]
  unprotectedExportedComponents?: string[]
  debugSigned?: boolean
  devEndpoints?: string[]
  unaligned16KbSoLibs?: string[]
  checkDeepLinks?: boolean
  storeDescriptionText?: string
  verticalCategories?: string[]
  registeredUrlSchemes?: string[]
  appLinkHosts?: string[]
  unverifiedHttpLinkHosts?: string[]
  usPrivacySignalConfigured?: boolean
  adTestModeIndicators?: string[]
  usesStoreKit1?: boolean
  hasAssnV2Configured?: boolean
  hasGoogleExternalBillingDeclared?: boolean
  hasChinaIcpFiling?: boolean
  isGameApp?: boolean
  hasChinaGameIsbn?: boolean
  hasRegionalPrivacyCompliance?: boolean
  hasEaaAccessibilityChecked?: boolean
  unsignedSdkFrameworks?: string[]
  bonjourServices?: string[]
  isWebViewWrapper?: boolean
  hasDemoAccountReady?: boolean
  idfaCollectedAfterAtt?: boolean
  foregroundServiceTypes?: string[]
  usesDeprecatedSafetyNet?: boolean
  locksOrientationOrNonResizable?: boolean
  isNewPersonalPlayAccount?: boolean
  iosMinimumOsVersion?: string
  hasAiDataSharingDisclosure?: boolean
  requiresLoginWithoutGuestMode?: boolean
  iosIconHasAlphaChannel?: boolean
  hasProminentDisclosure?: boolean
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
  status?: 'FAILED' | 'PASSED' | 'SKIPPED'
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
  deepLinkWellKnownUrl?: string
  deepLinkReachable?: boolean
  deepLinkAppIdMatched?: boolean
  deepLinkError?: string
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
  skippedRuleCount?: number
  detectedSdks: DetectedSdkVO[]
  unknownDependencies: string[]
  findings: ComplianceFindingVO[]
  passedChecks?: ComplianceFindingVO[]
  skippedChecks?: ComplianceFindingVO[]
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

export interface ScanHistoryItem {
  id: string | number
  platform: string
  appIdentifier: string
  appVersion?: string
  releaseVersion: string
  blockerCount: number
  warningCount: number
  infoCount: number
  passedRuleCount: number
  detectedSdkCount: number
  complianceScore: number
  scannedAt: string
}

export interface PolicySourceItem {
  id: string | number
  sourceCode: string
  platform: string
  sourceType: string
  sourceUrl: string
  lastContentHash?: string
  lastCheckedAt?: string
  lastChangedAt?: string
}

export interface PolicySourceCheckResultItem {
  sourceCode: string
  platform: string
  sourceUrl: string
  httpStatus: number
  changed: boolean
  baselineInitialized: boolean
  currentHash?: string
  checkedAt: string
  errorMessage?: string
}
