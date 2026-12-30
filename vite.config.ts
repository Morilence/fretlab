import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const manifest = 'public/models/htdemucs-6s-v1/manifest.json'

export default defineConfig({
  base: './',
  // Ship the 2 KB file list with the worker, so a cache hit needs no manifest request.
  define: { __STEM_FILES__: existsSync(manifest) ? readFileSync(manifest, 'utf8') : 'null' },
  optimizeDeps: {
    // Discover pitch worker dependencies up front so Vite won't reload mid-transcription.
    include: ['@spotify/basic-pitch', '@tensorflow/tfjs-backend-wasm', '@tensorflow/tfjs'],
    exclude: ['onnxruntime-web'],
  },
  build: {
    license: { fileName: 'licenses.md' },
    cssCodeSplit: false,
    assetsInlineLimit: (path) => /\/(rosewood|maple)\.webp$/.test(path) ? true : undefined,
  },
  plugins: [
    react(),
    {
      // Fetch the instrument alongside the app. Keep engraving and analysis on demand.
      name: 'preload-studio',
      apply: 'build',
      transformIndexHtml(_, { chunk }) {
        return chunk?.dynamicImports
          .filter((file) => /\/(Guitar3D|Transcribe)-/.test(file))
          .map((file) => ({
            tag: 'link',
            attrs: {
              rel: 'modulepreload',
              href: './' + file,
              crossorigin: '',
              fetchpriority: file.includes('Guitar3D') ? 'high' : 'low',
            },
          }))
      },
    },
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
