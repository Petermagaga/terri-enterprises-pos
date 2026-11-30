export type NewsCategory =
  | 'Kenya'
  | 'Politics'
  | 'Counties'
  | 'Education'
  | 'Health'
  | 'Sports'
  | 'Entertainment'
  | 'Technology'
  | 'Business'
  | 'World'

export interface NewsStory {
  id: string
  title: string
  excerpt: string
  category: NewsCategory
  source: string
  publishedAt: string | null
  image: string | null
  url: string
}

const FEEDS = [
  {
    url: 'https://www.standardmedia.co.ke/rss/kenya.php',
    source: 'The Standard',
    fallback: 'Kenya' as NewsCategory,
  },
  {
    url: 'https://www.standardmedia.co.ke/rss/business.php',
    source: 'The Standard',
    fallback: 'Business' as NewsCategory,
  },
  {
    url: 'https://nation.africa/kenya/rss.xml',
    source: 'Daily Nation',
    fallback: 'Kenya' as NewsCategory,
  },
  {
    url: 'https://feeds.bbci.co.uk/news/world/africa/rss.xml',
    source: 'BBC Africa',
    fallback: 'World' as NewsCategory,
  },
]

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([a-f\d]+);/gi, (_, code: string) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
}

function cleanText(value: string, maxLength = 320): string {
  const cleaned = decodeXml(value)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return cleaned.length > maxLength
    ? `${cleaned.slice(0, maxLength - 1).trimEnd()}…`
    : cleaned
}

function extractTag(block: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = block.match(
    new RegExp(
      `<(?:[\\w-]+:)?${escaped}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${escaped}\\s*>`,
      'i',
    ),
  )
  return match?.[1]?.trim() ?? ''
}

function safeUrl(value: string): string | null {
  try {
    const url = new URL(decodeXml(value.trim()))
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.toString()
      : null
  } catch {
    return null
  }
}

function extractImage(block: string): string | null {
  const candidates = [
    block.match(/<media:content\b[^>]*\burl=["']([^"']+)["']/i)?.[1],
    block.match(/<media:thumbnail\b[^>]*\burl=["']([^"']+)["']/i)?.[1],
    block.match(/<enclosure\b[^>]*\burl=["']([^"']+)["']/i)?.[1],
    block.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1],
  ]

  for (const candidate of candidates) {
    if (candidate) {
      const image = safeUrl(candidate)
      if (image) return image
    }
  }

  return null
}

function classifyStory(
  title: string,
  excerpt: string,
  fallback: NewsCategory,
): NewsCategory {
  const text = `${title} ${excerpt}`.toLowerCase()

  const rules: [NewsCategory, RegExp][] = [
    ['Politics', /\b(election|president|parliament|senate|mp\b|governor|politic|cabinet|minister|government|iebc)\b/],
    ['Counties', /\b(county|counties|ward|devolution|county government)\b/],
    ['Education', /\b(school|university|education|student|teacher|exam|kcse|k c p e|tvet)\b/],
    ['Health', /\b(health|hospital|doctor|patient|disease|medical|medicine|clinic|sha\b)\b/],
    ['Sports', /\b(sport|football|soccer|athletics|rugby|cricket|tournament|league|afcon)\b/],
    ['Entertainment', /\b(entertainment|music|artist|celebrity|film|movie|concert|actor|actress)\b/],
    ['Technology', /\b(technology|tech|artificial intelligence|software|cyber|digital|startup|innovation|telecom)\b/],
    ['Business', /\b(business|economy|market|bank|finance|shilling|trade|company|investment|entrepreneur|tax|inflation)\b/],
  ]

  for (const [category, pattern] of rules) {
    if (pattern.test(text)) return category
  }

  if (fallback === 'World' && /\b(kenya|kenyan|nairobi|mombasa)\b/.test(text)) {
    return 'Kenya'
  }

  return fallback
}

function parseFeed(
  xml: string,
  source: string,
  fallback: NewsCategory,
): NewsStory[] {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? []

  return items.flatMap((item): NewsStory[] => {
    const rawTitle = extractTag(item, 'title')
    const rawDescription =
      extractTag(item, 'description') ||
      extractTag(item, 'encoded')

    const title = cleanText(rawTitle, 180)
    const excerpt = cleanText(rawDescription)

    const rawLink = extractTag(item, 'link')
    const url = safeUrl(rawLink)

    if (!title || !url) return []

    const rawDate = extractTag(item, 'pubDate')
    const parsedDate = rawDate ? new Date(rawDate) : null
    const publishedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : null

    return [{
      id: url,
      title,
      excerpt: excerpt || 'Open the publisher to read the original report.',
      category: classifyStory(title, excerpt, fallback),
      source,
      publishedAt,
      image: extractImage(item),
      url,
    }]
  })
}

async function fetchFeed(
  feed: (typeof FEEDS)[number],
): Promise<NewsStory[]> {
  const response = await fetch(feed.url, {
    headers: {
      Accept: 'application/rss+xml, application/xml, text/xml',
      'User-Agent': 'TerriPOS-NewsReader/1.0',
    },
    signal: AbortSignal.timeout(12000),
  })

  if (!response.ok) {
    throw new Error(`${feed.source} returned HTTP ${response.status}`)
  }

  const xml = await response.text()

  if (!xml.includes('<rss') && !xml.includes('<feed')) {
    throw new Error(`${feed.source} did not return an RSS document`)
  }

  return parseFeed(xml, feed.source, feed.fallback)
}

export async function getLatestNews(): Promise<NewsStory[]> {
  const results = await Promise.allSettled(FEEDS.map(fetchFeed))

  const stories = results.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : [],
  )

  if (stories.length === 0) {
    throw new Error('All news publishers are currently unavailable.')
  }

  const unique = new Map<string, NewsStory>()

  for (const story of stories) {
    if (!unique.has(story.url)) {
      unique.set(story.url, story)
    }
  }

  return [...unique.values()]
    .sort((a, b) => {
      if (!a.publishedAt) return 1
      if (!b.publishedAt) return -1
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
    })
    .slice(0, 30)
}
