import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'

// BASE_PATH is set by the GitHub Actions workflow to "/<repo-name>/".
// Locally it defaults to "/".
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [
    react(),
    // Makes the app installable on phones and computers ("Add to Home Screen").
    // Only the app's own files are cached for offline start; financial data is
    // always loaded live from Supabase and never stored by the service worker.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'push-sw.js'],
      manifest: {
        name: 'MyFinance – Personal Finance',
        short_name: 'MyFinance',
        description: 'Track income, expenses, savings and budgets in USD.',
        theme_color: '#15803d',
        background_color: '#f8faf9',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        // Reminder notifications (push) are handled here.
        importScripts: ['push-sw.js'],
        navigateFallback: 'index.html',
        // No runtime caching is configured, so Supabase (login and data) responses are never cached.
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'supabase/**/*.test.ts'],
    // The Edge Function imports packages the Deno way ("npm:…"); map them for Node tests.
    alias: {
      'npm:web-push@3.6.7': 'web-push',
      'npm:@supabase/supabase-js@2.49.1': '@supabase/supabase-js',
    },
  },
})
