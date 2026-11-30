import type { IncomingMessage, ServerResponse } from 'node:http'
import { getLatestNews } from '../news/newsCore.js'

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  if (req.method !== 'GET') {
    res.writeHead(405, {
      'Content-Type': 'application/json',
      Allow: 'GET',
    })
    res.end(JSON.stringify({ error: 'Method not allowed' }))
    return
  }

  try {
    const stories = await getLatestNews()

    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=1800',
    })

    res.end(JSON.stringify({
      stories,
      updatedAt: new Date().toISOString(),
    }))
  } catch (error) {
    console.error('News endpoint error:', error)

    res.writeHead(503, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })

    res.end(JSON.stringify({
      error: 'News temporarily unavailable',
    }))
  }
}
