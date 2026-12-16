import assert from 'node:assert/strict'
import { test } from 'node:test'
import { source } from './velocity/test-source-loader.mjs'
import fs from 'node:fs'
import matter from 'gray-matter'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import 'next/dist/server/node-environment.js'
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server.js'

// Match next.config.ts; Next normally injects this into the client bundle.
process.env.__NEXT_MANUAL_TRAILING_SLASH = 'true'

const { default: HomePage } = source('app/page.tsx')
const { default: InsightCarousel } = source('components/InsightCarousel.tsx')
const { default: RDPipeline } = source('components/RDPipeline.tsx')
const { listedBlogPosts, talks } = source('lib/content.ts')
const { default: InsightsPage } = source('app/insights/page.tsx')
const { default: InsightsExplorer } = source('components/InsightsExplorer.tsx')
const { default: TalksPage } = source('app/talks/page.tsx')
const { default: AreaFilteredListing } = source('components/AreaFilteredListing.tsx')

test('homepage carousel links the published Introducing Neuro Atlas Blog item directly to PL Neuro', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    data: { orgPlresearchPage: { edges: [] } },
  }))
  const slug = 'introducing-neuro-atlas'
  const url = 'https://www.plneuro.xyz/insights/introducing-neuro-atlas/'
  const hero = 'https://www.plneuro.xyz/images/insights/introducing-neuro-atlas.png'
  const post = listedBlogPosts.find((post) => post.slug === slug)
  assert.ok(post, 'the published article needs a listed native Blog record')
  assert.equal(post.title, 'Introducing Neuro Atlas')
  assert.equal(new Date(post.date).toISOString().slice(0, 10), '2026-11-19')
  assert.equal(post.summary, 'An interactive resource from PL Neuro to follow technical progress, company milestones, and funding across neurotechnology.')
  assert.equal(post.external_url, url)
  assert.equal(post.coverImage, hero)
  assert.deepEqual(post.areas, ['neurotech'])
  assert.deepEqual(post.authors, [], 'do not invent a byline absent from the published article')
  assert.equal(post.html, '', 'use an external Blog stub, not a duplicate article')
  const record = matter(fs.readFileSync(`content/blog/${slug}/index.md`, 'utf8'))
  assert.equal(record.data.external_url, url)
  assert.equal(record.data.cover_image, hero)
  assert.equal(record.content.trim(), '')

  const carousel = elements(await HomePage()).find((node) => node.type === InsightCarousel)
  assert.ok(carousel)
  assert.equal(carousel.props.items.length, 8, 'retain the existing latest-eight carousel')
  assert.equal(carousel.props.items.filter((item) => item.slug === slug).length, 1)
  assert.deepEqual(carousel.props.items.find((item) => item.slug === slug), {
    title: post.title, date: post.date, type: 'Blog', permalink: url,
    slug, areas: [], coverImage: hero,
  })
  const { document } = new JSDOM(renderToStaticMarkup(createElement(InsightCarousel, carousel.props))).window
  const card = document.querySelector(`a[href="${url}"]`)
  assert.ok(card, 'the rendered card goes to the canonical public article, not a local duplicate')
  assert.equal(card.querySelector('h4').textContent, post.title)
  assert.match(card.textContent, /Blog/)
  assert.match(card.textContent, /Nov 19, 2026/)
  assert.ok([...card.querySelectorAll('[style]')].some((node) => node.style.backgroundImage.includes(hero)), 'render the exact published hero')
})

test('the Martin Borch Jensen episode reaches the homepage carousel and native Talks & Podcasts Insights', async () => {
  const slug = 'jbp-martin-borch-jensen'
  const talk = talks.find((talk) => talk.slug === slug)
  assert.ok(talk)
  const href = `/talks/${slug}/`
  const image = '/images/talks/jbp-martin-borch-jensen.jpg'
  const carousel = elements(await HomePage()).find((node) => node.type === InsightCarousel)
  assert.equal(carousel.props.items.length, 8, 'keep the latest-eight carousel')
  assert.equal(carousel.props.items.filter((item) => item.slug === slug).length, 1)
  const carouselItem = carousel.props.items.find((item) => item.slug === slug)
  assert.equal(carouselItem.coverImage, image)
  assert.equal(carouselItem.permalink, href, 'native links need their trailing slash')
  assert.equal(carouselItem.type, 'Talks & Podcasts')
  const { document } = new JSDOM(renderToStaticMarkup(createElement(InsightCarousel, carousel.props))).window
  const card = document.querySelector(`a[href="${href}"]`)
  assert.ok(card)
  assert.equal(card.querySelector('h4').textContent, talk.title)
  assert.match(card.textContent, /Nov 30, 2026/)
  assert.ok([...card.querySelectorAll('[style]')].some((node) => node.style.backgroundImage.includes(image)))

  const explorer = elements(await InsightsPage({ searchParams: Promise.resolve({ area: 'neurotech' }) })).find((node) => node.type === InsightsExplorer)
  assert.equal(explorer.props.initialArea, 'neurotech')
  const section = explorer.props.sections.find((section) => section.key === 'talks')
  assert.equal(section.label, 'Talks & Podcasts')
  assert.equal(section.items.filter((item) => item.key === slug).length, 1)
  assert.deepEqual(section.items.find((item) => item.key === slug), {
    key: slug, href, eyebrow: 'Juan Benet Podcast · Podcast · Nov 30, 2026',
    title: talk.title, description: talk.abstract, areas: ['neurotech'], image, date: talk.date,
  })
  const renderedInsights = new JSDOM(renderToStaticMarkup(createElement(InsightsExplorer, explorer.props))).window.document
  assert.ok(renderedInsights.querySelector(`a[href="${href}"]`), 'the actual Neurotech-filtered Insights feed renders the episode')
  const listing = elements(await TalksPage()).find((node) => node.type === AreaFilteredListing)
  assert.equal(listing.props.tiles.find((item) => item.key === slug)?.image, image)
})

test('the Neuro Atlas search destination redirects to the public article without changing other Blog routes', async () => {
  const { default: nextConfig } = source('../next.config.ts')
  const publicArticle = 'https://www.plneuro.xyz/insights/introducing-neuro-atlas/'
  for (const path of ['/blog/introducing-neuro-atlas', '/blog/introducing-neuro-atlas/']) {
    const response = await unstable_getResponseFromNextConfig({ url: `https://www.plrd.org${path}?ref=search`, nextConfig })
    assert.equal(response.status, 308, path)
    assert.equal(response.headers.get('location'), `${publicArticle}?ref=search`, path)
  }
  for (const path of ['/blog/introducing-neuro-atlas-other/', '/blog/introducing-neuro-atlas/deep/', '/blog/neurotech-frontier-human-flourishing/', '/blog/transformative-power-neurotech/']) {
    const response = await unstable_getResponseFromNextConfig({ url: `https://www.plrd.org${path}`, nextConfig })
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('location'), null, path)
  }
})

function elements(node) {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!node || typeof node !== 'object') return []
  return [node, ...elements(node.props?.children)]
}

function text(node) {
  if (Array.isArray(node)) return node.map(text).join('')
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  return node && typeof node === 'object' ? text(node.props?.children) : ''
}

test('homepage places the existing latest carousel between focus areas and the innovation-chasm graphic', async (t) => {
  // Only the remote editable-copy boundary is mocked; render the real homepage.
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    data: { orgPlresearchPage: { edges: [] } },
  }))
  const nodes = elements(await HomePage())
  const carousel = nodes.filter((node) => node.type === InsightCarousel)
  const pipeline = nodes.filter((node) => node.type === RDPipeline)
  assert.equal(carousel.length, 1, 'keep exactly one carousel')
  const insightSection = nodes.find((node) => node.props?.id === 'latest-insights')
  assert.ok(insightSection, 'provide a stable deep-link to the existing carousel section')
  assert.ok(elements(insightSection).includes(carousel[0]), 'the anchor owns the actual carousel')
  assert.match(insightSection.props.className, /(?:^|\s)scroll-mt-24(?:\s|$)/, 'clear the sticky site header when following the deep-link')
  assert.equal(pipeline.length, 1, 'keep exactly one pipeline graphic')
  assert.equal(carousel[0].props.items.length, 8, 'preserve the latest-eight feed')
  const focusIndex = nodes.findIndex((node) => node.props?.id === 'focus-areas')
  const latestIndex = nodes.findIndex((node) => node.type === 'h2' && text(node) === 'Latest from PL R&D')
  const chasmIndex = nodes.findIndex((node) => node.type === 'h2' && text(node) === 'PL R&D helps promising research cross the innovation chasm')
  const teamIndex = nodes.findIndex((node) => node.type === 'h2' && text(node) === 'Team')
  assert.ok(focusIndex >= 0 && latestIndex > focusIndex, 'latest stays below focus areas')
  assert.ok(nodes.indexOf(carousel[0]) > latestIndex, 'carousel follows its heading')
  assert.ok(chasmIndex > nodes.indexOf(carousel[0]), 'latest carousel must precede the innovation-chasm heading')
  assert.ok(nodes.indexOf(pipeline[0]) > chasmIndex, 'graphic stays with its heading')
  assert.ok(teamIndex > nodes.indexOf(pipeline[0]), 'team remains below both sections')
})

test('homepage previews the three field-building steps under the four focus areas', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    data: { orgPlresearchPage: { edges: [] } },
  }))
  const nodes = elements(await HomePage())
  const isLink = (node) => node.type === 'a' || node.type?.render?.name === 'LinkComponent'
  const invitations = nodes.filter((node) => isLink(node) && text(node).includes('How we build fields'))
  assert.equal(invitations.length, 1, 'one methodology invitation, not a second hero tease')
  const invitation = invitations[0]
  assert.equal(invitation.props.href, '/methodology/')
  const copy = text(invitation)
  assert.equal(copy.includes('Explore how we build fields'), false, 'the serif headline is gone; the steps carry the content')
  assert.equal(copy.includes('Read the methodology'), false)
  const ordered = ['How we build fields', '01Diagnose', '02Intervene', '03Learn', 'Learn about our methodology →']
  let at = -1
  for (const part of ordered) {
    const next = copy.indexOf(part, at + 1)
    assert.ok(next > at, `${part} follows the previous layer`)
    at = next
  }
  assert.ok(copy.includes('Name the binding constraint.'))
  const label = elements(invitation).find((node) => node.type === 'p' && text(node) === 'How we build fields')
  assert.equal(label.props.className.includes('text-[12px]'), true)
  assert.equal(label.props.className.includes('text-dark-blue'), true, '12px label uses the contrast-safe token')
  const link = elements(invitation).find((node) => node.type === 'span' && text(node) === 'Learn about our methodology →')
  const steps = elements(invitation).find((node) => node.type === 'ol')
  assert.ok(elements(invitation).indexOf(link) > elements(invitation).indexOf(steps), 'the link sits under the steps')
  const focusIndex = nodes.findIndex((node) => node.props?.id === 'focus-areas')
  const latestIndex = nodes.findIndex((node) => node.type === 'h2' && text(node) === 'Latest from PL R&D')
  const heroIndex = nodes.findIndex((node) => node.type === 'h1')
  const invitationIndex = nodes.indexOf(invitation)
  assert.ok(invitationIndex > focusIndex && focusIndex > heroIndex, 'invitation sits under the four focus areas')
  assert.ok(latestIndex > invitationIndex, 'news stays below the methodology band')
})


test('the Doris Tsao episode reaches the actual homepage carousel and native Neurotech Insights grid', async () => {
  const slug = "jbp-doris-tsao"
  const href = `/talks/${slug}/`
  const image = "/images/talks/jbp-doris-tsao.jpg"
  const talk = talks.find((item) => item.slug === slug)
  assert.ok(talk, 'missing the Doris Tsao episode')
  const carousel = elements(await HomePage()).find((node) => node.type === InsightCarousel)
  const items = carousel.props.items
  assert.equal(items.filter((item) => item.slug === slug).length, 1)
  assert.ok(items.findIndex((item) => item.slug === slug) < items.findIndex((item) => item.slug === 'jbp-martin-borch-jensen'))
  const home = new JSDOM(renderToStaticMarkup(createElement(InsightCarousel, carousel.props))).window.document
  const card = home.querySelector(`a[href="${href}"]`)
  assert.equal(card.querySelector('h4').textContent, talk.title)
  assert.match(card.textContent, /Dec 7, 2026/)
  assert.ok([...card.querySelectorAll('[style]')].some((node) => node.style.backgroundImage.includes(image)))
  const explorer = elements(await InsightsPage({ searchParams: Promise.resolve({ area: 'neurotech' }) })).find((node) => node.type === InsightsExplorer)
  assert.equal(explorer.props.initialArea, 'neurotech')
  const section = explorer.props.sections.find((item) => item.key === 'talks')
  assert.equal(section.label, 'Talks & Podcasts')
  assert.deepEqual(section.items.filter((item) => item.key === slug), [{
    key: slug, href, eyebrow: 'Juan Benet Podcast · Podcast · Dec 7, 2026',
    title: talk.title, description: talk.abstract, areas: ['neurotech'], image, imageFit: 'contain', date: talk.date,
  }])
  const insights = new JSDOM(renderToStaticMarkup(createElement(InsightsExplorer, explorer.props))).window.document
  const insightsCard = insights.querySelector(`a[href="${href}"]:has(h3)`)
  assert.equal(insightsCard.querySelector('h3').textContent, talk.title)
  assert.ok(card.querySelector('.bg-contain.bg-no-repeat'), 'homepage must show the full text-bearing poster')
  assert.ok(insightsCard.querySelector('.bg-contain.bg-no-repeat'), 'Insights must show the full text-bearing poster')
  assert.ok(home.querySelector('a[href="/talks/jbp-martin-borch-jensen/"] .bg-cover'), 'retain other card styling')
  const listing = elements(await TalksPage()).find((node) => node.type === AreaFilteredListing)
  const talksPage = new JSDOM(renderToStaticMarkup(createElement(AreaFilteredListing, listing.props))).window.document
  assert.ok(talksPage.querySelector(`a[href="${href}"] .bg-contain.bg-no-repeat`))
})

test('Catalin Mitelut reaches the homepage carousel and the native Neurotech Talks & Podcasts listing', async () => {
  const slug = "jbp-catalin-mitelut"
  const href = `/talks/${slug}/`
  const talk = talks.find((item) => item.slug === slug)
  assert.ok(talk, 'missing the Catalin Mitelut episode')
  const carousel = elements(await HomePage()).find((node) => node.type === InsightCarousel)
  const items = carousel.props.items
  const prior = items.findIndex((item) => item.slug === 'jbp-doris-tsao')
  assert.ok(prior >= 0 && items.findIndex((item) => item.slug === slug) < prior)
  assert.equal(items.filter((item) => item.slug === slug).length, 1)
  const home = new JSDOM(renderToStaticMarkup(createElement(InsightCarousel, carousel.props))).window.document
  const card = home.querySelector(`a[href="${href}"]`)
  assert.equal(card.querySelector('h4').textContent, talk.title)
  assert.ok(card.querySelector('.bg-contain.bg-no-repeat').style.backgroundImage.includes(talk.coverImage))
  const explorer = elements(await InsightsPage({ searchParams: Promise.resolve({ area: 'neurotech' }) })).find((node) => node.type === InsightsExplorer)
  const section = explorer.props.sections.find((item) => item.key === 'talks')
  assert.equal(section.label, 'Talks & Podcasts')
  assert.deepEqual(section.items.filter((item) => item.key === slug), [{
    key: slug, href, eyebrow: 'Juan Benet Podcast · Podcast · Dec 11, 2026',
    title: talk.title, description: talk.abstract, areas: ['neurotech'], image: talk.coverImage, imageFit: 'contain', date: talk.date,
  }])
  const insights = new JSDOM(renderToStaticMarkup(createElement(InsightsExplorer, explorer.props))).window.document
  assert.equal(insights.querySelector(`a[href="${href}"] h3`).textContent, talk.title)
  assert.ok(insights.querySelector(`a[href="${href}"] .bg-contain.bg-no-repeat`))
})

test('Andrew Critch appears in the homepage carousel and native AI & Robotics podcast listings', async () => {
  const slug = 'jbp-andrew-critch'
  const href = '/talks/jbp-andrew-critch/'
  const talk = talks.find((item) => item.slug === slug)
  assert.ok(talk, 'missing the Andrew Critch episode')
  const carousel = elements(await HomePage()).find((node) => node.type === InsightCarousel)
  assert.equal(carousel.props.items.filter((item) => item.slug === slug).length, 1)
  const home = new JSDOM(renderToStaticMarkup(createElement(InsightCarousel, carousel.props))).window.document
  const card = home.querySelector(`a[href="${href}"]`)
  assert.equal(card.querySelector('h4').textContent, talk.title)
  const oldTZ = process.env.TZ
  try {
    process.env.TZ = 'America/Los_Angeles'
    const pacificHome = new JSDOM(renderToStaticMarkup(createElement(InsightCarousel, carousel.props))).window.document
    assert.match(pacificHome.querySelector(`a[href="${href}"]`).textContent, /Dec 16, 2026/)
  } finally {
    if (oldTZ === undefined) delete process.env.TZ
    else process.env.TZ = oldTZ
  }
  assert.ok(card.querySelector('.bg-contain.bg-no-repeat').style.backgroundImage.includes(talk.coverImage))
  const explorer = elements(await InsightsPage({ searchParams: Promise.resolve({ area: 'ai-robotics' }) })).find((node) => node.type === InsightsExplorer)
  const section = explorer.props.sections.find((item) => item.key === 'talks')
  assert.equal(section.label, 'Talks & Podcasts')
  assert.deepEqual(section.items.filter((item) => item.key === slug), [{
    key: slug, href, eyebrow: 'Juan Benet Podcast · Podcast · Dec 16, 2026',
    title: talk.title, description: talk.abstract, areas: ['ai-robotics'], image: talk.coverImage, imageFit: 'contain', date: talk.date,
  }])
  const document = new JSDOM(renderToStaticMarkup(createElement(InsightsExplorer, explorer.props))).window.document
  assert.equal(document.querySelector(`a[href="${href}"]:has(h3) h3`).textContent, talk.title)
})
