import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const target = 'http://127.0.0.1:8095'
export default defineConfig({
  plugins: [vue()],
  build: { rollupOptions: { input: ['index.html', 'admin.html'] }, assetsInlineLimit: 0 },
  // Für die Entwicklung: DEV_ORIGIN=http://localhost:5173 npm run dev im Wurzelverzeichnis.
  server: { proxy: { '/api': target, '/tiles': target } },
})
