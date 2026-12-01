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
  let hasPrivacyManifest = false

  const entries = unzipSync(buffer, {
    filter(entry) {
      const name = entry.name
      const fwMatch = name.match(/^Payload\/[^/]+\.app\/Frameworks\/([^/]+)\.framework\//)
      if (fwMatch) {
        frameworkNames.add(fwMatch[1])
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
  const declaredRequiredReasonApis = new Set<string>()
  const manifestKeys: Record<string, string> = {}
  const entitlements: string[] = []
  const skadnetworkIds = new Set<string>()
  const backgroundModes = new Set<string>()
  const querySchemes = new Set<string>()
  const rawDependencies: string[] = []

  const infoPlistEntry = Object.keys(entries).find((k) => /^Payload\/[^/]+\.app\/Info\.plist$/i.test(k))
  if (infoPlistEntry) {
    const rawBytes = entries[infoPlistEntry]
    const text = extractPrintableStrings(rawBytes)
    const isXml = text.includes('<plist')

    if (isXml) {
      appIdentifier = extractPlistStringValue(text, 'CFBundleIdentifier') || appIdentifier
      appVersion = extractPlistStringValue(text, 'CFBundleShortVersionString') || appVersion
      adMobAppId = extractPlistStringValue(text, 'GADApplicationIdentifier')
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
    declaredRequiredReasonApis: Array.from(declaredRequiredReasonApis),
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
  }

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
      } else if (tag === 'uses-permission' || tag === 'uses-permission-sdk-23') {
        if (typeof attrs.name === 'string') result.permissions.push(attrs.name)
      } else if (tag === 'meta-data') {
        if (typeof attrs.name === 'string' && attrs.value !== undefined) {
          result.metaData[attrs.name] = attrs.value
        }
      } else if (tag === 'activity' || tag === 'service' || tag === 'provider' || tag === 'receiver') {
        if (typeof attrs.name === 'string') result.componentNames.push(attrs.name)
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
        return false
      }
      if (name === 'AndroidManifest.xml' || name === 'base/manifest/AndroidManifest.xml') {
        return true
      }
      if (/^META-INF\/[^/]+\.version$/i.test(name) || /^base\/root\/META-INF\/[^/]+\.version$/i.test(name)) {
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
      if (!isIgnoredAndroidBaseDep(fileBase)) {
        const ver = strFromU8(bytes).trim()
        rawDependencies.add(ver ? `${fileBase}:${ver}` : fileBase)
      }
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
      'io.sentry.android.',
      'com.revenuecat.purchases.',
      'com.stripe.android.',
      'com.braintreepayments.api.',
      'com.appsflyer.',
      'com.adjust.sdk.',
      'com.bytedance.sdk.pangle',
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
  } else if (lower === 'pubspec.lock') {
    for (const m of text.matchAll(/^  ([a-z0-9_]+):\n[\s\S]*?version:\s*"([^"]+)"/gm)) {
      deps.add(`${m[1]}:${m[2]}`)
    }
  } else if (lower.endsWith('.plist')) {
    platform = 'ios'
    appIdentifier = extractPlistStringValue(text, 'CFBundleIdentifier') || appIdentifier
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
