import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

// رقم الإصدار بيتقرأ من package.json ويظهر في التطبيق (مثال: v11)
const vp = String(pkg.version).split('.')
const major = vp[0] === '0' ? String(pkg.version) : vp[0]

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify('v' + major),
    __APP_BUILD__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
})
