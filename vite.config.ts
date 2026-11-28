import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => mode === 'engine' ? {
  publicDir: false,
  build: {
    outDir: 'dist/engine',
    lib: { entry: 'src/engine/index.ts', formats: ['es'], fileName: () => 'drum-machine.js' },
  },
} : {
  base: './',
  publicDir: false,
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      input: { app: 'index.html', legacyHost: 'host.html' },
    },
  },
})
