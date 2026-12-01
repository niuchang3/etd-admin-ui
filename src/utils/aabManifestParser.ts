import { strFromU8 } from 'fflate'

export interface ParsedAndroidManifestData {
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
  hasServiceMissingFgsType: boolean
  locksOrientationOrNonResizable: boolean
}

interface ProtoXmlElement {
  name: string
  attrs: Record<string, string | boolean | number>
  children: ProtoXmlElement[]
}

const readVarint = (bytes: Uint8Array, start: number): { value: number; next: number } => {
  let value = 0
  let shift = 0
  let pos = start
  while (pos < bytes.length && shift < 53) {
    const b = bytes[pos++]
    value += (b & 0x7f) * Math.pow(2, shift)
    if ((b & 0x80) === 0) {
      return { value, next: pos }
    }
    shift += 7
  }
  return { value, next: pos }
}

const skipField = (bytes: Uint8Array, pos: number, wireType: number): number => {
  if (wireType === 0) return readVarint(bytes, pos).next
  if (wireType === 1) return Math.min(bytes.length, pos + 8)
  if (wireType === 2) {
    const len = readVarint(bytes, pos)
    return Math.min(bytes.length, len.next + len.value)
  }
  if (wireType === 5) return Math.min(bytes.length, pos + 4)
  return bytes.length
}

const parsePrimitiveValue = (bytes: Uint8Array): string | boolean | number | undefined => {
  let pos = 0
  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos)
    pos = tag.next
    const fieldNum = tag.value >>> 3
    const wireType = tag.value & 0x07
    if (wireType === 0 && (fieldNum === 3 || fieldNum === 4)) {
      const v = readVarint(bytes, pos)
      return v.value
    }
    if (wireType === 0 && fieldNum === 5) {
      const v = readVarint(bytes, pos)
      return v.value !== 0
    }
    pos = skipField(bytes, pos, wireType)
  }
  return undefined
}

const parseCompiledItemValue = (bytes: Uint8Array): string | boolean | number | undefined => {
  let pos = 0
  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos)
    pos = tag.next
    const fieldNum = tag.value >>> 3
    const wireType = tag.value & 0x07
    if (wireType === 2 && fieldNum === 2) {
      // Item.str -> String.value (field 1)
      const len = readVarint(bytes, pos)
      const sub = bytes.subarray(len.next, Math.min(bytes.length, len.next + len.value))
      pos = len.next + len.value
      const strVal = readSingleStringField(sub, 1)
      if (strVal !== undefined) return strVal
      continue
    }
    if (wireType === 2 && fieldNum === 7) {
      // Item.prim -> Primitive
      const len = readVarint(bytes, pos)
      const sub = bytes.subarray(len.next, Math.min(bytes.length, len.next + len.value))
      pos = len.next + len.value
      const primVal = parsePrimitiveValue(sub)
      if (primVal !== undefined) return primVal
      continue
    }
    pos = skipField(bytes, pos, wireType)
  }
  return undefined
}

const readSingleStringField = (bytes: Uint8Array, targetField: number): string | undefined => {
  let pos = 0
  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos)
    pos = tag.next
    const fieldNum = tag.value >>> 3
    const wireType = tag.value & 0x07
    if (wireType === 2 && fieldNum === targetField) {
      const len = readVarint(bytes, pos)
      return strFromU8(bytes.subarray(len.next, Math.min(bytes.length, len.next + len.value)))
    }
    pos = skipField(bytes, pos, wireType)
  }
  return undefined
}

const parseXmlAttribute = (
  bytes: Uint8Array
): { name: string; value: string | boolean | number } | null => {
  let pos = 0
  let name = ''
  let strValue: string | undefined
  let compiledValue: string | boolean | number | undefined

  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos)
    pos = tag.next
    const fieldNum = tag.value >>> 3
    const wireType = tag.value & 0x07
    if (wireType === 2) {
      const len = readVarint(bytes, pos)
      const end = Math.min(bytes.length, len.next + len.value)
      const slice = bytes.subarray(len.next, end)
      pos = end
      if (fieldNum === 2) {
        name = strFromU8(slice)
      } else if (fieldNum === 3) {
        strValue = strFromU8(slice)
      } else if (fieldNum === 5) {
        compiledValue = parseCompiledItemValue(slice)
      }
      continue
    }
    pos = skipField(bytes, pos, wireType)
  }

  if (!name) return null
  if (compiledValue !== undefined) return { name, value: compiledValue }
  if (strValue !== undefined) {
    if (strValue === 'true') return { name, value: true }
    if (strValue === 'false') return { name, value: false }
    if (/^\d+$/.test(strValue)) return { name, value: Number(strValue) }
    return { name, value: strValue }
  }
  return null
}

const parseXmlElement = (bytes: Uint8Array, depth: number): ProtoXmlElement => {
  const elem: ProtoXmlElement = { name: '', attrs: {}, children: [] }
  if (depth > 24) return elem
  let pos = 0
  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos)
    pos = tag.next
    const fieldNum = tag.value >>> 3
    const wireType = tag.value & 0x07
    if (wireType === 2) {
      const len = readVarint(bytes, pos)
      const end = Math.min(bytes.length, len.next + len.value)
      const slice = bytes.subarray(len.next, end)
      pos = end
      if (fieldNum === 2) {
        elem.name = strFromU8(slice)
      } else if (fieldNum === 3) {
        const attr = parseXmlAttribute(slice)
        if (attr) elem.attrs[attr.name] = attr.value
      } else if (fieldNum === 4) {
        const child = parseXmlNode(slice, depth + 1)
        if (child) elem.children.push(child)
      }
      continue
    }
    pos = skipField(bytes, pos, wireType)
  }
  return elem
}

const parseXmlNode = (bytes: Uint8Array, depth: number): ProtoXmlElement | null => {
  let pos = 0
  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos)
    pos = tag.next
    const fieldNum = tag.value >>> 3
    const wireType = tag.value & 0x07
    if (wireType === 2 && fieldNum === 1) {
      const len = readVarint(bytes, pos)
      const end = Math.min(bytes.length, len.next + len.value)
      return parseXmlElement(bytes.subarray(len.next, end), depth)
    }
    pos = skipField(bytes, pos, wireType)
  }
  return null
}

const isLauncherComponent = (elem: ProtoXmlElement): boolean => {
  for (const child of elem.children) {
    if (child.name !== 'intent-filter') continue
    let hasMain = false
    let hasLauncher = false
    for (const sub of child.children) {
      if (sub.name === 'action' && sub.attrs.name === 'android.intent.action.MAIN') {
        hasMain = true
      }
      if (sub.name === 'category' && sub.attrs.name === 'android.intent.category.LAUNCHER') {
        hasLauncher = true
      }
    }
    if (hasMain && hasLauncher) return true
  }
  return false
}

const collectIntentFilterLinks = (
  filterElem: ProtoXmlElement,
  result: ParsedAndroidManifestData
) => {
  const autoVerify = filterElem.attrs.autoVerify === true
  const standardSchemes = new Set(['http', 'https', 'file', 'content', 'geo', 'tel', 'mailto', 'sms', 'smsto'])
  const schemes: string[] = []
  const hosts: string[] = []
  for (const sub of filterElem.children) {
    if (sub.name !== 'data') continue
    if (typeof sub.attrs.scheme === 'string' && sub.attrs.scheme.trim()) {
      schemes.push(sub.attrs.scheme.trim())
    }
    if (typeof sub.attrs.host === 'string' && sub.attrs.host.trim()) {
      hosts.push(sub.attrs.host.trim())
    }
  }
  let hasHttps = false
  for (const s of schemes) {
    const lower = s.toLowerCase()
    if (lower === 'https') {
      hasHttps = true
    } else if (!standardSchemes.has(lower)) {
      result.registeredUrlSchemes.push(s)
    }
  }
  if (hasHttps) {
    for (const h of hosts) {
      if (h.includes('.') && !h.includes('*')) {
        result.appLinkHosts.push(h)
        if (!autoVerify) result.unverifiedHttpLinkHosts.push(h)
      }
    }
  }
}

/** 解析 Android App Bundle (.aab) 中的 Protobuf 格式 base/manifest/AndroidManifest.xml。 */
export const parseAabProtobufManifest = (bytes: Uint8Array): ParsedAndroidManifestData | null => {
  try {
    const root = parseXmlNode(bytes, 0)
    if (!root || root.name !== 'manifest') return null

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

    if (typeof root.attrs.package === 'string') result.packageName = root.attrs.package
    if (typeof root.attrs.versionName === 'string') result.versionName = root.attrs.versionName

    const walk = (elem: ProtoXmlElement) => {
      const attrs = elem.attrs
      if (elem.name === 'uses-sdk') {
        if (typeof attrs.targetSdkVersion === 'number') result.targetSdkVersion = attrs.targetSdkVersion
      } else if (elem.name === 'uses-permission' || elem.name === 'uses-permission-sdk-23') {
        if (typeof attrs.name === 'string') result.permissions.push(attrs.name)
      } else if (elem.name === 'application') {
        if (typeof attrs.debuggable === 'boolean') result.debuggable = attrs.debuggable
        if (typeof attrs.usesCleartextTraffic === 'boolean') {
          result.usesCleartextTraffic = attrs.usesCleartextTraffic
        }
        if (typeof attrs.allowBackup === 'boolean') result.allowBackup = attrs.allowBackup
        if (attrs.resizeableActivity === false) result.locksOrientationOrNonResizable = true
      } else if (elem.name === 'meta-data') {
        if (typeof attrs.name === 'string' && attrs.value !== undefined) {
          result.metaData[attrs.name] = attrs.value
        }
      } else if (
        elem.name === 'activity' ||
        elem.name === 'service' ||
        elem.name === 'provider' ||
        elem.name === 'receiver'
      ) {
        if (elem.name === 'service' && attrs.foregroundServiceType !== undefined) {
          result.foregroundServiceTypes.push(String(attrs.foregroundServiceType))
        }
        if (elem.name === 'activity' && attrs.resizeableActivity === false) {
          result.locksOrientationOrNonResizable = true
        }
        if (typeof attrs.name === 'string') {
          result.componentNames.push(attrs.name)
          if (attrs.exported === true && !attrs.permission && !isLauncherComponent(elem)) {
            result.unprotectedExportedComponents.push(`${elem.name}:${attrs.name}`)
          }
        }
        for (const child of elem.children) {
          if (child.name === 'intent-filter') {
            collectIntentFilterLinks(child, result)
          }
        }
      }
      for (const child of elem.children) {
        walk(child)
      }
    }

    walk(root)

    const hasFgsPerm = result.permissions.some((p) => p === 'android.permission.FOREGROUND_SERVICE')
    if (hasFgsPerm && result.foregroundServiceTypes.length === 0) {
      result.hasServiceMissingFgsType = true
    }

    return result
  } catch {
    return null
  }
}
