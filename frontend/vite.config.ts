import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
const proxy = {
  '^/(api|docs|openapi.json|redoc)': {
    target: process.env.API_PROXY || 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
}
export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: { entries: ['index.html', 'src/**/*.tsx'] },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
})
