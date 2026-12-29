import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Keep Host intact so the API can reject requests from other origins.
const proxy = { '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false } }

export default defineConfig({
  // Only imported assets belong in the anonymous application shell.
  publicDir: false,
  plugins: [react(), tailwindcss()],
  server: { proxy },
  preview: { proxy },
  build: { sourcemap: false }
})
