// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  // The module list lives in localStorage only. With SSR, the server rendered the default
  // list and hydration glued links onto the wrong <a> (e.g. Jellystat kept Seerr's href
  // and target=_blank), so render on the client only.
  ssr: false,

  app: {
    head: {
      title: 'Synarr',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'Unified dashboard and hub for your Servarr and streaming stack' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' }
      ]
    }
  },

  modules: [
    '@vite-pwa/nuxt',
    '@vueuse/nuxt'
  ],

  pwa: {
    registerType: 'autoUpdate',
    manifest: {
      name: 'Synarr',
      short_name: 'Synarr',
      theme_color: '#0f172a',
      background_color: '#0f172a',
      display: 'standalone',
      orientation: 'portrait',
      scope: '/',
      start_url: '/',
      icons: [
        {
          src: 'icon-192x192.png',
          sizes: '192x192',
          type: 'image/png'
        },
        {
          src: 'icon-512x512.png',
          sizes: '512x512',
          type: 'image/png'
        }
      ]
    },
    workbox: {
      navigateFallback: '/',
      globPatterns: ['**/*.{js,css,html,png,svg,ico}']
    },
    client: {
      installPrompt: true
    },
    devOptions: {
      enabled: true,
      type: 'module'
    }
  },

  css: [
    '~/assets/css/main.css'
  ],

  devtools: { enabled: false }
})
