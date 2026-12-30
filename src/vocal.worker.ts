import { vocalNotes } from './vocal'

self.onmessage = ({ data }: MessageEvent<{ samples: Float32Array }>) => {
  self.postMessage({ progress: 0, phase: 'vocalPitch' })
  const notes = vocalNotes(data.samples)
  self.postMessage({ progress: 100, phase: 'vibrato' })
  self.postMessage({ notes })
}
