export type DiscoverCategory = 'All' | 'Kenya' | 'Business' | 'Technology' | 'Insights'

export interface DiscoverItem {
  category: Exclude<DiscoverCategory, 'All'>
  title: string
  description: string
  source: string
  url: string
  readTime: string
}

export const discoverItems: DiscoverItem[] = [
  {
    category: 'Kenya',
    title: 'Stay informed about what is happening in Kenya',
    description: 'Follow national developments, public affairs and stories shaping everyday life.',
    source: 'Citizen Digital',
    url: 'https://www.citizen.digital/',
    readTime: 'Latest coverage',
  },
  {
    category: 'Business',
    title: 'Understand the forces shaping Kenyan business',
    description: 'Explore markets, enterprise, the economy and opportunities for local businesses.',
    source: 'Business Daily Africa',
    url: 'https://www.businessdailyafrica.com/',
    readTime: 'Business coverage',
  },
  {
    category: 'Technology',
    title: 'Keep up with technology in Africa',
    description: 'Discover digital products, innovation, mobile technology and the startup ecosystem.',
    source: 'Techweez',
    url: 'https://techweez.com/',
    readTime: 'Technology coverage',
  },
  {
    category: 'Insights',
    title: 'Think about the future of digital business',
    description: 'Explore practical ideas around digital payments, connectivity and financial services.',
    source: 'Safaricom',
    url: 'https://www.safaricom.co.ke/',
    readTime: 'Industry resource',
  },
]

export const businessTips = [
  'Record every expense, however small. Small costs can quietly reduce your margins.',
  'Review fast-moving products regularly to avoid unnecessary stock-outs.',
  'Separate business cash from personal spending to make financial reporting clearer.',
  'Use actual purchase costs when evaluating product profitability.',
]

export const dailyQuote = {
  text: 'Great businesses are built through consistent decisions, not occasional big moves.',
  attribution: 'Business principle',
}
