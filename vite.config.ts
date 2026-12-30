import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  build: { license: { fileName: 'licenses.md' } },
  plugins: [
    react(),
    {
      // The main bundle's license report excludes dependencies imported only by workers.
      name: 'audio-worker-notices',
      apply: 'build',
      generateBundle() {
        const fft = readFileSync('node_modules/fft.js/README.md', 'utf8').split('#### LICENSE').at(-1)
        const apache = readFileSync('node_modules/@spotify/basic-pitch/LICENSE', 'utf8')
        this.emitFile({
          type: 'asset',
          fileName: 'audio-licenses.txt',
          source: [
            'fft.js',
            fft,
            'Basic Pitch - Copyright 2022 Spotify AB',
            'TensorFlow.js - Copyright Google LLC',
            apache,
          ].join('\n'),
        })
      },
    },
  ],
  worker: { format: 'es' },
})
