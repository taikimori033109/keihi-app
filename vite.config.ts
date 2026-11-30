/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// 開発サーバーのポートと待ち受け先は、環境変数 PORT・HOST があれば従う(DevStation は PORT=3000・HOST=127.0.0.1 で起動し、そこへ転送する)
// 無ければ http://localhost:5173
const port = Number(process.env.PORT) || 5173
const host = process.env.HOST || 'localhost'

// GitHub Pages(https://<ユーザー>.github.io/<リポジトリ>/)に置くので、パスは相対にする
export default defineConfig({
  base: './',
  server: { port, host, strictPort: !!process.env.PORT },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
  },
})
