import { vocalNotes } from './vocal'

self.onmessage = ({ data }: MessageEvent<{ samples: Float32Array }>) => {
  self.postMessage({ progress: 0, phase: '跟踪人声音高' })
  const notes = vocalNotes(data.samples)
  self.postMessage({ progress: 100, phase: '合并颤音和延音' })
  self.postMessage({ notes })
}
