import { parseAppPackageOrConfig } from './appPackageParser'

self.onmessage = async (event: MessageEvent<{ file: File }>) => {
  try {
    const result = await parseAppPackageOrConfig(event.data.file)
    self.postMessage({ ok: true, result })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '文件解析失败，请确认文件格式有效'
    self.postMessage({ ok: false, error: message })
  }
}
