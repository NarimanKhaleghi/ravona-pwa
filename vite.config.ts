import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: process.env.BASE_PATH || '/ravona-pwa/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['assets/logo.png', 'assets/icons/*.png'],
      manifest: {
        name: 'راونا | Ravona',
        short_name: 'Ravona',
        description: 'یادداشت صوتی آفلاین با تبدیل گفتار به متن — Ravona offline voice notes',
        theme_color: '#1F5C55',
        background_color: '#F7F2E8',
        display: 'standalone',
        scope: './',
        start_url: './',
        dir: 'rtl',
        lang: 'fa',
        icons: [
          { src: 'assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'assets/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
      }
    })
  ],
})
