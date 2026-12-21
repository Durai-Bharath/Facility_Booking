import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      hmr: { protocol: 'ws', host: 'localhost', port: 5173 },
      // Used when VITE_BACKEND_URL is not set: the app then calls /api on the dev server,
      // which forwards to the local backend.
      proxy: {
        '/api': env.VITE_DEV_PROXY_TARGET || 'http://localhost:8080',
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
      include: ['src/**/*.test.{js,jsx}'],
      restoreMocks: true,
    },
  }
})
