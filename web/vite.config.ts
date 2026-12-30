import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The build goes into Laravel's public folder, so one server serves both.
export default defineConfig({
  base: '/app/',
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  build: { outDir: '../api/public/app', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { port: 5183, proxy: { '/api': 'http://127.0.0.1:8010' } },
})
