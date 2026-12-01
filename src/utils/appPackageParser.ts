import { unzipSync, strFromU8 } from 'fflate'
import { parseBinaryPlist, type PlistValue } from './binaryPlistParser'
import { parseAabProtobufManifest, type ParsedAndroidManifestData } from './aabManifestParser'

export interface ParsedAppMetadata {
  fileName: string
  platform: 'ios' | 'android'
  inputMode: 'binary' | 'config'
  appIdentifier: string
  appVersion: string
  targetSdkVersion?: number
  hasPrivacyManifest: boolean
  manifestKeys: Record<string, string>
  entitlements: string[]
  skadnetworkIds: string[]
  rawDependencies: string[]
  adMobAppId: string
  hasConsentModeV2Keys: boolean
  facebookAutoLogAppEventsEnabled: boolean
  permissions: string[]
  debuggable: boolean
  usesCleartextTraffic: boolean
  allowBackup: boolean
  nativeAbis: string[]
  hasNativeSoLibs: boolean
  atsAllowsArbitraryLoads: boolean
  backgroundModes: string[]
  querySchemes: string[]
  iosBuildSdkVersion?: string
  declaredRequiredReasonApis?: string[]
  detectedRequiredReasonApis?: string[]
  missingPurposeStrings?: string[]
  detectedSecretTypes?: string[]
  unprotectedExportedComponents?: string[]
  debugSigned?: boolean
  devEndpoints?: string[]
  unaligned16KbSoLibs?: string[]
  registeredUrlSchemes?: string[]
  appLinkHosts?: string[]
  unverifiedHttpLinkHosts?: string[]
  adTestModeIndicators?: string[]
  unsignedSdkFrameworks?: string[]
  bonjourServices?: string[]
  foregroundServiceTypes?: string[]
  usesDeprecatedSafetyNet?: boolean
  locksOrientationOrNonResizable?: boolean
  iosMinimumOsVersion?: string
  iosIconHasAlphaChannel?: boolean
  hasServiceMissingFgsType?: boolean
  packageSizeBytes?: number
  asiSecurityFindings?: string[]
  detectedPrivateApiSymbols?: string[]
  templateSpamIndicators?: string[]
  usesStoreKit1?: boolean
  isWebViewWrapper?: boolean
  binaryHygieneFlags?: string[]
  autoSummary: string[]
}

const CONSENT_V2_ANDROID_KEYS = [
  'google_analytics_default_allow_analytics_storage',
  'google_analytics_default_allow_ad_storage',
  'google_analytics_default_allow_ad_user_data',
  'google_analytics_default_allow_ad_personalization_signals',
]

const CONSENT_V2_IOS_KEYS = [
  'GOOGLE_ANALYTICS_DEFAULT_ALLOW_ANALYTICS_STORAGE',
  'GOOGLE_ANALYTICS_DEFAULT_ALLOW_AD_STORAGE',
  'GOOGLE_ANALYTICS_DEFAULT_ALLOW_AD_USER_DATA',
  'GOOGLE_ANALYTICS_DEFAULT_ALLOW_AD_PERSONALIZATION_SIGNALS',
]

const extractPrintableStrings = (bytes: Uint8Array): string => {
  const latin = strFromU8(bytes, true)
  const utf16Matches: string[] = []
  let current = ''
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const lo = bytes[i]
    const hi = bytes[i + 1]
    if (hi === 0 && lo >= 32 && lo <= 126) {
      current += String.fromCharCode(lo)
    } else {
      if (current.length >= 4) {
        utf16Matches.push(current)
      }
      current = ''
    }
  }
  if (current.length >= 4) {
    utf16Matches.push(current)
  }
  return `${latin}\n${utf16Matches.join('\n')}`
}

const extractPlistStringValue = (xml: string, key: string): string => {
  const regex = new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`)
  const match = xml.match(regex)
  return match ? match[1].trim() : ''
}

const isPlistDict = (val: PlistValue | undefined): val is { [key: string]: PlistValue } =>
  val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Uint8Array)

const IOS_STATIC_SDK_SIGNATURES: Array<{ pattern: string; dep: string }> = [
  { pattern: 'GADMobileAds', dep: 'GoogleMobileAds' },
  { pattern: 'UMPRequestParameters', dep: 'UserMessagingPlatform' },
  { pattern: 'FIRAnalytics', dep: 'FirebaseAnalytics' },
  { pattern: 'FIRCrashlytics', dep: 'FirebaseCrashlytics' },
  { pattern: 'FIRMessaging', dep: 'FirebaseMessaging' },
  { pattern: 'FBSDKCoreKit', dep: 'FBSDKCoreKit' },
  { pattern: 'FBSDKLoginKit', dep: 'FBSDKLoginKit' },
  { pattern: 'STPPaymentSheet', dep: 'StripePaymentSheet' },
  { pattern: 'AppsFlyerLib', dep: 'AppsFlyerLib' },
  { pattern: 'ADJConfig', dep: 'AdjustSdk' },
  { pattern: 'ALSdk', dep: 'AppLovinSDK' },
  { pattern: 'PAGConfig', dep: 'PAGAdSDK' },
  { pattern: 'UADSMetaData', dep: 'UnityAds' },
  { pattern: 'RCPurchases', dep: 'RevenueCat' },
  { pattern: 'SentrySDK', dep: 'Sentry' },
  { pattern: 'OneSignalFramework', dep: 'OneSignal' },
  { pattern: 'MixpanelInstance', dep: 'Mixpanel' },
  { pattern: 'AMPLITUDE_API_KEY', dep: 'Amplitude' },
  { pattern: 'IronSource', dep: 'IronSource' },
  { pattern: 'AdyenDropIn', dep: 'Adyen' },
  { pattern: 'AirwallexPayment', dep: 'Airwallex' },
  { pattern: 'RazorpayCheckout', dep: 'Razorpay' },
]

const IOS_PRIVATE_API_SYMBOLS = [
  '_LSApplicationWorkspace',
  'allInstalledApplications',
  'openApplicationWithBundleID:',
  'UIWebView',
  '_performMemoryWarning',
  'setStatusBarStyle:',
  'CTTelephonyNetworkInfoPrivate',
]

const MAX_IOS_BINARY_SCAN_BYTES = 40 * 1024 * 1024

const IOS_PURPOSE_STRING_SYMBOLS: Array<{ symbol: string; keys: string[] }> = [
  { symbol: 'AVCaptureDevice', keys: ['NSCameraUsageDescription'] },
  {
    symbol: 'CLLocationManager',
    keys: ['NSLocationWhenInUseUsageDescription', 'NSLocationAlwaysAndWhenInUseUsageDescription'],
  },
  { symbol: 'PHPhotoLibrary', keys: ['NSPhotoLibraryUsageDescription'] },
  { symbol: 'CNContactStore', keys: ['NSContactsUsageDescription'] },
  { symbol: 'CBCentralManager', keys: ['NSBluetoothAlwaysUsageDescription'] },
  { symbol: 'LAContext', keys: ['NSFaceIDUsageDescription'] },
  { symbol: 'EKEventStore', keys: ['NSCalendarsUsageDescription', 'NSCalendarsFullAccessUsageDescription'] },
  { symbol: 'SFSpeechRecognizer', keys: ['NSSpeechRecognitionUsageDescription'] },
]

const IOS_REQUIRED_REASON_API_SYMBOLS: Array<{ category: string; symbols: string[] }> = [
  { category: 'NSPrivacyAccessedAPICategoryUserDefaults', symbols: ['NSUserDefaults'] },
  { category: 'NSPrivacyAccessedAPICategorySystemBootTime', symbols: ['systemUptime', 'mach_absolute_time'] },
  {
    category: 'NSPrivacyAccessedAPICategoryFileTimestamp',
    symbols: ['NSFileModificationDate', 'NSFileCreationDate'],
  },
  {
    category: 'NSPrivacyAccessedAPICategoryDiskSpace',
    symbols: ['volumeAvailableCapacityKey', 'NSFileSystemFreeSize'],
  },
  { category: 'NSPrivacyAccessedAPICategoryActiveKeyboards', symbols: ['activeInputModes'] },
]

const scanIosMainBinary = (
  bytes: Uint8Array,
  manifestKeys: Record<string, string>,
  rawDependencies: Set<string>,
  detectedPrivateApiSymbols: Set<string>,
  templateSpamIndicators: Set<string>,
  detectedRequiredReasonApis: Set<string>,
  missingPurposeStrings: Set<string>
): { usesStoreKit1: boolean; isWebViewWrapper: boolean } => {
  const text = strFromU8(bytes, true)
  for (const sig of IOS_STATIC_SDK_SIGNATURES) {
    if (text.includes(sig.pattern)) {
      rawDependencies.add(sig.dep)
    }
  }
  for (const sym of IOS_PRIVATE_API_SYMBOLS) {
    if (text.includes(sym)) {
      detectedPrivateApiSymbols.add(sym)
    }
  }
  for (const check of IOS_PURPOSE_STRING_SYMBOLS) {
    if (text.includes(check.symbol)) {
      const hasAnyKey = check.keys.some((k) => Boolean(manifestKeys[k] && manifestKeys[k].trim()))
      if (!hasAnyKey) {
        missingPurposeStrings.add(check.keys[0])
      }
    }
  }
  for (const apiGroup of IOS_REQUIRED_REASON_API_SYMBOLS) {
    if (apiGroup.symbols.some((s) => text.includes(s))) {
      detectedRequiredReasonApis.add(apiGroup.category)
    }
  }
  const hasSk1 = text.includes('SKPaymentQueue') || text.includes('SKProductsRequest')
  const hasSk2 = text.includes('StoreKit') && (text.includes('Product.products') || text.includes('Transaction.updates'))
  const usesStoreKit1 = hasSk1 && !hasSk2

  const hasWebView = text.includes('WKWebView')
  const nativeUiHints = ['UITableViewController', 'UICollectionViewController', 'SwiftUI', 'AVPlayer', 'MKMapView']
  const nativeCount = nativeUiHints.filter((h) => text.includes(h)).length
  const isWebViewWrapper = hasWebView && nativeCount === 0 && bytes.length < 3 * 1024 * 1024

  if (/webviewgold|appmySite|gonative|median\.co/i.test(text)) {
    templateSpamIndicators.add('commercial webview wrapper template signature')
  }
  if (/JPEngine|JSPatch|MSCodePush|Rollout\.io/i.test(text)) {
    templateSpamIndicators.add('dynamic hotfix / bait-and-switch framework signature (Guideline 2.5.2 / 2.5.19)')
  }
  return { usesStoreKit1, isWebViewWrapper }
}

const applyBinaryInfoPlist = (
  dict: { [key: string]: PlistValue },
  ctx: {
    appIdentifier: string
    appVersion: string
    executableName: string
    adMobAppId: string
    hasConsentModeV2Keys: boolean
    facebookAutoLogAppEventsEnabled: boolean
    atsAllowsArbitraryLoads: boolean
    iosBuildSdkVersion: string
    iosMinimumOsVersion: string
    manifestKeys: Record<string, string>
    skadnetworkIds: Set<string>
    backgroundModes: Set<string>
    querySchemes: Set<string>
    registeredUrlSchemes: Set<string>
    bonjourServices: Set<string>
  }
) => {
  if (typeof dict.CFBundleIdentifier === 'string' && dict.CFBundleIdentifier.trim()) {
    ctx.appIdentifier = dict.CFBundleIdentifier.trim()
  }
  if (typeof dict.CFBundleShortVersionString === 'string' && dict.CFBundleShortVersionString.trim()) {
    ctx.appVersion = dict.CFBundleShortVersionString.trim()
  }
  if (typeof dict.CFBundleExecutable === 'string' && dict.CFBundleExecutable.trim()) {
    ctx.executableName = dict.CFBundleExecutable.trim()
  }
  if (typeof dict.GADApplicationIdentifier === 'string') {
    ctx.adMobAppId = dict.GADApplicationIdentifier.trim()
  }
  if (typeof dict.MinimumOSVersion === 'string') {
    ctx.iosMinimumOsVersion = dict.MinimumOSVersion.trim()
  }
  if (typeof dict.DTPlatformVersion === 'string' && dict.DTPlatformVersion.trim()) {
    ctx.iosBuildSdkVersion = dict.DTPlatformVersion.trim()
  } else if (typeof dict.DTSDKName === 'string') {
    const sdkVerMatch = dict.DTSDKName.match(/([0-9]+\.[0-9]+)/)
    if (sdkVerMatch) ctx.iosBuildSdkVersion = sdkVerMatch[1]
  }
  for (const [k, v] of Object.entries(dict)) {
    if (k.startsWith('NS') && k.endsWith('UsageDescription') && typeof v === 'string') {
      ctx.manifestKeys[k] = v.trim()
    }
  }
  if (dict.ITSAppUsesNonExemptEncryption !== undefined) {
    ctx.manifestKeys.ITSAppUsesNonExemptEncryption = String(dict.ITSAppUsesNonExemptEncryption)
  }
  if (typeof dict.NSAdvertisingAttributionReportEndpoint === 'string') {
    ctx.manifestKeys.NSAdvertisingAttributionReportEndpoint = dict.NSAdvertisingAttributionReportEndpoint.trim()
  }
  if (isPlistDict(dict.NSAppTransportSecurity)) {
    ctx.atsAllowsArbitraryLoads = dict.NSAppTransportSecurity.NSAllowsArbitraryLoads === true
  }
  if (dict.FacebookAutoLogAppEventsEnabled !== undefined) {
    ctx.facebookAutoLogAppEventsEnabled = dict.FacebookAutoLogAppEventsEnabled !== false
  }
  ctx.hasConsentModeV2Keys = CONSENT_V2_IOS_KEYS.every((k) => dict[k] !== undefined)

  if (Array.isArray(dict.UIBackgroundModes)) {
    for (const m of dict.UIBackgroundModes) {
      if (typeof m === 'string' && m.trim()) ctx.backgroundModes.add(m.trim())
    }
  }
  if (Array.isArray(dict.LSApplicationQueriesSchemes)) {
    for (const s of dict.LSApplicationQueriesSchemes) {
      if (typeof s === 'string' && s.trim()) ctx.querySchemes.add(s.trim().toLowerCase())
    }
  }
  if (Array.isArray(dict.SKAdNetworkItems)) {
    for (const item of dict.SKAdNetworkItems) {
      if (isPlistDict(item) && typeof item.SKAdNetworkIdentifier === 'string') {
        ctx.skadnetworkIds.add(item.SKAdNetworkIdentifier.trim().toLowerCase())
      }
    }
  }
  if (Array.isArray(dict.CFBundleURLTypes)) {
    for (const urlType of dict.CFBundleURLTypes) {
      if (isPlistDict(urlType) && Array.isArray(urlType.CFBundleURLSchemes)) {
        for (const scheme of urlType.CFBundleURLSchemes) {
          if (typeof scheme === 'string' && scheme.trim()) {
            ctx.registeredUrlSchemes.add(scheme.trim())
          }
        }
      }
    }
  }
  if (Array.isArray(dict.NSBonjourServices)) {
    for (const svc of dict.NSBonjourServices) {
      if (typeof svc === 'string' && svc.trim()) ctx.bonjourServices.add(svc.trim())
    }
  }
}

const collectIosPlistHygieneFlags = (
  plist: { [key: string]: PlistValue },
  rawText: string,
  ctx: {
    manifestKeys: Record<string, string>
    backgroundModes: Set<string>
    querySchemes: Set<string>
    registeredUrlSchemes: Set<string>
  },
  flags: Set<string>
): void => {
  if (plist.UIFileSharingEnabled === true) {
    flags.add('IOS_UI_FILE_SHARING_ENABLED:UIFileSharingEnabled=true')
  }
  if (plist.UIRequiresFullScreen === true) {
    flags.add('IOS_SUPPRESS_STATUS_BAR_OR_IPAD_MULTITASKING:UIRequiresFullScreen=true')
  }
  if (!plist.UILaunchStoryboardName && !plist.UILaunchScreen) {
    flags.add('IOS_LAUNCH_STORYBOARD_MISSING:UILaunchStoryboardName/UILaunchScreen missing')
  }
  if (!plist.CFBundleIcons && !plist.CFBundleIconName && !plist.CFBundleIconFiles) {
    flags.add('IOS_MISSING_BUNDLE_ICON:CFBundleIcons/CFBundleIconName missing')
  }
  if (Array.isArray(plist.UIRequiredDeviceCapabilities) && !plist.UIRequiredDeviceCapabilities.includes('arm64')) {
    flags.add('IOS_REQUIRED_DEVICE_CAP_ARM64_MISSING:UIRequiredDeviceCapabilities missing arm64')
  }
  if (Array.isArray(plist.LSApplicationQueriesSchemes) && plist.LSApplicationQueriesSchemes.length > 50) {
    flags.add(`IOS_LS_QUERY_SCHEMES_OVER_50:${plist.LSApplicationQueriesSchemes.length} schemes (>50)`)
  }
  if (ctx.manifestKeys.NSLocationAlwaysUsageDescription && !ctx.manifestKeys.NSLocationAlwaysAndWhenInUseUsageDescription) {
    flags.add('IOS_LOCATION_ALWAYS_WITHOUT_WHEN_IN_USE:NSLocationAlwaysAndWhenInUseUsageDescription missing')
  }
  const hasBgFetch = ctx.backgroundModes.has('fetch') || ctx.backgroundModes.has('processing')
  if (hasBgFetch && !Array.isArray(plist.BGTaskSchedulerPermittedIdentifiers)) {
    flags.add('IOS_BACKGROUND_FETCH_WITHOUT_BG_SCHEDULER:BGTaskSchedulerPermittedIdentifiers missing')
  }
  const ats = plist.NSAppTransportSecurity
  if (isPlistDict(ats)) {
    if (ats.NSAllowsArbitraryLoadsInWebContent === true) {
      flags.add('IOS_ATS_ALLOWS_IN_WEB_CONTENT:NSAllowsArbitraryLoadsInWebContent=true')
    }
    if (ats.NSAllowsLocalNetworking === true && !ctx.manifestKeys.NSLocalNetworkUsageDescription) {
      flags.add('IOS_ATS_ALLOWS_LOCAL_NETWORKING_AUDIT:NSAllowsLocalNetworking=true without NSLocalNetworkUsageDescription')
    }
    if (isPlistDict(ats.NSExceptionDomains)) {
      const insecureDomains: string[] = []
      const weakTlsDomains: string[] = []
      for (const [domain, cfg] of Object.entries(ats.NSExceptionDomains)) {
        if (isPlistDict(cfg)) {
          if (cfg.NSExceptionAllowsInsecureHTTPLoads === true || cfg.NSTemporaryExceptionAllowsInsecureHTTPLoads === true) {
            insecureDomains.push(domain)
          }
          const minTls = String(cfg.NSExceptionMinimumTLSVersion || '')
          if (minTls === 'TLSv1.0' || minTls === 'TLSv1.1') {
            weakTlsDomains.push(`${domain}(${minTls})`)
          }
        }
      }
      if (insecureDomains.length > 0) {
        flags.add(`IOS_ATS_EXCEPTION_DOMAINS_HTTP:${insecureDomains.slice(0, 5).join(', ')}`)
      }
      if (weakTlsDomains.length > 0) {
        flags.add(`IOS_WEAK_TLS_MIN_VERSION:${weakTlsDomains.slice(0, 5).join(', ')}`)
      }
    }
  }
  const reservedSchemes = new Set(['http', 'https', 'tel', 'mailto', 'sms', 'facetime', 'maps'])
  const badSchemes = Array.from(ctx.registeredUrlSchemes).filter((s) => reservedSchemes.has(s.toLowerCase()))
  if (badSchemes.length > 0) {
    flags.add(`IOS_SCHEME_DUPLICATE_OR_SYSTEM_CONFLICT:${badSchemes.join(', ')}`)
  }
  if (Array.isArray(plist.SKAdNetworkItems)) {
    const invalidIds: string[] = []
    for (const item of plist.SKAdNetworkItems) {
      if (isPlistDict(item) && typeof item.SKAdNetworkIdentifier === 'string') {
        const id = item.SKAdNetworkIdentifier.trim()
        if (!/^[a-z0-9]{10}\.skadnetwork$/.test(id)) {
          invalidIds.push(id)
        }
      }
    }
    if (invalidIds.length > 0) {
      flags.add(`IOS_SKADNETWORK_IDS_DUPLICATE_OR_INVALID:${invalidIds.slice(0, 5).join(', ')}`)
    }
  }
  const httpMatches = rawText.match(/http:\/\/(?!localhost|127\.0\.0\.1|schemas\.|www\.apple\.com|xml\.org|w3\.org)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s<"']*/g)
  if (httpMatches && httpMatches.length > 0) {
    flags.add(`IOS_HTTP_URL_IN_BINARY:${Array.from(new Set(httpMatches)).slice(0, 3).join(', ')}`)
  }
}

const parseIpaFile = async (file: File): Promise<ParsedAppMetadata> => {
  const buffer = new Uint8Array(await file.arrayBuffer())
  const frameworkNames = new Set<string>()
  const signedFrameworks = new Set<string>()
  let hasPrivacyManifest = false
  let appRootPrefix = ''

  const entries = unzipSync(buffer, {
    filter(entry) {
      const name = entry.name
      const appMatch = name.match(/^(Payload\/[^/]+\.app\/)/)
      if (appMatch && !appRootPrefix) {
        appRootPrefix = appMatch[1]
      }
      const fwMatch = name.match(/^Payload\/[^/]+\.app\/Frameworks\/([^/]+)\.framework\//)
      if (fwMatch) {
        frameworkNames.add(fwMatch[1])
        if (name.includes('/_CodeSignature/CodeResources')) {
          signedFrameworks.add(fwMatch[1])
        }
      }
      if (/^Payload\/[^/]+\.app\/PrivacyInfo\.xcprivacy$/i.test(name)) {
        hasPrivacyManifest = true
        return true
      }
      if (/^Payload\/[^/]+\.app\/(?:Frameworks\/[^/]+\.framework|[^/]+\.bundle)\/PrivacyInfo\.xcprivacy$/i.test(name)) {
        return true
      }
      if (/^Payload\/[^/]+\.app\/Info\.plist$/i.test(name)) {
        return true
      }
      if (/^Payload\/[^/]+\.app\/embedded\.mobileprovision$/i.test(name)) {
        return true
      }
      if (/^Payload\/[^/]+\.app\/Frameworks\/[^/]+\.framework\/Info\.plist$/i.test(name)) {
        return true
      }
      if (/^Payload\/[^/]+\.app\/AppIcon[^/]*\.png$/i.test(name)) {
        return true
      }
      return false
    },
  })

  const ctx = {
    appIdentifier: 'com.unknown.iosapp',
    appVersion: '1.0.0',
    executableName: '',
    adMobAppId: '',
    hasConsentModeV2Keys: false,
    facebookAutoLogAppEventsEnabled: false,
    atsAllowsArbitraryLoads: false,
    iosBuildSdkVersion: '',
    iosMinimumOsVersion: '',
    manifestKeys: {} as Record<string, string>,
    skadnetworkIds: new Set<string>(),
    backgroundModes: new Set<string>(),
    querySchemes: new Set<string>(),
    registeredUrlSchemes: new Set<string>(),
    bonjourServices: new Set<string>(),
  }
  const declaredRequiredReasonApis = new Set<string>()
  const detectedRequiredReasonApis = new Set<string>()
  const missingPurposeStrings = new Set<string>()
  const entitlements: string[] = []
  const detectedSecretTypes = new Set<string>()
  const devEndpoints = new Set<string>()
  const adTestModeIndicators = new Set<string>()
  const detectedPrivateApiSymbols = new Set<string>()
  const templateSpamIndicators = new Set<string>()
  const rawDepSet = new Set<string>()
  const binaryHygieneFlags = new Set<string>()

  const allEntryNames = Object.keys(entries)
  if (allEntryNames.some((n) => /\/Frameworks\/[^/]+\.framework\/Frameworks\//.test(n))) {
    binaryHygieneFlags.add('IOS_DYNAMIC_FRAMEWORK_NESTED:Nested framework inside Frameworks/*.framework/Frameworks')
  }
  if (Array.from(frameworkNames).some((fw) => fw.startsWith('libswift'))) {
    binaryHygieneFlags.add('IOS_MIN_SWIFT_OR_BITCODE_DYLIB_RPATH:Embedded libswift*.dylib found in Frameworks/')
  }

  const infoPlistEntry = Object.keys(entries).find((k) => /^Payload\/[^/]+\.app\/Info\.plist$/i.test(k))
  if (infoPlistEntry) {
    const rawBytes = entries[infoPlistEntry]
    const text = extractPrintableStrings(rawBytes)
    scanSecretsAndDevEndpoints(text, 'Info.plist', detectedSecretTypes, devEndpoints)
    scanAdTestModeIndicators(text, 'Info.plist', adTestModeIndicators)

    const binaryPlist = parseBinaryPlist(rawBytes)
    if (isPlistDict(binaryPlist)) {
      applyBinaryInfoPlist(binaryPlist, ctx)
      collectIosPlistHygieneFlags(binaryPlist, text, ctx, binaryHygieneFlags)
    } else if (text.includes('<plist')) {
      ctx.appIdentifier = extractPlistStringValue(text, 'CFBundleIdentifier') || ctx.appIdentifier
      ctx.appVersion = extractPlistStringValue(text, 'CFBundleShortVersionString') || ctx.appVersion
      ctx.executableName = extractPlistStringValue(text, 'CFBundleExecutable') || ctx.executableName
      ctx.adMobAppId = extractPlistStringValue(text, 'GADApplicationIdentifier')
      ctx.iosMinimumOsVersion = extractPlistStringValue(text, 'MinimumOSVersion')
      const dtPlatformVersion = extractPlistStringValue(text, 'DTPlatformVersion')
      const dtSdkName = extractPlistStringValue(text, 'DTSDKName')
      if (dtPlatformVersion) {
        ctx.iosBuildSdkVersion = dtPlatformVersion
      } else if (dtSdkName) {
        const sdkVerMatch = dtSdkName.match(/([0-9]+\.[0-9]+)/)
        if (sdkVerMatch) ctx.iosBuildSdkVersion = sdkVerMatch[1]
      }
      const usageMatches = text.matchAll(/<key>(NS[A-Za-z]+UsageDescription)<\/key>\s*<string>([^<]*)<\/string>/g)
      for (const m of usageMatches) {
        ctx.manifestKeys[m[1]] = m[2].trim()
      }
      ctx.atsAllowsArbitraryLoads = /<key>NSAllowsArbitraryLoads<\/key>\s*<true\s*\/>/.test(text)
      if (text.includes('ITSAppUsesNonExemptEncryption')) {
        ctx.manifestKeys.ITSAppUsesNonExemptEncryption = 'detected'
      }
      const attrEndpoint = extractPlistStringValue(text, 'NSAdvertisingAttributionReportEndpoint')
      if (attrEndpoint) {
        ctx.manifestKeys.NSAdvertisingAttributionReportEndpoint = attrEndpoint
      }
      if (text.includes('FacebookAutoLogAppEventsEnabled')) {
        ctx.facebookAutoLogAppEventsEnabled = !/<key>FacebookAutoLogAppEventsEnabled<\/key>\s*<false\s*\/>/.test(text)
      }
      ctx.hasConsentModeV2Keys = CONSENT_V2_IOS_KEYS.every((k) => text.includes(k))
      for (const mode of ['location', 'audio', 'voip', 'bluetooth-central']) {
        if (text.includes('UIBackgroundModes') && text.includes(mode)) ctx.backgroundModes.add(mode)
      }
      for (const scheme of ['alipay', 'weixin', 'wechat', 'paypal', 'venmo']) {
        if (text.includes('LSApplicationQueriesSchemes') && text.toLowerCase().includes(scheme)) {
          ctx.querySchemes.add(scheme)
        }
      }
      for (const m of text.matchAll(/([a-z0-9]{10}\.skadnetwork)/gi)) {
        ctx.skadnetworkIds.add(m[1].toLowerCase())
      }
      for (const blk of text.matchAll(/<key>CFBundleURLSchemes<\/key>\s*<array>([\s\S]*?)<\/array>/gi)) {
        for (const sm of blk[1].matchAll(/<string>([^<]+)<\/string>/gi)) {
          if (sm[1].trim()) ctx.registeredUrlSchemes.add(sm[1].trim())
        }
      }
      for (const blk of text.matchAll(/<key>NSBonjourServices<\/key>\s*<array>([\s\S]*?)<\/array>/gi)) {
        for (const im of blk[1].matchAll(/<string>([^<]+)<\/string>/gi)) {
          if (im[1].trim()) ctx.bonjourServices.add(im[1].trim())
        }
      }
    }
  }

  const privacyEntries = Object.keys(entries).filter((k) =>
    /^Payload\/[^/]+\.app\/(?:(?:Frameworks\/[^/]+\.framework|[^/]+\.bundle)\/)?PrivacyInfo\.xcprivacy$/i.test(k)
  )
  for (const privacyEntry of privacyEntries) {
    const privBytes = entries[privacyEntry]
    const privPlist = parseBinaryPlist(privBytes)
    if (isPlistDict(privPlist)) {
      if (Array.isArray(privPlist.NSPrivacyAccessedAPITypes)) {
        for (const item of privPlist.NSPrivacyAccessedAPITypes) {
          if (isPlistDict(item) && typeof item.NSPrivacyAccessedAPIType === 'string') {
            declaredRequiredReasonApis.add(item.NSPrivacyAccessedAPIType.trim())
          }
        }
      }
      if (/^Payload\/[^/]+\.app\/PrivacyInfo\.xcprivacy$/i.test(privacyEntry)) {
        const trackingDomains = Array.isArray(privPlist.NSPrivacyTrackingDomains) ? privPlist.NSPrivacyTrackingDomains : []
        if (privPlist.NSPrivacyTracking === true && trackingDomains.length === 0) {
          binaryHygieneFlags.add('IOS_TRACKING_DOMAINS_MISSING:NSPrivacyTracking=true but NSPrivacyTrackingDomains is empty')
        }
        if (privPlist.NSPrivacyTracking === false) {
          binaryHygieneFlags.add('IOS_PRIVACY_MANIFEST_TRACKING_CONSISTENCY:NSPrivacyTracking=false')
        }
        const collectedTypes = Array.isArray(privPlist.NSPrivacyCollectedDataTypes) ? privPlist.NSPrivacyCollectedDataTypes : []
        if (collectedTypes.length === 0) {
          binaryHygieneFlags.add('IOS_COLLECTED_DATA_TYPES_EMPTY:NSPrivacyCollectedDataTypes is empty')
        }
      }
    } else {
      const privText = extractPrintableStrings(privBytes)
      for (const m of privText.matchAll(/\b(NSPrivacyAccessedAPICategory[A-Za-z]+)\b/g)) {
        declaredRequiredReasonApis.add(m[1])
      }
    }
  }

  const provisionEntry = Object.keys(entries).find((k) =>
    /^Payload\/[^/]+\.app\/embedded\.mobileprovision$/i.test(k)
  )
  if (provisionEntry) {
    const provText = strFromU8(entries[provisionEntry], true)
    if (provText.includes('com.apple.developer.applesignin')) {
      entitlements.push('com.apple.developer.applesignin')
    }
    if (provText.includes('com.apple.developer.storekit.external-purchase-link')) {
      entitlements.push('com.apple.developer.storekit.external-purchase-link')
    }
    if (provText.includes('com.apple.developer.storekit.external-purchase')) {
      entitlements.push('com.apple.developer.storekit.external-purchase')
    }
    if (/<key>get-task-allow<\/key>\s*<true\s*\/>/.test(provText)) {
      binaryHygieneFlags.add('IOS_GET_TASK_ALLOW_DEBUG:get-task-allow=true in embedded.mobileprovision')
    }
    if (/<key>aps-environment<\/key>\s*<string>development<\/string>/i.test(provText)) {
      binaryHygieneFlags.add('IOS_APS_ENV_DEVELOPMENT:aps-environment=development')
    }
    if (provText.includes('<key>ProvisionedDevices</key>')) {
      binaryHygieneFlags.add('IOS_EMBEDDED_MOBILEPROVISION_DEV_CERT:ProvisionedDevices present (Ad-Hoc/Development profile)')
    }
    if (provText.includes('com.apple.developer.icloud-services') && !provText.includes('com.apple.developer.icloud-container-identifiers')) {
      binaryHygieneFlags.add('IOS_ENTITLEMENT_ICLOUD_WITHOUT_CONTAINER:icloud-services without icloud-container-identifiers')
    }
    if (/applinks:https?:\/\//i.test(provText)) {
      binaryHygieneFlags.add('IOS_UNIVERSAL_LINK_ASSOCIATED_DOMAINS_FORMAT:associated-domains contains protocol prefix (applinks:https://)')
    }
  }

  for (const fw of frameworkNames) {
    const fwPlistKey = Object.keys(entries).find((k) => k.endsWith(`/Frameworks/${fw}.framework/Info.plist`))
    let ver = ''
    if (fwPlistKey) {
      const fwBytes = entries[fwPlistKey]
      const fwPlist = parseBinaryPlist(fwBytes)
      if (isPlistDict(fwPlist) && typeof fwPlist.CFBundleShortVersionString === 'string') {
        ver = fwPlist.CFBundleShortVersionString.trim()
      } else {
        ver = extractPlistStringValue(extractPrintableStrings(fwBytes), 'CFBundleShortVersionString')
      }
    }
    rawDepSet.add(ver ? `${fw}:${ver}` : fw)
  }

  let usesStoreKit1 = false
  let isWebViewWrapper = false
  if (appRootPrefix && ctx.executableName) {
    const execPath = `${appRootPrefix}${ctx.executableName}`
    const execEntries = unzipSync(buffer, {
      filter(entry) {
        return entry.name === execPath && entry.originalSize <= MAX_IOS_BINARY_SCAN_BYTES
      },
    })
    const execBytes = execEntries[execPath]
    if (execBytes) {
      const binSignals = scanIosMainBinary(
        execBytes,
        ctx.manifestKeys,
        rawDepSet,
        detectedPrivateApiSymbols,
        templateSpamIndicators,
        detectedRequiredReasonApis,
        missingPurposeStrings
      )
      usesStoreKit1 = binSignals.usesStoreKit1
      isWebViewWrapper = binSignals.isWebViewWrapper
      if (detectedPrivateApiSymbols.has('UIWebView')) {
        binaryHygieneFlags.add('IOS_UIWEBVIEW_REMNANT:UIWebView symbol detected in main binary (ITMS-90809)')
      }
      const binStr = strFromU8(execBytes, true)
      if (binStr.includes('__LLVM') || binStr.includes('__bitcode')) {
        binaryHygieneFlags.add('IOS_BITCODE_REMNANT:__LLVM/__bitcode Mach-O segment detected')
      }
      if (binStr.includes('iphonesimulator') || binStr.includes('iOS-Simulator')) {
        binaryHygieneFlags.add('IOS_SIMULATOR_ARCH_SLICE:iOS Simulator slice marker detected (ITMS-90087)')
      }
    }
  }

  const rawDependencies = Array.from(rawDepSet)
  const summary = [
    `平台：iOS (.ipa)`,
    `包名：${ctx.appIdentifier}`,
    `版本：${ctx.appVersion}`,
    ...(ctx.iosBuildSdkVersion ? [`iOS SDK：${ctx.iosBuildSdkVersion}`] : []),
    `隐私清单：${hasPrivacyManifest ? '已包含' : '缺失'}`,
    `识别框架/SDK：${rawDependencies.length} 个`,
    `SKAN ID：${ctx.skadnetworkIds.size} 个`,
  ]

  const unsignedSdkFrameworks = Array.from(frameworkNames).filter(
    (fw) => !fw.startsWith('libswift') && !signedFrameworks.has(fw)
  )
  let iosIconHasAlphaChannel = false
  for (const [entryName, entryBytes] of Object.entries(entries)) {
    if (/^Payload\/[^/]+\.app\/AppIcon[^/]*\.png$/i.test(entryName) && entryBytes.length >= 26) {
      const isPng =
        entryBytes[0] === 0x89 &&
        entryBytes[1] === 0x50 &&
        entryBytes[2] === 0x4e &&
        entryBytes[3] === 0x47
      if (isPng && (entryBytes[25] === 4 || entryBytes[25] === 6)) {
        iosIconHasAlphaChannel = true
        break
      }
    }
  }

  return {
    fileName: file.name,
    platform: 'ios',
    inputMode: 'binary',
    appIdentifier: ctx.appIdentifier,
    appVersion: ctx.appVersion,
    hasPrivacyManifest,
    manifestKeys: ctx.manifestKeys,
    entitlements,
    skadnetworkIds: Array.from(ctx.skadnetworkIds),
    rawDependencies,
    adMobAppId: ctx.adMobAppId,
    hasConsentModeV2Keys: ctx.hasConsentModeV2Keys,
    facebookAutoLogAppEventsEnabled: ctx.facebookAutoLogAppEventsEnabled,
    permissions: [],
    debuggable: false,
    usesCleartextTraffic: false,
    allowBackup: false,
    nativeAbis: [],
    hasNativeSoLibs: false,
    atsAllowsArbitraryLoads: ctx.atsAllowsArbitraryLoads,
    backgroundModes: Array.from(ctx.backgroundModes),
    querySchemes: Array.from(ctx.querySchemes),
    iosBuildSdkVersion: ctx.iosBuildSdkVersion || undefined,
    iosMinimumOsVersion: ctx.iosMinimumOsVersion || undefined,
    declaredRequiredReasonApis: Array.from(declaredRequiredReasonApis),
    detectedRequiredReasonApis: Array.from(detectedRequiredReasonApis),
    missingPurposeStrings: Array.from(missingPurposeStrings),
    registeredUrlSchemes: Array.from(ctx.registeredUrlSchemes),
    unsignedSdkFrameworks,
    bonjourServices: Array.from(ctx.bonjourServices),
    detectedSecretTypes: Array.from(detectedSecretTypes),
    devEndpoints: Array.from(devEndpoints),
    adTestModeIndicators: Array.from(adTestModeIndicators),
    detectedPrivateApiSymbols: Array.from(detectedPrivateApiSymbols),
    templateSpamIndicators: Array.from(templateSpamIndicators),
    usesStoreKit1,
    isWebViewWrapper,
    iosIconHasAlphaChannel,
    binaryHygieneFlags: Array.from(binaryHygieneFlags),
    packageSizeBytes: file.size,
    autoSummary: summary,
  }
}

const IGNORED_ANDROID_BASE_PREFIXES = [
  'androidx.',
  'android.support.',
  'kotlin',
  'kotlinx',
  'com.google.android.material',
  'com.google.dagger',
  'com.google.guava',
  'com.google.code.gson',
  'org.jetbrains',
  'com.squareup.okio',
  'com.squareup.okhttp3',
  'com.squareup.retrofit2',
]

const isIgnoredAndroidBaseDep = (dep: string): boolean => {
  const lower = dep.toLowerCase()
  return IGNORED_ANDROID_BASE_PREFIXES.some((prefix) => lower.startsWith(prefix))
}

/** 检查 APK/AAB ZIP 容器中未压缩存储的 arm64-v8a .so 文件数据偏移是否满足 16 KB 对齐（zipalign -P 16）。 */
const findUnaligned16KbZipSoEntries = (zipBytes: Uint8Array): string[] => {
  const unaligned: string[] = []
  if (zipBytes.length < 30) return unaligned
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength)
  let pos = 0
  while (pos + 30 <= zipBytes.length) {
    const sig = view.getUint32(pos, true)
    if (sig !== 0x04034b50) break
    const method = view.getUint16(pos + 8, true)
    const compSize = view.getUint32(pos + 18, true)
    const nameLen = view.getUint16(pos + 26, true)
    const extraLen = view.getUint16(pos + 28, true)
    const dataOffset = pos + 30 + nameLen + extraLen
    if (dataOffset > zipBytes.length) break
    const name = strFromU8(zipBytes.subarray(pos + 30, pos + 30 + nameLen))
    if (method === 0 && /^(?:base\/)?lib\/arm64-v8a\/[^/]+\.so$/i.test(name)) {
      if (dataOffset % 16384 !== 0) {
        const shortName = name.replace(/^base\/lib\//i, '').replace(/^lib\//i, '')
        unaligned.push(`${shortName} (zip-offset unaligned)`)
      }
    }
    if (compSize === 0 && (view.getUint16(pos + 6, true) & 0x08) !== 0) {
      break
    }
    pos = dataOffset + compSize
  }
  return unaligned
}

/** 解析 64 位 ELF .so 的 PT_LOAD Program Header，确认所有 LOAD 段是否满足 16 KB (16384) 页对齐。 */
const isElf64Aligned16Kb = (bytes: Uint8Array): boolean => {
  if (bytes.length < 64) return true
  if (bytes[0] !== 0x7f || bytes[1] !== 0x45 || bytes[2] !== 0x4c || bytes[3] !== 0x46) return true
  if (bytes[4] !== 2 || bytes[5] !== 1) return true
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const phoff = view.getUint32(32, true)
  const phentsize = view.getUint16(54, true)
  const phnum = view.getUint16(56, true)
  if (phentsize < 56 || phnum === 0 || phoff + phentsize * phnum > bytes.length) return true

  for (let i = 0; i < phnum; i++) {
    const off = phoff + i * phentsize
    const pType = view.getUint32(off, true)
    if (pType === 1) {
      const pAlignLow = view.getUint32(off + 48, true)
      const pAlignHigh = view.getUint32(off + 52, true)
      if (pAlignHigh === 0 && pAlignLow > 0 && pAlignLow < 16384) {
        return false
      }
    }
  }
  return true
}

/** 本地零泄露密钥与测试地址扫描（只输出脱敏类型+来源文件名，绝不输出密钥原文）。 */
const scanSecretsAndDevEndpoints = (
  text: string,
  sourceLabel: string,
  secrets: Set<string>,
  devEndpoints: Set<string>
) => {
  if (/sk_live_[0-9a-zA-Z]{20,}/.test(text)) {
    secrets.add(`STRIPE_LIVE_KEY (${sourceLabel})`)
  }
  if (/pk_test_[0-9a-zA-Z]{20,}/.test(text)) {
    secrets.add(`STRIPE_TEST_PUBLISHABLE_KEY (${sourceLabel})`)
  }
  if (/\btest_[0-9A-Z]{28,}\b/.test(text) && /adyen/i.test(text)) {
    secrets.add(`ADYEN_TEST_CLIENT_KEY (${sourceLabel})`)
  }
  if (/\bsk-(?:proj-)?[0-9a-zA-Z_-]{32,}\b/.test(text)) {
    secrets.add(`OPENAI_API_KEY (${sourceLabel})`)
  }
  if (/\bAKIA[0-9A-Z]{16}\b/.test(text)) {
    secrets.add(`AWS_ACCESS_KEY_ID (${sourceLabel})`)
  }
  if (/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(text)) {
    secrets.add(`PRIVATE_KEY_PEM (${sourceLabel})`)
  }
  const devMatches = text.matchAll(
    /https?:\/\/(?:localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::\d+)?/gi
  )
  for (const m of devMatches) {
    if (devEndpoints.size < 5) {
      devEndpoints.add(`${m[0]} (${sourceLabel})`)
    }
  }
}

/** 扫描非 AdMob 广告平台（AppLovin / Pangle / Unity）测试模式与官方测试 ID 残留。 */
const scanAdTestModeIndicators = (
  text: string,
  sourceLabel: string,
  indicators: Set<string>
) => {
  if (/applovin\.sdk\.verbose_logging/i.test(text) && /true/i.test(text)) {
    indicators.add(`AppLovin verbose_logging (${sourceLabel})`)
  }
  if (/\b(?:8025677|8025678)\b/.test(text) && /pangle|bytedance/i.test(text)) {
    indicators.add(`Pangle sample App ID (${sourceLabel})`)
  }
  if (/unity.*testMode\s*[:=]\s*true/i.test(text)) {
    indicators.add(`Unity Ads testMode=true (${sourceLabel})`)
  }
}

/** 标准 Android 二进制 AXML (ResXMLTree) 精确解析器，零正则猜测。 */
const parseBinaryAxml = (bytes: Uint8Array): ParsedAndroidManifestData | null => {
  if (bytes.length < 16) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const fileType = view.getUint16(0, true)
  if (fileType !== 0x0003) return null // 非标准 AXML（例如 AAB Protobuf）

  const strings: string[] = []
  const result: ParsedAndroidManifestData = {
    debuggable: false,
    usesCleartextTraffic: false,
    allowBackup: false,
    permissions: [],
    metaData: {},
    componentNames: [],
    unprotectedExportedComponents: [],
    registeredUrlSchemes: [],
    appLinkHosts: [],
    unverifiedHttpLinkHosts: [],
    foregroundServiceTypes: [],
    hasServiceMissingFgsType: false,
    locksOrientationOrNonResizable: false,
  }
  let inIntentFilter = false
  let intentAutoVerify = false
  let intentSchemes: string[] = []
  let intentHosts: string[] = []
  let intentHasMain = false
  let intentHasLauncher = false
  let currentComp: {
    tag: string
    name: string
    exported: boolean
    hasPermission: boolean
    isLauncher: boolean
  } | null = null

  let pos = 8
  while (pos + 8 <= bytes.length) {
    const chunkType = view.getUint16(pos, true)
    const headerSize = view.getUint16(pos + 2, true)
    const chunkSize = view.getUint32(pos + 4, true)
    if (chunkSize < 8 || pos + chunkSize > bytes.length) break

    if (chunkType === 0x0001) {
      // RES_STRING_POOL_TYPE
      const stringCount = view.getUint32(pos + 8, true)
      const flags = view.getUint32(pos + 16, true)
      const stringsStart = view.getUint32(pos + 20, true)
      const isUtf8 = (flags & (1 << 8)) !== 0
      const poolDataStart = pos + stringsStart

      for (let i = 0; i < stringCount; i++) {
        const strOffset = view.getUint32(pos + headerSize + i * 4, true)
        let p = poolDataStart + strOffset
        if (p >= bytes.length) {
          strings.push('')
          continue
        }
        if (isUtf8) {
          const u16Len = bytes[p]
          p += (u16Len & 0x80) !== 0 ? 2 : 1
          let u8Len = bytes[p]
          p += 1
          if ((u8Len & 0x80) !== 0) {
            u8Len = ((u8Len & 0x7f) << 8) | bytes[p]
            p += 1
          }
          strings.push(strFromU8(bytes.subarray(p, Math.min(p + u8Len, bytes.length))))
        } else {
          let u16Len = view.getUint16(p, true)
          p += 2
          if ((u16Len & 0x8000) !== 0) {
            u16Len = ((u16Len & 0x7fff) << 16) | view.getUint16(p, true)
            p += 2
          }
          let decoded = ''
          for (let c = 0; c < u16Len && p + 1 < bytes.length; c++) {
            decoded += String.fromCharCode(view.getUint16(p, true))
            p += 2
          }
          strings.push(decoded)
        }
      }
    } else if (chunkType === 0x0102) {
      // RES_XML_START_ELEMENT_TYPE
      const nameIdx = view.getUint32(pos + 20, true)
      const attrStart = view.getUint16(pos + 24, true)
      const attrSize = view.getUint16(pos + 26, true)
      const attrCount = view.getUint16(pos + 28, true)
      const tag = nameIdx < strings.length ? strings[nameIdx] : ''

      const attrs: Record<string, string | boolean | number> = {}
      let apos = pos + 16 + attrStart
      for (let i = 0; i < attrCount && apos + 20 <= pos + chunkSize; i++) {
        const attrNameIdx = view.getUint32(apos + 4, true)
        const rawValIdx = view.getUint32(apos + 8, true)
        const valType = bytes[apos + 15]
        const valData = view.getInt32(apos + 16, true)
        const attrName = attrNameIdx < strings.length ? strings[attrNameIdx] : ''

        if (attrName) {
          if (valType === 0x03 && rawValIdx < strings.length) {
            attrs[attrName] = strings[rawValIdx]
          } else if (valType === 0x12) {
            attrs[attrName] = valData !== 0
          } else if (valType === 0x10 || valType === 0x11) {
            attrs[attrName] = valData
          } else if (rawValIdx < strings.length) {
            attrs[attrName] = strings[rawValIdx]
          }
        }
        apos += attrSize
      }

      if (tag === 'manifest') {
        if (typeof attrs.package === 'string') result.packageName = attrs.package
        if (typeof attrs.versionName === 'string') result.versionName = attrs.versionName
      } else if (tag === 'uses-sdk') {
        if (typeof attrs.targetSdkVersion === 'number') result.targetSdkVersion = attrs.targetSdkVersion
      } else if (tag === 'application') {
        if (typeof attrs.debuggable === 'boolean') result.debuggable = attrs.debuggable
        if (typeof attrs.usesCleartextTraffic === 'boolean') result.usesCleartextTraffic = attrs.usesCleartextTraffic
        if (typeof attrs.allowBackup === 'boolean') result.allowBackup = attrs.allowBackup
        if (attrs.resizeableActivity === false) result.locksOrientationOrNonResizable = true
      } else if (tag === 'uses-permission' || tag === 'uses-permission-sdk-23') {
        if (typeof attrs.name === 'string') result.permissions.push(attrs.name)
      } else if (tag === 'meta-data') {
        if (typeof attrs.name === 'string' && attrs.value !== undefined) {
          result.metaData[attrs.name] = attrs.value
        }
      } else if (tag === 'activity' || tag === 'service' || tag === 'provider' || tag === 'receiver') {
        if (tag === 'service' && attrs.foregroundServiceType !== undefined) {
          result.foregroundServiceTypes.push(String(attrs.foregroundServiceType))
        }
        if (tag === 'activity' && attrs.resizeableActivity === false) {
          result.locksOrientationOrNonResizable = true
        }
        if (typeof attrs.name === 'string') {
          result.componentNames.push(attrs.name)
          currentComp = {
            tag,
            name: attrs.name,
            exported: attrs.exported === true,
            hasPermission: Boolean(attrs.permission),
            isLauncher: false,
          }
        }
      } else if (tag === 'intent-filter') {
        inIntentFilter = true
        intentAutoVerify = attrs.autoVerify === true
        intentSchemes = []
        intentHosts = []
        intentHasMain = false
        intentHasLauncher = false
      } else if (tag === 'action' && inIntentFilter) {
        if (attrs.name === 'android.intent.action.MAIN') intentHasMain = true
      } else if (tag === 'category' && inIntentFilter) {
        if (attrs.name === 'android.intent.category.LAUNCHER') intentHasLauncher = true
      } else if (tag === 'data' && inIntentFilter) {
        if (typeof attrs.scheme === 'string' && attrs.scheme.trim()) {
          intentSchemes.push(attrs.scheme.trim())
        }
        if (typeof attrs.host === 'string' && attrs.host.trim()) {
          intentHosts.push(attrs.host.trim())
        }
      }
    } else if (chunkType === 0x0103) {
      // RES_XML_END_ELEMENT_TYPE
      const nameIdx = view.getUint32(pos + 20, true)
      const endTag = nameIdx < strings.length ? strings[nameIdx] : ''
      if (endTag === 'intent-filter' && inIntentFilter) {
        if (intentHasMain && intentHasLauncher && currentComp) {
          currentComp.isLauncher = true
        }
        const standardSchemes = new Set(['http', 'https', 'file', 'content', 'geo', 'tel', 'mailto', 'sms', 'smsto'])
        let hasHttps = false
        for (const s of intentSchemes) {
          const lowerS = s.toLowerCase()
          if (lowerS === 'https') {
            hasHttps = true
          } else if (!standardSchemes.has(lowerS)) {
            result.registeredUrlSchemes.push(s)
          }
        }
        if (hasHttps) {
          for (const h of intentHosts) {
            if (h.includes('.') && !h.includes('*')) {
              result.appLinkHosts.push(h)
              if (!intentAutoVerify) {
                result.unverifiedHttpLinkHosts.push(h)
              }
            }
          }
        }
        inIntentFilter = false
      } else if (
        currentComp &&
        (endTag === 'activity' || endTag === 'service' || endTag === 'provider' || endTag === 'receiver') &&
        endTag === currentComp.tag
      ) {
        if (currentComp.exported && !currentComp.hasPermission && !currentComp.isLauncher) {
          result.unprotectedExportedComponents.push(`${currentComp.tag}:${currentComp.name}`)
        }
        currentComp = null
      }
    }

    pos += chunkSize
  }

  const hasFgsPerm = result.permissions.some((p) => p === 'android.permission.FOREGROUND_SERVICE')
  if (hasFgsPerm && result.foregroundServiceTypes.length === 0) {
    result.hasServiceMissingFgsType = true
  }

  return result
}

const collectAndroidFromZipBytes = (
  zipBytes: Uint8Array,
  rawDependencies: Set<string>,
  permissions: Set<string>,
  nativeAbis: Set<string>,
  state: {
    hasNativeSoLibs: boolean
    appIdentifier: string
    appVersion: string
    targetSdkVersion?: number
    debuggable: boolean
    usesCleartextTraffic: boolean
    allowBackup: boolean
    adMobAppId: string
    hasConsentModeV2Keys: boolean
    facebookAutoLogAppEventsEnabled: boolean
    debugSigned: boolean
    unprotectedExportedComponents: Set<string>
    detectedSecretTypes: Set<string>
    devEndpoints: Set<string>
    unaligned16KbSoLibs: Set<string>
    registeredUrlSchemes: Set<string>
    appLinkHosts: Set<string>
    unverifiedHttpLinkHosts: Set<string>
    foregroundServiceTypes: Set<string>
    hasServiceMissingFgsType: boolean
    usesDeprecatedSafetyNet: boolean
    locksOrientationOrNonResizable: boolean
    adTestModeIndicators: Set<string>
    asiSecurityFindings: Set<string>
    templateSpamIndicators: Set<string>
    binaryHygieneFlags: Set<string>
  }
) => {
  const nestedApks: string[] = []
  const entries = unzipSync(zipBytes, {
    filter(entry) {
      const name = entry.name
      if (name.toLowerCase().endsWith('.apk') && !name.includes('/')) {
        nestedApks.push(name)
        return true
      }
      const abiMatch = name.match(/^(?:base\/)?lib\/([^/]+)\/[^/]+\.so$/i)
      if (abiMatch) {
        nativeAbis.add(abiMatch[1])
        state.hasNativeSoLibs = true
        // 仅对 arm64-v8a 的 64 位 .so（且小于 25MB）做真实 ELF 16KB 对齐检查
        return abiMatch[1] === 'arm64-v8a' && entry.originalSize <= 25 * 1024 * 1024
      }
      if (name === 'AndroidManifest.xml' || name === 'base/manifest/AndroidManifest.xml') {
        return true
      }
      if ((name === 'classes.dex' || name === 'base/dex/classes.dex') && entry.originalSize <= 20 * 1024 * 1024) {
        return true
      }
      if (/^META-INF\/[^/]+\.(?:version|rsa|dsa|ec)$/i.test(name) || /^base\/root\/META-INF\/[^/]+\.version$/i.test(name)) {
        return true
      }
      if (/^(?:base\/)?assets\/.+\.(?:json|properties|txt|plist|env)$/i.test(name) && entry.originalSize <= 512 * 1024) {
        return true
      }
      if (/network_security_config\.xml$/i.test(name) && entry.originalSize <= 256 * 1024) {
        return true
      }
      return false
    },
  })

  if (nestedApks.length > 0) {
    for (const apkName of nestedApks) {
      const innerBytes = entries[apkName]
      if (innerBytes) {
        collectAndroidFromZipBytes(innerBytes, rawDependencies, permissions, nativeAbis, state)
      }
    }
    return
  }

  Object.entries(entries).forEach(([name, bytes]) => {
    if (name.endsWith('.version')) {
      const fileBase = name.substring(name.lastIndexOf('/') + 1).replace(/\.version$/i, '')
      if (fileBase.toLowerCase().includes('play-services-safetynet')) {
        state.usesDeprecatedSafetyNet = true
      }
      if (!isIgnoredAndroidBaseDep(fileBase)) {
        const ver = strFromU8(bytes).trim()
        rawDependencies.add(ver ? `${fileBase}:${ver}` : fileBase)
      }
    } else if (/^META-INF\/[^/]+\.(?:rsa|dsa|ec)$/i.test(name)) {
      const certText = strFromU8(bytes, true)
      if (certText.includes('Android Debug')) {
        state.debugSigned = true
      }
    } else if (/^(?:base\/)?lib\/arm64-v8a\/[^/]+\.so$/i.test(name)) {
      if (!isElf64Aligned16Kb(bytes)) {
        const shortName = name.replace(/^base\/lib\//i, '').replace(/^lib\//i, '')
        state.unaligned16KbSoLibs.add(shortName)
      }
    } else if (/^(?:base\/)?assets\//i.test(name)) {
      const assetText = strFromU8(bytes, true)
      scanSecretsAndDevEndpoints(assetText, name, state.detectedSecretTypes, state.devEndpoints)
      scanAdTestModeIndicators(assetText, name, state.adTestModeIndicators)
      if (/AES\/ECB/i.test(assetText)) state.asiSecurityFindings.add(`Weak Crypto AES/ECB (${name})`)
      if (/setAllowFileAccessFromFileURLs\s*\(\s*true\s*\)/i.test(assetText)) {
        state.asiSecurityFindings.add(`WebView FileAccessFromFileURLs (${name})`)
      }
    } else if (name === 'classes.dex' || name === 'base/dex/classes.dex') {
      const dexText = strFromU8(bytes, true)
      if (dexText.includes('AES/ECB/')) {
        state.asiSecurityFindings.add(`Weak Crypto AES/ECB (${name})`)
      }
      if (dexText.includes('AllowAllHostnameVerifier') || dexText.includes('ALLOW_ALL_HOSTNAME_VERIFIER')) {
        state.asiSecurityFindings.add(`Insecure HostnameVerifier (${name})`)
      }
      if (dexText.includes('setAllowUniversalAccessFromFileURLs')) {
        state.asiSecurityFindings.add(`WebView UniversalAccessFromFileURLs (${name})`)
      }
      if (dexText.includes('SslErrorHandler') && dexText.includes('onReceivedSslError') && dexText.includes('proceed')) {
        state.asiSecurityFindings.add(`WebView SslErrorHandler.proceed SSL Bypass (${name})`)
      }
      if (dexText.includes('Ldalvik/system/DexClassLoader;')) {
        state.asiSecurityFindings.add(`Dynamic Code Loading DexClassLoader (${name})`)
      }
      if (dexText.includes('ZipInputStream') && dexText.includes('getNextEntry') && !dexText.includes('getCanonicalPath')) {
        state.asiSecurityFindings.add(`Potential Zip Path Traversal / Zip Slip (${name})`)
      }
      if (/webviewgold|appmysite|gonative/i.test(dexText)) {
        state.templateSpamIndicators.add(`commercial webview template signature (${name})`)
      }
    }
  })

  for (const zipUnaligned of findUnaligned16KbZipSoEntries(zipBytes)) {
    state.unaligned16KbSoLibs.add(zipUnaligned)
  }

  const manifestKey = Object.keys(entries).find(
    (k) => k === 'AndroidManifest.xml' || k === 'base/manifest/AndroidManifest.xml'
  )
  if (manifestKey) {
    const manifestBytes = entries[manifestKey]
    const axml = parseBinaryAxml(manifestBytes) || parseAabProtobufManifest(manifestBytes)

    if (axml) {
      if (axml.packageName) state.appIdentifier = axml.packageName
      if (axml.versionName) state.appVersion = axml.versionName
      if (axml.targetSdkVersion !== undefined) state.targetSdkVersion = axml.targetSdkVersion
      state.debuggable = axml.debuggable
      state.usesCleartextTraffic = axml.usesCleartextTraffic
      state.allowBackup = axml.allowBackup
      for (const perm of axml.permissions) {
        permissions.add(perm)
      }
      for (const comp of axml.unprotectedExportedComponents) {
        state.unprotectedExportedComponents.add(comp)
      }
      for (const s of axml.registeredUrlSchemes) {
        state.registeredUrlSchemes.add(s)
      }
      for (const h of axml.appLinkHosts) {
        state.appLinkHosts.add(h)
      }
      for (const uh of axml.unverifiedHttpLinkHosts) {
        state.unverifiedHttpLinkHosts.add(uh)
      }
      for (const fgs of axml.foregroundServiceTypes) {
        state.foregroundServiceTypes.add(fgs)
      }
      if (axml.hasServiceMissingFgsType) {
        state.hasServiceMissingFgsType = true
      }
      if (axml.locksOrientationOrNonResizable) {
        state.locksOrientationOrNonResizable = true
      }
      const admobVal = axml.metaData['com.google.android.gms.ads.APPLICATION_ID']
      if (typeof admobVal === 'string') state.adMobAppId = admobVal
      if (CONSENT_V2_ANDROID_KEYS.every((k) => axml.metaData[k] !== undefined)) {
        state.hasConsentModeV2Keys = true
      }
      if (axml.metaData['com.facebook.sdk.AutoLogAppEventsEnabled'] === true) {
        state.facebookAutoLogAppEventsEnabled = true
      }
    }

    const text = extractPrintableStrings(manifestBytes)
    scanSecretsAndDevEndpoints(text, 'AndroidManifest.xml', state.detectedSecretTypes, state.devEndpoints)
    scanAdTestModeIndicators(text, 'AndroidManifest.xml', state.adTestModeIndicators)
    if (!state.adMobAppId) {
      const admobMatch = text.match(/ca-app-pub-[0-9]+~[0-9]+/)
      if (admobMatch) state.adMobAppId = admobMatch[0]
    }
    if (!axml) {
      if (CONSENT_V2_ANDROID_KEYS.every((k) => text.includes(k))) {
        state.hasConsentModeV2Keys = true
      }
      const permMatches = text.matchAll(/\b((?:android|com\.google\.android\.gms)\.permission\.[A-Z0-9_]+)\b/g)
      for (const pm of permMatches) {
        permissions.add(pm[1])
      }
    }

    const knownPrefixes = [
      'com.google.android.gms.ads.',
      'com.google.android.ump.',
      'com.applovin.sdk.',
      'com.unity3d.services.ads.',
      'com.facebook.ads.',
      'com.facebook.FacebookActivity',
      'com.facebook.CustomTabMainActivity',
      'com.google.firebase.analytics.',
      'firebase_analytics_collection_enabled',
      'com.google.firebase.crashlytics.',
      'io.sentry.',
      'com.revenuecat.purchases.',
      'com.stripe.android.',
      'com.braintreepayments.api.',
      'com.appsflyer.',
      'com.adjust.sdk.',
      'com.bytedance.sdk.pangle',
      'com.mbridge.msdk.',
      'com.vungle.ads.',
      'com.inmobi.ads.',
      'com.anythink.',
      'com.tradplus.ads.',
      'com.tencent.bugly.',
      'com.mixpanel.android.',
      'com.amplitude.',
      'com.posthog.',
      'com.onesignal.',
      'io.branch.',
      'com.singular.sdk.',
      'com.adapty.',
      'sg.bigo.ads.',
      'com.chartboost.sdk.',
      'com.fyber.inneractive.',
      'com.moloco.sdk.',
      'com.android.billingclient.',
      'com.qonversion.',
      'com.superwall.sdk.',
      'com.paddle.',
      'com.alipay.sdk.',
      'com.tencent.mm.opensdk.',
      'com.usercentrics.sdk.',
      'com.onetrust.otpublishers.',
      'io.didomi.sdk.',
      'com.cookiebot.',
      'com.openai.',
      'com.anthropic.',
      'com.google.ai.client.generativeai.',
      'com.google.firebase.messaging.',
      'com.auth0.android.',
      'io.agora.rtc',
      'im.zego.',
      'com.braze.',
      'io.intercom.android.',
      'com.tiktok.appevents.',
      'com.amazon.device.ads.',
      'com.snapchat.kit.sdk.',
      'io.bidmachine.',
      'net.pubnative.lite.sdk.',
      'com.five_corp.ad.',
      'com.yandex.mobile.ads.',
      'com.kwai.network.',
      'com.twitter.sdk.android.',
      'com.reddit.ads.',
      'com.pinterest.android.',
      'com.kakao.adfit.',
      'com.huawei.hms.ads.',
      'com.bytedance.sdk.openadsdk.',
      'com.clerk.',
      'com.facebook.login.',
      'com.google.android.gms.ads.admanager.',
      'com.google.android.gms.auth.api.signin.',
      'com.ironsource.mediationsdk.',
      'com.lemonsqueezy.',
      'com.paypal.android.',
      'com.tiktok.TikTokBusinessSdk',
      'io.github.jan.supabase.',
      'io.sentry.android.',
      'com.adyen.checkout.',
      'com.airwallex.android.',
      'com.razorpay.',
      'com.mercadopago.android.',
      'com.checkout.',
      'sqip.',
      'com.klarna.mobile.',
    ]
    for (const prefix of knownPrefixes) {
      if (text.includes(prefix)) {
        if (prefix === 'firebase_analytics_collection_enabled') {
          rawDependencies.add('com.google.firebase.analytics.')
        } else if (prefix === 'com.facebook.CustomTabMainActivity') {
          rawDependencies.add('com.facebook.FacebookActivity')
        } else {
          rawDependencies.add(prefix)
        }
      }
    }

    if (state.appIdentifier === 'com.unknown.androidapp') {
      const providerPkgMatch = text.match(/([a-z][a-z0-9_]*\.[a-z][a-z0-9_.]*)\.(?:firebaseinitprovider|FacebookInitProvider|applovininitprovider)/i)
      if (providerPkgMatch) {
        state.appIdentifier = providerPkgMatch[1]
      }
    }
    if (text.includes('testOnly')) {
      state.binaryHygieneFlags.add('ANDROID_TEST_ONLY_ENABLED:android:testOnly attribute detected')
    }
    if (text.includes('requestLegacyExternalStorage')) {
      state.binaryHygieneFlags.add('ANDROID_REQUEST_LEGACY_EXTERNAL_STORAGE:android:requestLegacyExternalStorage detected')
    }
    if (text.includes('largeHeap')) {
      state.binaryHygieneFlags.add('ANDROID_LARGE_HEAP_ENABLED:android:largeHeap detected')
    }
    if (text.includes('sharedUserId')) {
      state.binaryHygieneFlags.add('ANDROID_SHARED_USER_ID_DEPRECATED:android:sharedUserId deprecated in API 29')
    }
    if (state.allowBackup && !text.includes('dataExtractionRules') && !text.includes('fullBackupContent')) {
      state.binaryHygieneFlags.add('ANDROID_BACKUP_WITHOUT_EXTRACTION_RULES:allowBackup=true without dataExtractionRules/fullBackupContent')
    }
    if (state.allowBackup) {
      state.binaryHygieneFlags.add('ANDROID_BACKUP_WITH_SENSITIVE_SDK:allowBackup=true')
    }
    const hasHardwarePerm =
      permissions.has('android.permission.CAMERA') ||
      permissions.has('android.permission.CALL_PHONE') ||
      permissions.has('android.permission.SEND_SMS')
    if (hasHardwarePerm && !text.includes('uses-feature')) {
      state.binaryHygieneFlags.add('ANDROID_USES_FEATURE_REQUIRED_IMPLICIT:Hardware permission declared without explicit uses-feature required=false')
    }
    const httpMatches = text.match(/http:\/\/(?!schemas\.android\.com|localhost|127\.0\.0\.1|www\.w3\.org)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s<"']*/g)
    if (httpMatches && httpMatches.length > 0) {
      state.binaryHygieneFlags.add(`ANDROID_CLEARTEXT_HTTP_URL_IN_DEX:${Array.from(new Set(httpMatches)).slice(0, 3).join(', ')}`)
    }
  }
  for (const [entryName, entryBytes] of Object.entries(entries)) {
    if (/network_security_config\.xml$/i.test(entryName)) {
      const nscText = extractPrintableStrings(entryBytes)
      if (nscText.includes('user') && nscText.includes('certificates')) {
        state.binaryHygieneFlags.add(`ANDROID_NETSEC_TRUSTS_USER_CA:${entryName} trusts user-installed CA certificates`)
      }
      if (nscText.includes('cleartextTrafficPermitted')) {
        state.binaryHygieneFlags.add(`ANDROID_NETSEC_CLEARTEXT_PERMITTED:${entryName} permits cleartext traffic`)
      }
    }
    if (entryName.endsWith('.so') && entryBytes.length > 64) {
      const tailSample = strFromU8(entryBytes.subarray(Math.max(0, entryBytes.length - 8192)), true)
      if (tailSample.includes('.debug_info')) {
        state.binaryHygieneFlags.add(`ANDROID_UNCOMPRESSED_NATIVE_DEBUG_SYMBOLS:${entryName}`)
      }
    }
  }
}

const parseAndroidArchive = async (file: File): Promise<ParsedAppMetadata> => {
  const buffer = new Uint8Array(await file.arrayBuffer())
  const rawDependencies = new Set<string>()
  const permissions = new Set<string>()
  const nativeAbis = new Set<string>()
  const state = {
    hasNativeSoLibs: false,
    appIdentifier: 'com.unknown.androidapp',
    appVersion: '1.0.0',
    targetSdkVersion: undefined as number | undefined,
    debuggable: false,
    usesCleartextTraffic: false,
    allowBackup: false,
    adMobAppId: '',
    hasConsentModeV2Keys: false,
    facebookAutoLogAppEventsEnabled: false,
    debugSigned: false,
    unprotectedExportedComponents: new Set<string>(),
    detectedSecretTypes: new Set<string>(),
    devEndpoints: new Set<string>(),
    unaligned16KbSoLibs: new Set<string>(),
    registeredUrlSchemes: new Set<string>(),
    appLinkHosts: new Set<string>(),
    unverifiedHttpLinkHosts: new Set<string>(),
    foregroundServiceTypes: new Set<string>(),
    hasServiceMissingFgsType: false,
    usesDeprecatedSafetyNet: false,
    locksOrientationOrNonResizable: false,
    adTestModeIndicators: new Set<string>(),
    asiSecurityFindings: new Set<string>(),
    templateSpamIndicators: new Set<string>(),
    binaryHygieneFlags: new Set<string>(),
  }

  collectAndroidFromZipBytes(buffer, rawDependencies, permissions, nativeAbis, state)

  const ext = file.name.toLowerCase().endsWith('.aab') ? '.aab' : '.apk'
  if (ext === '.apk') {
    const tailStr = strFromU8(buffer.subarray(Math.max(0, buffer.length - 65536)), true)
    if (!tailStr.includes('APK Sig Block 42')) {
      state.binaryHygieneFlags.add('ANDROID_APK_SIGNATURE_V2_MISSING:APK Signature Scheme v2/v3 block not found')
    }
  }
  for (const comp of state.unprotectedExportedComponents) {
    if (comp.startsWith('provider:')) {
      state.binaryHygieneFlags.add(`ANDROID_EXPORTED_CONTENT_PROVIDER:${comp}`)
    } else if (comp.startsWith('receiver:')) {
      state.binaryHygieneFlags.add(`ANDROID_EXPORTED_BROADCAST_RECEIVER:${comp}`)
    } else if (comp.startsWith('service:')) {
      state.binaryHygieneFlags.add(`ANDROID_EXPORTED_SERVICE:${comp}`)
    }
  }
  if (state.unverifiedHttpLinkHosts.size > 0) {
    state.binaryHygieneFlags.add(`ANDROID_EXPORTED_ACTIVITY_DEEP_LINK_VALIDATION:${Array.from(state.unverifiedHttpLinkHosts).slice(0, 4).join(', ')}`)
  }
  const summary = [
    `平台：Android (${ext})`,
    `包名：${state.appIdentifier}`,
    `版本：${state.appVersion}`,
    ...(state.targetSdkVersion ? [`targetSdk：${state.targetSdkVersion}`] : []),
    `检出权限：${permissions.size} 个`,
    `原生架构：${nativeAbis.size ? Array.from(nativeAbis).join('/') : '纯字节码'}`,
    ...(state.registeredUrlSchemes.size ? [`Deep Link 协议：${Array.from(state.registeredUrlSchemes).slice(0, 3).join(', ')}`] : []),
    ...(state.appLinkHosts.size ? [`App Links 域名：${Array.from(state.appLinkHosts).slice(0, 2).join(', ')}`] : []),
    ...(state.unaligned16KbSoLibs.size ? [`16KB 未对齐 .so：${state.unaligned16KbSoLibs.size} 个`] : []),
    ...(state.unprotectedExportedComponents.size ? [`裸露导出组件：${state.unprotectedExportedComponents.size} 个`] : []),
  ]

  return {
    fileName: file.name,
    platform: 'android',
    inputMode: 'binary',
    appIdentifier: state.appIdentifier,
    appVersion: state.appVersion,
    targetSdkVersion: state.targetSdkVersion,
    hasPrivacyManifest: false,
    manifestKeys: {},
    entitlements: [],
    skadnetworkIds: [],
    rawDependencies: Array.from(rawDependencies),
    adMobAppId: state.adMobAppId,
    hasConsentModeV2Keys: state.hasConsentModeV2Keys,
    facebookAutoLogAppEventsEnabled: state.facebookAutoLogAppEventsEnabled,
    permissions: Array.from(permissions),
    debuggable: state.debuggable,
    usesCleartextTraffic: state.usesCleartextTraffic,
    allowBackup: state.allowBackup,
    nativeAbis: Array.from(nativeAbis),
    hasNativeSoLibs: state.hasNativeSoLibs,
    atsAllowsArbitraryLoads: false,
    backgroundModes: [],
    querySchemes: [],
    detectedSecretTypes: Array.from(state.detectedSecretTypes),
    unprotectedExportedComponents: Array.from(state.unprotectedExportedComponents),
    debugSigned: state.debugSigned,
    devEndpoints: Array.from(state.devEndpoints),
    unaligned16KbSoLibs: Array.from(state.unaligned16KbSoLibs),
    registeredUrlSchemes: Array.from(state.registeredUrlSchemes),
    appLinkHosts: Array.from(state.appLinkHosts),
    unverifiedHttpLinkHosts: Array.from(state.unverifiedHttpLinkHosts),
    foregroundServiceTypes: Array.from(state.foregroundServiceTypes),
    hasServiceMissingFgsType: state.hasServiceMissingFgsType,
    usesDeprecatedSafetyNet: state.usesDeprecatedSafetyNet,
    locksOrientationOrNonResizable: state.locksOrientationOrNonResizable,
    adTestModeIndicators: Array.from(state.adTestModeIndicators),
    asiSecurityFindings: Array.from(state.asiSecurityFindings),
    templateSpamIndicators: Array.from(state.templateSpamIndicators),
    binaryHygieneFlags: Array.from(state.binaryHygieneFlags),
    packageSizeBytes: file.size,
    autoSummary: summary,
  }
}

const parseConfigTextFile = async (file: File): Promise<ParsedAppMetadata> => {
  const text = await file.text()
  const lower = file.name.toLowerCase()
  const deps = new Set<string>()
  let platform: 'ios' | 'android' = 'ios'
  let appIdentifier = 'com.example.app'
  let adMobAppId = ''
  const manifestKeys: Record<string, string> = {}
  let hasConsentModeV2Keys = false

  if (lower === 'package.json') {
    const pkg = JSON.parse(text)
    const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
    Object.entries(allDeps).forEach(([name, ver]) => {
      const clean = String(ver).replace(/^[^0-9]*/, '')
      deps.add(clean ? `${name}:${clean}` : name)
    })
    if (pkg.name) appIdentifier = `com.app.${String(pkg.name).replace(/[^a-zA-Z0-9]/g, '')}`
  } else if (lower === 'podfile.lock') {
    platform = 'ios'
    for (const m of text.matchAll(/^\s+-\s+([A-Za-z0-9_/-]+)\s+\(([^)]+)\)/gm)) {
      deps.add(`${m[1]}:${m[2]}`)
    }
  } else if (lower === 'package.resolved' || lower.endsWith('.resolved')) {
    platform = 'ios'
    try {
      const parsed = JSON.parse(text)
      const pins = Array.isArray(parsed?.pins)
        ? parsed.pins
        : Array.isArray(parsed?.object?.pins)
          ? parsed.object.pins
          : []
      for (const pin of pins) {
        const name = pin.identity || pin.package || ''
        const ver = pin.state?.version || ''
        if (name) {
          deps.add(ver ? `${name}:${ver}` : name)
        }
      }
    } catch {
      // ignore malformed resolved json
    }
  } else if (lower === 'pubspec.lock') {
    for (const m of text.matchAll(/^  ([a-z0-9_]+):\n[\s\S]*?version:\s*"([^"]+)"/gm)) {
      deps.add(`${m[1]}:${m[2]}`)
    }
  } else if (lower.endsWith('.plist')) {
    platform = 'ios'
    const bundleId = extractPlistStringValue(text, 'CFBundleIdentifier')
    if (!bundleId && !text.includes('CFBundleExecutable') && !text.includes('CFBundleName')) {
      throw new Error('该文件不是有效的 iOS Info.plist（未包含 CFBundleIdentifier，可能是 macOS 系统或 launchd 配置文件），请拖入 .ipa 安装包或真正的 Info.plist。')
    }
    appIdentifier = bundleId || appIdentifier
    adMobAppId = extractPlistStringValue(text, 'GADApplicationIdentifier')
    if (text.includes('NSUserTrackingUsageDescription')) manifestKeys.NSUserTrackingUsageDescription = 'detected'
    if (text.includes('ITSAppUsesNonExemptEncryption')) manifestKeys.ITSAppUsesNonExemptEncryption = 'detected'
    hasConsentModeV2Keys = CONSENT_V2_IOS_KEYS.every((k) => text.includes(k))
  } else if (lower === 'androidmanifest.xml') {
    platform = 'android'
    const pkgMatch = text.match(/package="([^"]+)"/)
    if (pkgMatch) appIdentifier = pkgMatch[1]
    const admobMatch = text.match(/ca-app-pub-[0-9]+~[0-9]+/)
    if (admobMatch) adMobAppId = admobMatch[0]
    hasConsentModeV2Keys = CONSENT_V2_ANDROID_KEYS.every((k) => text.includes(k))
  }

  return {
    fileName: file.name,
    platform,
    inputMode: 'config',
    appIdentifier,
    appVersion: '1.0.0',
    hasPrivacyManifest: false,
    manifestKeys,
    entitlements: [],
    skadnetworkIds: [],
    rawDependencies: Array.from(deps),
    adMobAppId,
    hasConsentModeV2Keys,
    facebookAutoLogAppEventsEnabled: false,
    permissions: [],
    debuggable: false,
    usesCleartextTraffic: false,
    allowBackup: false,
    nativeAbis: [],
    hasNativeSoLibs: false,
    atsAllowsArbitraryLoads: false,
    backgroundModes: [],
    querySchemes: [],
    autoSummary: [`配置文件：${file.name}`, `提取依赖：${deps.size} 个`],
  }
}

/** 统一本地解析入口：自动识别 .ipa / .apk / .aab 二进制包或工程配置文件。 */
export const parseAppPackageOrConfig = async (file: File): Promise<ParsedAppMetadata> => {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.ipa')) {
    return await parseIpaFile(file)
  }
  if (lower.endsWith('.apk') || lower.endsWith('.aab') || lower.endsWith('.xapk') || lower.endsWith('.apks')) {
    return await parseAndroidArchive(file)
  }
  return await parseConfigTextFile(file)
}
