import { parseAppPackageOrConfig, type ParsedAppMetadata } from './appPackageParser'

/** 在 Web Worker 后台线程中解析安装包，避免大包解压阻塞浏览器主线程。 */
export const parseAppPackageInWorker = (file: File): Promise<ParsedAppMetadata> => {
  if (typeof Worker === 'undefined') {
    return parseAppPackageOrConfig(file)
  }
  return new Promise<ParsedAppMetadata>((resolve, reject) => {
    const worker = new Worker(new URL('./appPackageParser.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = (event: MessageEvent<{ ok: boolean; result?: ParsedAppMetadata; error?: string }>) => {
      worker.terminate()
      if (event.data.ok && event.data.result) {
        resolve(event.data.result)
      } else {
        reject(new Error(event.data.error || '文件解析失败'))
      }
    }
    worker.onerror = (err) => {
      worker.terminate()
      reject(new Error(err.message || '后台解析线程异常'))
    }
    worker.postMessage({ file })
  })
}
