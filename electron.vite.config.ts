import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    build: {
      outDir: 'out/backend',
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/backend/index.ts'),
          // The command-line client, which runs without Electron.
          cli: resolve(__dirname, 'src/cli/index.ts')
        }
      }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') }
      }
    }
  },
  renderer: {
    root: 'src/frontend',
    build: {
      outDir: resolve(__dirname, 'out/frontend'),
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/frontend/index.html') }
      }
    },
    plugins: [react()]
  }
})
