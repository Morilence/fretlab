import FFT from 'fft.js'

const fft = new FFT(4096)
const samples = 343980
const frames = 336
const plane = 2048 * frames
// Demucs uses a unitary FFT and periodic Hann with a quarter-window hop.
// Sum of squared overlapping Hann windows is 3/2 throughout the cropped output.
const synthesis = Float32Array.from(
  { length: 4096 },
  (_, i) => (64 * Math.sin((Math.PI * i) / 4096) ** 2) / 1.5
)

export function restoreStems(spectrogram: Float32Array, waveform: Float32Array): Float32Array[] {
  const spectrum = new Float32Array(8192)
  const signal = new Float32Array(8192)
  return Array.from({ length: 6 }, (_, stem) => {
    const mono = new Float32Array(samples)
    const left = 2 * stem * samples
    for (let i = 0; i < samples; i++) {
      mono[i] = 0.5 * (waveform[left + i] + waveform[left + samples + i])
    }
    // Mix channels before iSTFT. The Nyquist bin and two outer frames on each side are zero.
    for (let t = 0; t < frames; t++) {
      let k = 4 * stem * plane + t
      for (let b = 0; b < 4096; b += 2, k += frames) {
        spectrum[b] = 0.5 * (spectrogram[k] + spectrogram[k + 2 * plane])
        spectrum[b + 1] = 0.5 * (spectrogram[k + plane] + spectrogram[k + 3 * plane])
      }
      fft.completeSpectrum(spectrum)
      fft.inverseTransform(signal, spectrum)
      // Centered iSTFT drops 2048 samples, which cancels the two omitted frames.
      const start = t * 1024 - 1536
      const end = Math.min(4096, samples - start)
      for (let i = Math.max(0, -start); i < end; i++) {
        mono[start + i] += signal[i * 2] * synthesis[i]
      }
    }
    return mono
  })
}
