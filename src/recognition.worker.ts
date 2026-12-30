import { BasicPitch, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch'
import graph from '@spotify/basic-pitch/model/model.json?raw'
import weights from '@spotify/basic-pitch/model/group1-shard1of1.bin?url'
import { io, loadGraphModel, setBackend } from '@tensorflow/tfjs'
import type { RecognitionMessage } from './recognize'

function send(message: RecognitionMessage) {
  self.postMessage(message)
}

self.onmessage = async ({
  data: { samples: data, bass },
}: MessageEvent<{ samples: Float32Array; bass: boolean }>) => {
  try {
    // Vite fingerprints the .bin. Bind it to the graph here instead of
    // fetching the unversioned relative path in the upstream manifest.
    await setBackend('cpu')
    const response = await fetch(weights)
    if (!response.ok) throw new Error('Missing model')
    const { modelTopology, weightsManifest } = JSON.parse(graph)
    const model = loadGraphModel(
      io.fromMemory({
        modelTopology,
        weightSpecs: weightsManifest[0].weights,
        weightData: await response.arrayBuffer(),
      })
    )
    const predictor = new BasicPitch(model)
    const frames: number[][] = []
    const onsets: number[][] = []
    // Surround a physical cut with silence so that its first and last
    // notes have context, then translate times back to the original clip.
    const pad = 4410
    const samples = new Float32Array(data.length + pad * 2)
    samples.set(data, pad)
    await predictor.evaluateModel(
      samples,
      (f, o) => {
        frames.push(...f)
        onsets.push(...o)
      },
      (fraction) => send({ progress: Math.round(5 + fraction * 90) })
    )
    const notes = noteFramesToTime(outputToNotesPoly(frames, onsets, 0.42, 0.32, 6))
      .filter(
        (n) =>
          n.startTimeSeconds - pad / 22050 < data.length / 22050 &&
          n.pitchMidi >= (bass ? 28 : 40) &&
          n.pitchMidi <= 88
      )
      .map(({ pitchMidi, amplitude, startTimeSeconds }) => ({
        pitchMidi: pitchMidi < 40 ? pitchMidi + 12 : pitchMidi,
        amplitude,
        startTimeSeconds: Math.max(0, startTimeSeconds - pad / 22050),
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
