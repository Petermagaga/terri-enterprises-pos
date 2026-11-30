import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  RefreshCw,
} from 'lucide-react'
import { businessTips, dailyQuote } from './loginContent'

type NewsCategory =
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

type FilterCategory = 'All' | NewsCategory

interface NewsStory {
  id: string
  title: string
  excerpt: string
  category: NewsCategory
  source: string
  publishedAt: string | null
  image: string | null
  url: string
}

interface NewsResponse {
  stories: NewsStory[]
  updatedAt: string
}

const categories: FilterCategory[] = [
  'All',
  'Kenya',
  'Politics',
  'Counties',
  'Education',
  'Health',
  'Sports',
  'Entertainment',
  'Technology',
  'Business',
  'World',
]

function formatPublishedDate(value: string | null): string {
  if (!value) return 'Latest coverage'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Latest coverage'

  return new Intl.DateTimeFormat('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function formatUpdatedTime(value: string | null): string {
  if (!value) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat('en-KE', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export default function DiscoverPanel() {
  const [activeCategory, setActiveCategory] =
    useState<FilterCategory>('All')
  const [stories, setStories] = useState<NewsStory[]>([])
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const loadNews = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setRefreshing(true)

    try {
      const response = await fetch('/api/news', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })

      if (!response.ok) {
        throw new Error(`News request failed (${response.status})`)
      }

      const payload = (await response.json()) as NewsResponse

      if (!Array.isArray(payload.stories)) {
        throw new Error('The news response was not in the expected format')
      }

      setStories(payload.stories)
      setUpdatedAt(payload.updatedAt ?? new Date().toISOString())
      setError('')
      setActiveIndex(0)
    } catch {
      setError('Live news is temporarily unavailable. Please try again shortly.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    const initialRequest = window.setTimeout(() => {
      void loadNews(true)
    }, 0)

    const interval = window.setInterval(() => {
      void loadNews()
    }, 20 * 60 * 1000)

    return () => {
      window.clearTimeout(initialRequest)
      window.clearInterval(interval)
    }
  }, [loadNews])

  const visibleStories = useMemo(
    () =>
      activeCategory === 'All'
        ? stories
        : stories.filter((story) => story.category === activeCategory),
    [activeCategory, stories],
  )

  const safeActiveIndex = Math.min(
    activeIndex,
    Math.max(0, visibleStories.length - 1),
  )

  const activeStory = visibleStories[safeActiveIndex]

  const showPrevious = () => {
    setActiveIndex((current) =>
      current === 0 ? visibleStories.length - 1 : current - 1,
    )
  }

  const showNext = () => {
    setActiveIndex((current) =>
      current >= visibleStories.length - 1 ? 0 : current + 1,
    )
  }

  return (
    <section className="login-discovery" aria-label="Kenyan news and discovery">
      <div className="login-discovery-header">
        <div>
          <span className="login-eyebrow">THE DAILY EDIT</span>
          <h1>Ideas and updates for a changing world.</h1>
          <p>
            A little perspective while your workspace gets ready. Explore
            stories from Kenya, Africa and beyond.
          </p>
        </div>

        <div className="login-edition">
          <span>TERRI</span>
          <span>BUSINESS EDITION</span>
        </div>
      </div>

      <div className="login-discovery-toolbar">
        <div className="login-section-label">
          <BookOpen size={17} />
          <span>Explore the headlines</span>
        </div>

        <div className="login-category-list" aria-label="Filter news by category">
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className={`login-category ${activeCategory === category ? 'is-active' : ''}`}
              aria-pressed={activeCategory === category}
              onClick={() => setActiveCategory(category)}
            >
              {category}
            </button>
          ))}
        </div>
      </div>

      <div className="login-live-news">
        <div className="login-live-news-heading">
          <div className="login-live-indicator">
            <span />
            <strong>LIVE NEWS</strong>
            <small>
              {updatedAt
                ? `Updated ${formatUpdatedTime(updatedAt)}`
                : 'Latest headlines'}
            </small>
          </div>

          <button
            type="button"
            className="login-news-refresh"
            onClick={() => void loadNews()}
            disabled={refreshing}
            aria-label="Refresh news"
            title="Refresh news"
          >
            <RefreshCw size={15} className={refreshing ? 'is-spinning' : ''} />
            <span>Refresh</span>
          </button>
        </div>

        {loading && stories.length === 0 ? (
          <div className="login-news-state" role="status">
            <RefreshCw size={20} className="is-spinning" />
            <span>Gathering the latest headlines?</span>
          </div>
        ) : activeStory ? (
          <article className="login-featured-story">
            {activeStory.image ? (
              <div className="login-featured-image-wrap">
                <img
                  className="login-featured-image"
                  src={activeStory.image}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none'
                  }}
                />
              </div>
            ) : null}

            <div className="login-featured-copy">
              <div className="login-story-meta">
                <span>{activeStory.category}</span>
                <span>{activeStory.source}</span>
                <span>{formatPublishedDate(activeStory.publishedAt)}</span>
              </div>

              <h2>{activeStory.title}</h2>
              <p>{activeStory.excerpt || 'Read the latest report from the publisher.'}</p>

              <div className="login-featured-actions">
                <a
                  href={activeStory.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Read full story
                  <ArrowUpRight size={15} />
                </a>

                <div className="login-news-navigation">
                  <span>
                    {safeActiveIndex + 1} / {visibleStories.length}
                  </span>
                  <button
                    type="button"
                    onClick={showPrevious}
                    aria-label="Previous story"
                    title="Previous story"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={showNext}
                    aria-label="Next story"
                    title="Next story"
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>
            </div>
          </article>
        ) : (
          <div className="login-news-state">
            <BookOpen size={20} />
            <span>
              {error || 'No stories are available in this category right now.'}
            </span>
          </div>
        )}

        {error && stories.length > 0 ? (
          <p className="login-news-warning" role="status">
            News refresh failed. Showing the stories already loaded.
          </p>
        ) : null}
      </div>

      <div className="login-insight-grid">
        <article className="login-tip-card">
          <div className="login-card-heading">
            <Lightbulb size={18} />
            <span>Small business, smarter decisions</span>
          </div>
          <p>{businessTips[0]}</p>
        </article>

        <article className="login-quote-card">
          <span className="login-card-footnote">A THOUGHT TO TAKE WITH YOU</span>
          <blockquote>?{dailyQuote.text}?</blockquote>
          <span className="login-quote-attribution">
            {dailyQuote.attribution}
          </span>
        </article>
      </div>

      <div className="login-discovery-footer">
        <span>Headlines and excerpts provided by their original publishers</span>
        <span>Wholesale ? Retail ? More for You</span>
      </div>
    </section>
  )
}
