import { BasicPitch, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch'
import graph from '@spotify/basic-pitch/model/model.json?raw'
import weights from '@spotify/basic-pitch/model/group1-shard1of1.bin?url'
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm'
import wasm from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url'
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url'
import threaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url'
import { io, loadGraphModel, setBackend, engine, getBackend, tensor3d, type Tensor3D } from '@tensorflow/tfjs'
import type { RecognitionMessage } from './recognize'

function send(message: RecognitionMessage) {
  self.postMessage(message)
}

setWasmPaths({
  'tfjs-backend-wasm.wasm': wasm,
  'tfjs-backend-wasm-simd.wasm': simd,
  'tfjs-backend-wasm-threaded-simd.wasm': threaded,
})

// Basic Pitch 1.0 uses tf.signal.frame with implicit padding. TFJS 3.21's
// WASM fill kernel requires an explicit dtype. Frame the same 2 s windows
// directly in float32, including the model's 15-frame leading context.
class ClipPredictor extends BasicPitch {
  async prepareData(samples: Float32Array): Promise<[Tensor3D, number]> {
    const windowSize = 2 * 22050 - 256
    const context = 15 * 256
    const stride = windowSize - 2 * context
    const count = Math.ceil((samples.length + context) / stride)
    const data = new Float32Array(count * windowSize)
    for (let i = 0; i < count; i++) {
      const start = i * stride - context
      data.set(samples.subarray(Math.max(start, 0), start + windowSize), i * windowSize + Math.max(-start, 0))
    }
    return [tensor3d(data, [count, windowSize, 1]), samples.length]
  }
}

async function prepare() {
  const [weightData, accelerated] = await Promise.all([
    fetch(weights).then((response) => {
      if (!response.ok) throw new Error('Missing model')
      return response.arrayBuffer()
    }),
    setBackend('wasm').catch(() => false),
  ])
  if (!accelerated) await setBackend('cpu')
  const { modelTopology, weightsManifest } = JSON.parse(graph)
  const model = await loadGraphModel(
    io.fromMemory({
      modelTopology,
      weightSpecs: weightsManifest[0].weights,
      weightData,
    })
  )
  return new ClipPredictor(Promise.resolve(model))
}

// One worker per selected clip. Reuse the graph while comparing stems.
const loading = prepare().catch(() => null)
const pad = 4410

async function infer(predictor: BasicPitch, samples: Float32Array) {
  const frames: number[][] = []
  const onsets: number[][] = []
  // Basic Pitch allocates intermediate tensors across awaits. No other
  // inference runs on this worker, so each job can own a single TF scope.
  engine().startScope()
  try {
    await predictor.evaluateModel(
      samples,
      (f, o) => {
        frames.push(...f)
        onsets.push(...o)
      },
      (fraction) =>
        send({
          progress: Math.round(fraction * 100),
          phase: fraction === 1 ? '正在合并音符' : getBackend() === 'wasm' ? '本机加速识别' : '本机兼容识别',
        })
    )
    return { frames, onsets }
  } finally {
    engine().endScope()
  }
}

self.onmessage = async ({
  data: { samples: data, bass },
}: MessageEvent<{ samples: Float32Array; bass: boolean }>) => {
  try {
    send({ progress: 0, phase: '准备识别模型' })
    const predictor = await loading
    if (!predictor) {
      send({ error: '识别模型未加载成功。请检查网络后重试，仍可手动记谱。' })
      return
    }
    const samples = new Float32Array(data.length + pad * 2)
    samples.set(data, pad)
    const { frames, onsets } = await infer(predictor, samples).catch(async (error) => {
      if (getBackend() !== 'wasm') throw error
      await setBackend('cpu')
      return infer(predictor, samples)
    })
    const notes = noteFramesToTime(outputToNotesPoly(frames, onsets, 0.42, 0.32, 6))
      .filter(
        (n) =>
          n.startTimeSeconds - pad / 22050 < data.length / 22050 &&
          n.pitchMidi >= (bass ? 28 : 40) &&
          n.pitchMidi <= 88
      )
      .map(({ pitchMidi, amplitude, startTimeSeconds, durationSeconds }) => ({
        pitchMidi: pitchMidi < 40 ? pitchMidi + 12 : pitchMidi,
        amplitude,
        startTimeSeconds: Math.max(0, startTimeSeconds - pad / 22050),
        durationSeconds: Math.min(durationSeconds, (data.length + pad) / 22050 - startTimeSeconds),
      }))
    // A weak octave arriving with the fundamental often comes from the
    // same plucked string. Keep equally strong octave pairs intact.
    send({
      notes: notes.filter(
        (n) =>
          !notes.some(
            (low) =>
              low.pitchMidi === n.pitchMidi - 12 &&
              Math.abs(low.startTimeSeconds - n.startTimeSeconds) < 0.055 &&
              n.amplitude < low.amplitude * 0.55
          )
      ),
    })
  } catch {
    send({ error: '本机识别未能完成。检查模型是否已加载，或缩短选段后重试。' })
  }
}
