import { strFromU8 } from 'fflate'

export type PlistValue =
  | null
  | boolean
  | number
  | string
  | Uint8Array
  | PlistValue[]
  | { [key: string]: PlistValue }

const BPLIST_MAGIC = 'bplist00'
const MAX_RECURSION_DEPTH = 32

/** 判断字节数组是否为 Apple 二进制 Plist (bplist00)。 */
export const isBinaryPlist = (bytes: Uint8Array): boolean => {
  if (bytes.length < 40) return false
  for (let i = 0; i < BPLIST_MAGIC.length; i++) {
    if (bytes[i] !== BPLIST_MAGIC.charCodeAt(i)) return false
  }
  return true
}

const readUintBE = (bytes: Uint8Array, offset: number, length: number): number => {
  let value = 0
  for (let i = 0; i < length; i++) {
    value = value * 256 + bytes[offset + i]
  }
  return value
}

const decodeUtf16BE = (bytes: Uint8Array, offset: number, charCount: number): string => {
  const parts: string[] = []
  const end = Math.min(bytes.length, offset + charCount * 2)
  for (let p = offset; p + 1 < end; p += 2) {
    parts.push(String.fromCharCode((bytes[p] << 8) | bytes[p + 1]))
  }
  return parts.join('')
}

/** 轻量级 Apple Binary Plist (bplist00) 解析器，无外部依赖。 */
export const parseBinaryPlist = (bytes: Uint8Array): PlistValue | null => {
  if (!isBinaryPlist(bytes)) return null

  try {
    const trailerOffset = bytes.length - 32
    const offsetIntSize = bytes[trailerOffset + 6]
    const objectRefSize = bytes[trailerOffset + 7]
    const numObjects = readUintBE(bytes, trailerOffset + 8, 8)
    const topObject = readUintBE(bytes, trailerOffset + 16, 8)
    const offsetTableOffset = readUintBE(bytes, trailerOffset + 24, 8)

    if (
      offsetIntSize < 1 ||
      offsetIntSize > 8 ||
      objectRefSize < 1 ||
      objectRefSize > 8 ||
      numObjects <= 0 ||
      topObject >= numObjects ||
      offsetTableOffset + numObjects * offsetIntSize > trailerOffset
    ) {
      return null
    }

    const offsets = new Array<number>(numObjects)
    for (let i = 0; i < numObjects; i++) {
      offsets[i] = readUintBE(bytes, offsetTableOffset + i * offsetIntSize, offsetIntSize)
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

    const readLength = (objInfo: number, nextPos: number): { len: number; dataPos: number } => {
      if (objInfo !== 0x0f) {
        return { len: objInfo, dataPos: nextPos }
      }
      const intMarker = bytes[nextPos]
      const intSize = 1 << (intMarker & 0x0f)
      const len = readUintBE(bytes, nextPos + 1, intSize)
      return { len, dataPos: nextPos + 1 + intSize }
    }

    const parseObject = (index: number, depth: number): PlistValue => {
      if (depth > MAX_RECURSION_DEPTH || index < 0 || index >= numObjects) return null
      const offset = offsets[index]
      if (offset < 8 || offset >= offsetTableOffset) return null

      const marker = bytes[offset]
      const objType = (marker & 0xf0) >> 4
      const objInfo = marker & 0x0f

      if (objType === 0x0) {
        if (objInfo === 0x08) return false
        if (objInfo === 0x09) return true
        return null
      }
      if (objType === 0x1) {
        const byteCount = 1 << objInfo
        if (offset + 1 + byteCount > bytes.length) return 0
        return readUintBE(bytes, offset + 1, byteCount)
      }
      if (objType === 0x2) {
        const byteCount = 1 << objInfo
        if (byteCount === 4 && offset + 5 <= bytes.length) return view.getFloat32(offset + 1, false)
        if (byteCount === 8 && offset + 9 <= bytes.length) return view.getFloat64(offset + 1, false)
        return 0
      }
      if (objType === 0x3) {
        if (offset + 9 <= bytes.length) return view.getFloat64(offset + 1, false)
        return 0
      }
      if (objType === 0x4) {
        const { len, dataPos } = readLength(objInfo, offset + 1)
        return bytes.subarray(dataPos, Math.min(dataPos + len, bytes.length))
      }
      if (objType === 0x5) {
        const { len, dataPos } = readLength(objInfo, offset + 1)
        return strFromU8(bytes.subarray(dataPos, Math.min(dataPos + len, bytes.length)), true)
      }
      if (objType === 0x6) {
        const { len, dataPos } = readLength(objInfo, offset + 1)
        return decodeUtf16BE(bytes, dataPos, len)
      }
      if (objType === 0xa || objType === 0xc) {
        const { len, dataPos } = readLength(objInfo, offset + 1)
        const arr: PlistValue[] = []
        for (let i = 0; i < len; i++) {
          const refPos = dataPos + i * objectRefSize
          if (refPos + objectRefSize > bytes.length) break
          const refIdx = readUintBE(bytes, refPos, objectRefSize)
          arr.push(parseObject(refIdx, depth + 1))
        }
        return arr
      }
      if (objType === 0xd) {
        const { len, dataPos } = readLength(objInfo, offset + 1)
        const dict: { [key: string]: PlistValue } = {}
        const valRefsStart = dataPos + len * objectRefSize
        for (let i = 0; i < len; i++) {
          const keyRefPos = dataPos + i * objectRefSize
          const valRefPos = valRefsStart + i * objectRefSize
          if (valRefPos + objectRefSize > bytes.length) break
          const keyIdx = readUintBE(bytes, keyRefPos, objectRefSize)
          const valIdx = readUintBE(bytes, valRefPos, objectRefSize)
          const keyVal = parseObject(keyIdx, depth + 1)
          if (typeof keyVal === 'string') {
            dict[keyVal] = parseObject(valIdx, depth + 1)
          }
        }
        return dict
      }
      return null
    }

    return parseObject(topObject, 0)
  } catch {
    return null
  }
}
