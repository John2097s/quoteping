export type RouteMeta = {
  title: string
  description: string
  noindex?: boolean
}

const BRAND = 'QuotePing'
const TAGLINE = 'Never lose a client because you forgot to follow up.'

export const PUBLIC_META: Record<string, RouteMeta> = {
  '/': {
    title: `${BRAND} — ${TAGLINE}`,
    description:
      'QuotePing helps freelancers, agencies, consultants and small businesses manage clients, track proposals and remember every follow-up. Start free.',
  },
  '/features': {
    title: `Features — Clients, proposals and follow-ups in one place | ${BRAND}`,
    description:
      'Explore QuotePing features: client management, proposal tracking with statuses, follow-up reminders, email templates, analytics, team workspaces and CSV export.',
  },
  '/how-it-works': {
    title: `How ${BRAND} works — From proposal to accepted in four steps`,
    description:
      'See how QuotePing works: add a client, create a proposal, schedule follow-ups and get paid. A clear workflow for freelancers and small teams.',
  },
  '/pricing': {
    title: `Pricing — Free, Pro $9/month, Business $19/month | ${BRAND}`,
    description:
      'Simple QuotePing pricing in USD. Start free with 5 proposals and 10 clients. Upgrade to Pro or Business with monthly or yearly billing and cancel any time.',
  },
  '/faq': {
    title: `Frequently asked questions | ${BRAND}`,
    description:
      'Answers about QuotePing accounts, plans, payments, data privacy, follow-up reminders and email templates.',
  },
  '/contact': {
    title: `Contact and support | ${BRAND}`,
    description:
      'Send a question, billing request or product feedback to the QuotePing support inbox. We read every message.',
  },
  '/login': { title: `Log in | ${BRAND}`, description: 'Sign in to your QuotePing workspace.', noindex: true },
  '/register': {
    title: `Create your account | ${BRAND}`,
    description: 'Create your free QuotePing account and start tracking proposals and follow-ups.',
    noindex: true,
  },
  '/forgot-password': {
    title: `Account recovery | ${BRAND}`,
    description: 'How to recover access to your QuotePing account.',
    noindex: true,
  },
  '/privacy': {
    title: `Privacy Policy | ${BRAND}`,
    description:
      'How QuotePing collects, uses, stores and deletes personal data, and how to export or delete your account.',
  },
  '/terms': {
    title: `Terms of Service | ${BRAND}`,
    description: 'The terms that apply when you use QuotePing.',
  },
  '/cookie-settings': {
    title: `Cookie settings | ${BRAND}`,
    description: 'Which cookies QuotePing uses, why they are needed and how to change optional preferences.',
  },
}

export const SITEMAP_PATHS = [
  '/',
  '/features',
  '/how-it-works',
  '/pricing',
  '/faq',
  '/contact',
  '/privacy',
  '/terms',
  '/cookie-settings',
]

const FALLBACK_META: RouteMeta = {
  title: `${BRAND} — ${TAGLINE}`,
  description: PUBLIC_META['/']!.description,
  noindex: true,
}

export function metaForPath(path: string): RouteMeta {
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path
  const meta = PUBLIC_META[normalized]
  if (meta) return meta
  if (normalized.startsWith('/invite/')) {
    return {
      title: `Workspace invite | ${BRAND}`,
      description: 'Accept your invitation to a QuotePing workspace.',
      noindex: true,
    }
  }
  if (normalized.startsWith('/app') || normalized.startsWith('/admin')) {
    return {
      title: `Workspace | ${BRAND}`,
      description: 'Your QuotePing workspace.',
      noindex: true,
    }
  }
  return { ...FALLBACK_META, title: `Page not found | ${BRAND}` }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function renderHtmlHead(meta: RouteMeta, origin: string, path: string): string {
  const title = escapeHtml(meta.title)
  const description = escapeHtml(meta.description)
  const canonicalPath = path.length > 1 ? path.replace(/\/+$/, '') : '/'
  const canonical = escapeHtml(`${origin}${canonicalPath}`)
  const image = escapeHtml(`${origin}/og.jpg`)
  const robots = meta.noindex ? 'noindex, nofollow' : 'index, follow'
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<link rel="canonical" href="${canonical}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${BRAND}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1392" />`,
    `<meta property="og:image:height" content="752" />`,
    `<meta property="og:image:alt" content="QuotePing by TheAceDev — ${escapeHtml(TAGLINE)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ].join('\n    ')
}

export function robotsTxt(origin: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /app',
    'Disallow: /admin',
    'Disallow: /api/',
    'Disallow: /invite/',
    'Disallow: /auth/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n')
}

export function sitemapXml(origin: string, lastmod: string): string {
  const urls = SITEMAP_PATHS.map((path) => {
    const loc = escapeHtml(`${origin}${path === '/' ? '/' : path}`)
    const priority = path === '/' ? '1.0' : path === '/pricing' ? '0.9' : '0.7'
    return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${priority}</priority>\n  </url>`
  }).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}
