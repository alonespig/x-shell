import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: { index: resolve('src/main/index.ts'), session: resolve('src/main/session.ts') },
        external: ['ssh2'],
      },
    },
  },
  preload: {},
  renderer: {
    plugins: [react()],
    build: { license: { fileName: 'THIRD-PARTY.txt' }, chunkSizeWarningLimit: 8500 },
  },
})
