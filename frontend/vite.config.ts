import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { getLatestNews } from './news/newsCore.js'

const newsApiPlugin = {
  name: 'terri-local-news-api',

  configureServer(server: import('vite').ViteDevServer) {
    server.middlewares.use('/api/news', async (req, res) => {
      if (req.method !== 'GET') {
        res.statusCode = 405
        res.setHeader('Allow', 'GET')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Method not allowed' }))
        return
      }

      try {
        const stories = await getLatestNews()
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(JSON.stringify({
          stories,
          updatedAt: new Date().toISOString(),
        }))
      } catch (error) {
        console.error('Local news API error:', error)
        res.statusCode = 503
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'News temporarily unavailable' }))
      }
    })
  },
}

export default defineConfig({
  plugins: [react(), newsApiPlugin],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
