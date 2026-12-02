import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // На GitHub Pages сайт лежит в подпапке репозитория: BASE_PATH задаёт workflow публикации.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  test: { include: ['src/**/*.test.ts'] },
})
