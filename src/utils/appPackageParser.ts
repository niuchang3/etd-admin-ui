import { unzipSync, strFromU8 } from 'fflate'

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

const parseIpaFile = async (file: File): Promise<ParsedAppMetadata> => {
  const buffer = new Uint8Array(await file.arrayBuffer())
  const frameworkNames = new Set<string>()
  const signedFrameworks = new Set<string>()
  let hasPrivacyManifest = false

  const entries = unzipSync(buffer, {
    filter(entry) {
      const name = entry.name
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

  let appIdentifier = 'com.unknown.iosapp'
  let appVersion = '1.0.0'
  let adMobAppId = ''
  let hasConsentModeV2Keys = false
  let facebookAutoLogAppEventsEnabled = false
  let atsAllowsArbitraryLoads = false
  let iosBuildSdkVersion = ''
  let iosMinimumOsVersion = ''
  const declaredRequiredReasonApis = new Set<string>()
  const manifestKeys: Record<string, string> = {}
  const entitlements: string[] = []
  const skadnetworkIds = new Set<string>()
  const backgroundModes = new Set<string>()
  const querySchemes = new Set<string>()
  const registeredUrlSchemes = new Set<string>()
  const bonjourServices = new Set<string>()
  const detectedSecretTypes = new Set<string>()
  const devEndpoints = new Set<string>()
  const adTestModeIndicators = new Set<string>()
  const rawDependencies: string[] = []

  const infoPlistEntry = Object.keys(entries).find((k) => /^Payload\/[^/]+\.app\/Info\.plist$/i.test(k))
  if (infoPlistEntry) {
    const rawBytes = entries[infoPlistEntry]
    const text = extractPrintableStrings(rawBytes)
    scanSecretsAndDevEndpoints(text, 'Info.plist', detectedSecretTypes, devEndpoints)
    scanAdTestModeIndicators(text, 'Info.plist', adTestModeIndicators)
    const isXml = text.includes('<plist')

    if (isXml) {
      appIdentifier = extractPlistStringValue(text, 'CFBundleIdentifier') || appIdentifier
      appVersion = extractPlistStringValue(text, 'CFBundleShortVersionString') || appVersion
      adMobAppId = extractPlistStringValue(text, 'GADApplicationIdentifier')
      iosMinimumOsVersion = extractPlistStringValue(text, 'MinimumOSVersion')
      const dtPlatformVersion = extractPlistStringValue(text, 'DTPlatformVersion')
      const dtSdkName = extractPlistStringValue(text, 'DTSDKName')
      if (dtPlatformVersion) {
        iosBuildSdkVersion = dtPlatformVersion
      } else if (dtSdkName) {
        const sdkVerMatch = dtSdkName.match(/([0-9]+\.[0-9]+)/)
        if (sdkVerMatch) iosBuildSdkVersion = sdkVerMatch[1]
      }
      const usageMatches = text.matchAll(/<key>(NS[A-Za-z]+UsageDescription)<\/key>\s*<string>([^<]*)<\/string>/g)
      for (const m of usageMatches) {
        manifestKeys[m[1]] = m[2].trim()
      }
      atsAllowsArbitraryLoads = /<key>NSAllowsArbitraryLoads<\/key>\s*<true\s*\/>/.test(text)
    } else {
      const bundleGuess = text.match(/\b([a-zA-Z0-9-]+\.[a-zA-Z0-9-]+\.[a-zA-Z0-9.-]+)\b/)
      if (bundleGuess) appIdentifier = bundleGuess[1]
      const admobMatch = text.match(/ca-app-pub-[0-9]+~[0-9]+/)
      if (admobMatch) adMobAppId = admobMatch[0]
      const sdkNameGuess = text.match(/iphoneos([0-9]+\.[0-9]+)/i)
      if (sdkNameGuess) iosBuildSdkVersion = sdkNameGuess[1]
      if (text.includes('NSAllowsArbitraryLoads')) atsAllowsArbitraryLoads = true
    }

    if (text.includes('NSUserTrackingUsageDescription') && !manifestKeys.NSUserTrackingUsageDescription) {
      manifestKeys.NSUserTrackingUsageDescription = 'detected'
    }
    if (text.includes('ITSAppUsesNonExemptEncryption')) {
      manifestKeys.ITSAppUsesNonExemptEncryption = 'detected'
    }
    const attrEndpoint = extractPlistStringValue(text, 'NSAdvertisingAttributionReportEndpoint')
    if (attrEndpoint) {
      manifestKeys.NSAdvertisingAttributionReportEndpoint = attrEndpoint
    }
    if (text.includes('FacebookAutoLogAppEventsEnabled')) {
      facebookAutoLogAppEventsEnabled = !text.includes('<key>FacebookAutoLogAppEventsEnabled</key>\n\t<false/>')
    }
    hasConsentModeV2Keys = CONSENT_V2_IOS_KEYS.every((k) => text.includes(k))

    for (const mode of ['location', 'audio', 'voip', 'bluetooth-central']) {
      if (text.includes('UIBackgroundModes') && text.includes(mode)) backgroundModes.add(mode)
    }
    for (const scheme of ['alipay', 'weixin', 'wechat', 'paypal', 'venmo']) {
      if (text.includes('LSApplicationQueriesSchemes') && text.toLowerCase().includes(scheme)) {
        querySchemes.add(scheme)
      }
    }

    const skanMatches = text.matchAll(/([a-z0-9]{10}\.skadnetwork)/gi)
    for (const m of skanMatches) {
      skadnetworkIds.add(m[1].toLowerCase())
    }
    const urlSchemesBlocks = text.matchAll(/<key>CFBundleURLSchemes<\/key>\s*<array>([\s\S]*?)<\/array>/gi)
    for (const blk of urlSchemesBlocks) {
      const schemeItems = blk[1].matchAll(/<string>([^<]+)<\/string>/gi)
      for (const sm of schemeItems) {
        const s = sm[1].trim()
        if (s) registeredUrlSchemes.add(s)
      }
    }
    const bonjourBlocks = text.matchAll(/<key>NSBonjourServices<\/key>\s*<array>([\s\S]*?)<\/array>/gi)
    for (const blk of bonjourBlocks) {
      const items = blk[1].matchAll(/<string>([^<]+)<\/string>/gi)
      for (const im of items) {
        const b = im[1].trim()
        if (b) bonjourServices.add(b)
      }
    }
  }

  const privacyEntry = Object.keys(entries).find((k) =>
    /^Payload\/[^/]+\.app\/PrivacyInfo\.xcprivacy$/i.test(k)
  )
  if (privacyEntry) {
    const privText = extractPrintableStrings(entries[privacyEntry])
    const apiMatches = privText.matchAll(/\b(NSPrivacyAccessedAPICategory[A-Za-z]+)\b/g)
    for (const m of apiMatches) {
      declaredRequiredReasonApis.add(m[1])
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
    if (provText.includes('com.apple.developer.storekit.external-purchase')) {
      entitlements.push('com.apple.developer.storekit.external-purchase')
    }
  }

  for (const fw of frameworkNames) {
    const fwPlistKey = Object.keys(entries).find((k) => k.endsWith(`/Frameworks/${fw}.framework/Info.plist`))
    let ver = ''
    if (fwPlistKey) {
      const fwText = extractPrintableStrings(entries[fwPlistKey])
      ver = extractPlistStringValue(fwText, 'CFBundleShortVersionString')
    }
    rawDependencies.push(ver ? `${fw}:${ver}` : fw)
  }

  const summary = [
    `平台：iOS (.ipa)`,
    `包名：${appIdentifier}`,
    `隐私清单：${hasPrivacyManifest ? '已包含' : '缺失'}`,
    `识别框架：${rawDependencies.length} 个`,
    `SKAN ID：${skadnetworkIds.size} 个`,
  ]

  const unsignedSdkFrameworks = Array.from(frameworkNames).filter(
    (fw) => !fw.startsWith('libswift') && !signedFrameworks.has(fw)
  )
  let iosIconHasAlphaChannel = false
  for (const [entryName, entryBytes] of Object.entries(entries)) {
    if (/^Payload\/[^/]+\.app\/AppIcon[^/]*\.png$/i.test(entryName) && entryBytes.length >= 26) {
      // PNG magic + IHDR colorType byte at offset 25: 4 (Grayscale+Alpha) or 6 (RGBA)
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
    appIdentifier,
    appVersion,
    hasPrivacyManifest,
    manifestKeys,
    entitlements,
    skadnetworkIds: Array.from(skadnetworkIds),
    rawDependencies,
    adMobAppId,
    hasConsentModeV2Keys,
    facebookAutoLogAppEventsEnabled,
    permissions: [],
    debuggable: false,
    usesCleartextTraffic: false,
    allowBackup: false,
    nativeAbis: [],
    hasNativeSoLibs: false,
    atsAllowsArbitraryLoads,
    backgroundModes: Array.from(backgroundModes),
    querySchemes: Array.from(querySchemes),
    iosBuildSdkVersion: iosBuildSdkVersion || undefined,
    iosMinimumOsVersion: iosMinimumOsVersion || undefined,
    declaredRequiredReasonApis: Array.from(declaredRequiredReasonApis),
    registeredUrlSchemes: Array.from(registeredUrlSchemes),
    unsignedSdkFrameworks,
    bonjourServices: Array.from(bonjourServices),
    detectedSecretTypes: Array.from(detectedSecretTypes),
    devEndpoints: Array.from(devEndpoints),
    adTestModeIndicators: Array.from(adTestModeIndicators),
    iosIconHasAlphaChannel,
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

interface ParsedAxmlData {
  packageName?: string
  versionName?: string
  targetSdkVersion?: number
  debuggable: boolean
  usesCleartextTraffic: boolean
  allowBackup: boolean
  permissions: string[]
  metaData: Record<string, string | boolean | number>
  componentNames: string[]
  unprotectedExportedComponents: string[]
  registeredUrlSchemes: string[]
  appLinkHosts: string[]
  unverifiedHttpLinkHosts: string[]
  foregroundServiceTypes: string[]
  locksOrientationOrNonResizable: boolean
}

/** 解析 64 位 ELF .so 的 PT_LOAD Program Header，确认所有 LOAD 段是否满足 16 KB (16384) 页对齐。 */
const isElf64Aligned16Kb = (bytes: Uint8Array): boolean => {
  if (bytes.length < 64) return true
  // ELF magic: 0x7F 'E' 'L' 'F', class=2 (64-bit), data=1 (little-endian)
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
      // PT_LOAD: p_align is uint64 at offset +48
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
  if (/\bsk-(?:proj-)?[0-9a-zA-Z_-]{32,}\b/.test(text)) {
    secrets.add(`OPENAI_API_KEY (${sourceLabel})`)
  }
  if (/\bAKIA[0-9A-Z]{16}\b/.test(text)) {
    secrets.add(`AWS_ACCESS_KEY_ID (${sourceLabel})`)
  }
  if (/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(text)) {
    secrets.add(`PRIVATE_KEY_PEM (${sourceLabel})`)
  }
  const devMatches = text.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::\d+)?/gi)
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
const parseBinaryAxml = (bytes: Uint8Array): ParsedAxmlData | null => {
  if (bytes.length < 16) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const fileType = view.getUint16(0, true)
  if (fileType !== 0x0003) return null // 非标准 AXML（例如 AAB Protobuf）

  const strings: string[] = []
  const result: ParsedAxmlData = {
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
    locksOrientationOrNonResizable: false,
  }
  let inIntentFilter = false
  let intentAutoVerify = false
  let intentSchemes: string[] = []
  let intentHosts: string[] = []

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
          const isMainLauncher = /mainactivity|launcher|splash/i.test(attrs.name)
          if (attrs.exported === true && !attrs.permission && !isMainLauncher) {
            result.unprotectedExportedComponents.push(`${tag}:${attrs.name}`)
          }
        }
      } else if (tag === 'intent-filter') {
        inIntentFilter = true
        intentAutoVerify = attrs.autoVerify === true
        intentSchemes = []
        intentHosts = []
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
      }
    }

    pos += chunkSize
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
    usesDeprecatedSafetyNet: boolean
    locksOrientationOrNonResizable: boolean
    adTestModeIndicators: Set<string>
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
      if (/^META-INF\/[^/]+\.(?:version|rsa|dsa|ec)$/i.test(name) || /^base\/root\/META-INF\/[^/]+\.version$/i.test(name)) {
        return true
      }
      if (/^(?:base\/)?assets\/.+\.(?:json|properties|txt|plist|env)$/i.test(name) && entry.originalSize <= 512 * 1024) {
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
    }
  })

  const manifestKey = Object.keys(entries).find(
    (k) => k === 'AndroidManifest.xml' || k === 'base/manifest/AndroidManifest.xml'
  )
  if (manifestKey) {
    const manifestBytes = entries[manifestKey]
    const axml = parseBinaryAxml(manifestBytes)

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
    usesDeprecatedSafetyNet: false,
    locksOrientationOrNonResizable: false,
    adTestModeIndicators: new Set<string>(),
  }

  collectAndroidFromZipBytes(buffer, rawDependencies, permissions, nativeAbis, state)

  const ext = file.name.toLowerCase().endsWith('.aab') ? '.aab' : '.apk'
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
    usesDeprecatedSafetyNet: state.usesDeprecatedSafetyNet,
    locksOrientationOrNonResizable: state.locksOrientationOrNonResizable,
    adTestModeIndicators: Array.from(state.adTestModeIndicators),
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
