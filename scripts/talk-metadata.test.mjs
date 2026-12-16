import assert from 'node:assert/strict'
import { test } from 'node:test'
import { source } from './velocity/test-source-loader.mjs'
import fs from 'node:fs'
import matter from 'gray-matter'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'

const { default: TalkPage, generateMetadata, generateStaticParams } = source('app/talks/[slug]/page.tsx')
const { talks } = source('lib/content.ts')
const { siteConfig } = source('lib/site-config.ts')
const metadataFor = (slug) => generateMetadata({ params: Promise.resolve({ slug }) })

test('YouTube shares use the embedded video thumbnail and the talk’s own copy', async () => {
  const talk = talks.find((talk) => talk.slug === 'aua-ethical-informed-ai')
  assert.ok(talk)
  const metadata = await metadataFor(talk.slug)
  const images = ['https://i.ytimg.com/vi/8a6uw3OUhtc/hqdefault.jpg']
  assert.deepEqual(metadata.openGraph.images, images)
  assert.deepEqual(metadata.twitter, {
    card: 'summary_large_image',
    site: siteConfig.twitterUser,
    title: talk.title,
    description: talk.abstract.slice(0, 160),
    images,
  })
  assert.equal(metadata.alternates.canonical, `/talks/${talk.slug}/`)
  assert.equal(metadata.openGraph.url, `/talks/${talk.slug}/`)
  assert.equal(metadata.openGraph.type, 'article')
  assert.deepEqual(metadata.openGraph.authors, talk.authors)
  assert.equal(metadata.openGraph.publishedTime, talk.date)
})

test('every current talk has matching Open Graph and X images and its own copy', async () => {
  for (const talk of talks) {
    const metadata = await metadataFor(talk.slug)
    const id = /youtube\s+([a-zA-Z0-9_-]+)/.exec(talk.html || '')?.[1]
    const expected = talk.coverImage || (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : siteConfig.avatar)
    assert.deepEqual(metadata.openGraph.images, [expected], talk.slug)
    assert.deepEqual(metadata.twitter.images, [expected], talk.slug)
    assert.equal(metadata.twitter.title, talk.title, talk.slug)
    assert.equal(metadata.twitter.description, (talk.abstract || '').slice(0, 160), talk.slug)
    assert.equal(metadata.alternates.canonical, `/talks/${talk.slug}/`, talk.slug)
  }
})

test('future raw and encoded embeds select their own video, while video-less talks retain a default', async () => {
  for (const html of ['{{< youtube X0B_GWTuEFo >}}', '{{&#x3C; youtube X0B_GWTuEFo >}}', '', '{{< spotify episode/example >}}']) {
    const fixture = { slug: 'metadata-fixture', title: 'Future talk', html, abstract: '', authors: [], date: '' }
    talks.push(fixture)
    try {
      const metadata = await metadataFor(fixture.slug)
      const expected = html.includes('youtube')
        ? 'https://i.ytimg.com/vi/X0B_GWTuEFo/hqdefault.jpg'
        : siteConfig.avatar
      assert.deepEqual(metadata.openGraph.images, [expected], html)
      assert.deepEqual(metadata.twitter.images, [expected], html)
      assert.equal(metadata.twitter.description, '')
      assert.equal(metadata.openGraph.publishedTime, undefined)
    } finally {
      talks.splice(talks.indexOf(fixture), 1)
    }
  }
})

test('Martin Borch Jensen is a native episode with sourced metadata, local share art and readable notes', async () => {
  const slug = 'jbp-martin-borch-jensen'
  const title = 'How to Get Faster Cures for All Diseases | Martin Borch Jensen'
  const coverImage = '/images/talks/jbp-martin-borch-jensen.jpg'
  const records = talks.filter((talk) => talk.slug === slug)
  assert.equal(records.length, 1, 'the new episode must exist exactly once in generated native Talks content')
  const [talk] = records
  assert.equal(talk.title, title)
  assert.equal(new Date(talk.date).toISOString().slice(0, 10), '2026-11-30')
  assert.equal(talk.venue, 'Juan Benet Podcast')
  assert.equal(talk.venue_url, 'https://www.juanbenetpodcast.com/p/faster-cures-all-diseases')
  assert.deepEqual(talk.authors, ['juan-benet', 'Martin Borch Jensen'])
  assert.deepEqual(talk.areas, ['neurotech'])
  assert.equal(talk.abstract, 'Most drug hypotheses are wrong, and testing them one at a time costs decades. Martin Borch Jensen on testing hundreds of therapies at once, and the data AI will need to cure diseases of aging.')
  assert.equal(talk.coverImage, coverImage)
  const image = fs.readFileSync(`public${coverImage}`)
  assert.equal(image.subarray(0, 3).toString('hex'), 'ffd8ff', 'the local thumbnail must be a real JPEG')
  const record = matter(fs.readFileSync(`content/talks/${slug}/index.md`, 'utf8'))
  assert.equal(record.data.cover_image, coverImage)
  assert.match(record.content, /\{\{< youtube XNNry8mgau0 >\}\}/)
  assert.match(record.content, /## Chapters/)
  assert.ok(generateStaticParams().some((params) => params.slug === slug))
  const metadata = await metadataFor(slug)
  assert.equal(metadata.title, title)
  assert.equal(metadata.alternates.canonical, `/talks/${slug}/`)
  assert.equal(metadata.openGraph.publishedTime, talk.date)
  assert.deepEqual(metadata.openGraph.images, [coverImage])
  assert.deepEqual(metadata.twitter.images, [coverImage])
  const { document } = new JSDOM(renderToStaticMarkup(await TalkPage({ params: Promise.resolve({ slug }) }))).window
  assert.equal(document.querySelector('h1').textContent, title)
  assert.equal(document.querySelectorAll('iframe').length, 1)
  assert.equal(document.querySelector('iframe').getAttribute('src'), 'https://www.youtube.com/embed/XNNry8mgau0')
  const byline = document.querySelector('h1').nextElementSibling
  assert.match(byline.textContent, /Martin Borch Jensen/)
  assert.equal([...byline.querySelectorAll('a')].some((link) => link.textContent === 'Martin Borch Jensen'), false, 'a free-text guest is not a nonexistent profile link')
  const notes = document.querySelector('.page-content')
  assert.ok(notes, 'render the supplied episode body, not only the abstract and embed')
  assert.deepEqual([...notes.querySelectorAll('h2')].map((heading) => heading.textContent), ['Chapters', 'Links & references'])
  assert.equal(notes.querySelectorAll('ul:first-of-type li').length, 30)
  assert.ok(notes.querySelector('a[href="https://open.spotify.com/episode/01s6CG9JtDA8dIbknpKzeD"]'))
  assert.ok(notes.querySelector('a[href="https://www.juanbenetpodcast.com/p/faster-cures-all-diseases"]'))
  assert.equal(document.body.textContent.split(talk.abstract).length - 1, 1, 'the verbatim body already contains the summary; do not show it twice')
  assert.equal(document.body.textContent.includes('{{'), false, 'the shortcode must not leak into the visible body')
  const search = JSON.parse(fs.readFileSync('public/search-index.json', 'utf8')).filter((item) => item.relpermalink === `/talks/${slug}/`)
  assert.equal(search.length, 1)
  assert.equal(search[0].title, title)
  assert.match(fs.readFileSync('public/feed.xml', 'utf8'), new RegExp(`https://www\\.plrd\\.org/talks/${slug}/`))
})

test('existing free-text guest slugs keep readable non-link bylines', async () => {
  for (const [slug, expectedName] of [
    ['jbp-allison-duettmann', 'Allison Duettmann'],
    ['jbp-konrad-kording', 'Konrad Kording'],
    ['jbp-tom-oxley', 'Tom Oxley'],
  ]) {
    const { document } = new JSDOM(renderToStaticMarkup(await TalkPage({ params: Promise.resolve({ slug }) }))).window
    const byline = document.querySelector('h1').nextElementSibling
    assert.ok(byline.textContent.includes(expectedName), `${slug} must preserve its readable guest name`)
    assert.equal([...byline.querySelectorAll('a')].some((link) => link.textContent === expectedName), false)
  }
})

test('unknown talk slugs retain Not Found metadata', async () => {
  assert.deepEqual(await metadataFor('metadata-test-missing'), { title: 'Not Found' })
})


test('Doris Tsao renders once as a native Neurotech podcast with verified metadata and 26 chapters', async () => {
  const slug = "jbp-doris-tsao"
  const video = "XS8EGnhxCtw"
  const images = ["/images/talks/jbp-doris-tsao.jpg"]
  const records = talks.filter((talk) => talk.slug === slug)
  assert.equal(records.length, 1, 'missing the Doris Tsao episode')
  const [talk] = records
  assert.equal(talks.filter((item) => item.html?.includes(`youtube ${video} `)).length, 1)
  assert.equal(talk.title, "Cracking the Neural Code of Consciousness | Dr. Doris Tsao")
  assert.equal(new Date(talk.date).toISOString().slice(0, 10), "2026-12-07")
  assert.equal(talk.venue_url, "https://www.juanbenetpodcast.com/p/doris-tsao-astera-neuro")
  assert.deepEqual(talk.authors, ['juan-benet', 'Doris Tsao'])
  assert.deepEqual(talk.areas, ['neurotech'])
  assert.equal(fs.readFileSync(`public${images[0]}`).subarray(0, 3).toString('hex'), 'ffd8ff')
  const metadata = await metadataFor(slug)
  assert.deepEqual(metadata.openGraph.images, images)
  assert.deepEqual(metadata.twitter.images, images)
  const { document } = new JSDOM(renderToStaticMarkup(await TalkPage({ params: Promise.resolve({ slug }) }))).window
  assert.equal(document.querySelector('h1').textContent, talk.title)
  assert.deepEqual([...document.querySelectorAll('iframe')].map((element) => element.getAttribute('src')), [`https://www.youtube.com/embed/${video}`])
  const byline = document.querySelector('h1').nextElementSibling
  assert.ok(byline.textContent.includes('Doris Tsao'))
  assert.ok(![...byline.querySelectorAll('a')].some((a) => a.textContent === 'Doris Tsao'))
  const notes = document.querySelector('.page-content')
  assert.equal(notes.querySelectorAll('ul:first-of-type li').length, 26)
  assert.match(notes.textContent, /01:41:01.*Talking to animals/)
  assert.equal(notes.textContent.includes('{{'), false)
  const href = `/talks/${slug}/`
  assert.deepEqual(JSON.parse(fs.readFileSync('public/search-index.json', 'utf8')).filter((row) => row.relpermalink === href).map((row) => row.title), [talk.title])
  assert.ok(fs.readFileSync('public/feed.xml', 'utf8').includes(`https://www.plrd.org${href}`))
})

test('Catalin Mitelut has a single native Neurotech detail page with the original artwork and 34 chapters', async () => {
  const slug = "jbp-catalin-mitelut"
  const video = "03kRZJMfMO4"
  const records = talks.filter((talk) => talk.slug === slug)
  assert.equal(records.length, 1, 'missing the Catalin Mitelut episode')
  const [talk] = records
  assert.equal(talks.filter((item) => item.html?.includes(`youtube ${video} `)).length, 1)
  assert.equal(talk.title, "Free Will, AI and the Race to Emulate the Brain | Dr. Catalin Mitelut")
  assert.equal(new Date(talk.date).toISOString().slice(0, 10), "2026-12-11")
  assert.equal(talk.venue_url, "https://www.juanbenetpodcast.com/p/free-will-ai-and-the-race-to-emulate")
  assert.deepEqual(talk.authors, ['juan-benet', 'Catalin Mitelut'])
  assert.deepEqual(talk.areas, ['neurotech'])
  assert.equal(talk.coverFit, 'contain')
  assert.equal(talk.coverImage, "/images/talks/jbp-catalin-mitelut.jpg")
  const metadata = await metadataFor(slug)
  assert.deepEqual(metadata.openGraph.images, [talk.coverImage])
  assert.deepEqual(metadata.twitter.images, [talk.coverImage])
  assert.equal(fs.readFileSync(`public${talk.coverImage}`).subarray(0, 3).toString('hex'), 'ffd8ff')
  const { document } = new JSDOM(renderToStaticMarkup(await TalkPage({ params: Promise.resolve({ slug }) }))).window
  assert.equal(document.querySelector('h1').textContent, talk.title)
  assert.deepEqual([...document.querySelectorAll('iframe')].map((frame) => frame.getAttribute('src')), [`https://www.youtube.com/embed/${video}`])
  const byline = document.querySelector('h1').nextElementSibling
  assert.ok(byline.textContent.includes('Catalin Mitelut'))
  assert.ok(![...byline.querySelectorAll('a')].some((a) => a.textContent === 'Catalin Mitelut'))
  const notes = document.querySelector('.page-content')
  assert.equal(notes.querySelectorAll('ul:first-of-type li').length, 34)
  assert.match(notes.textContent, /02:48:43.*Star Trek and the principle of hope/)
  const href = `/talks/${slug}/`
  assert.deepEqual(JSON.parse(fs.readFileSync('public/search-index.json', 'utf8')).filter((row) => row.relpermalink === href).map((row) => row.title), [talk.title])
  assert.ok(fs.readFileSync('public/feed.xml', 'utf8').includes(`https://www.plrd.org${href}`))
})

test('Andrew Critch has one native AI & Robotics episode with verified artwork and chapter notes', async () => {
  const slug = 'jbp-andrew-critch'
  const records = talks.filter((item) => item.slug === slug)
  assert.equal(records.length, 1, 'missing the Andrew Critch episode')
  const [talk] = records
  assert.equal(talk.title, "It’s Crunch Time! Can Math Save Us From Superintelligence? | Dr. Andrew Critch")
  assert.equal(new Date(talk.date).toISOString().slice(0, 10), '2026-12-16')
  assert.equal(talk.venue_url, 'https://www.juanbenetpodcast.com/p/can-math-save-us-from-superintelligence')
  assert.deepEqual(talk.authors, ['juan-benet', 'Andrew Critch'])
  assert.deepEqual(talk.areas, ['ai-robotics'])
  assert.equal(talk.coverImage, '/images/talks/jbp-andrew-critch.jpg')
  assert.equal(talk.coverFit, 'contain')
  assert.equal(fs.readFileSync(`public${talk.coverImage}`).subarray(0, 3).toString('hex'), 'ffd8ff')
  const metadata = await metadataFor(slug)
  assert.deepEqual(metadata.openGraph.images, [talk.coverImage])
  assert.deepEqual(metadata.twitter.images, [talk.coverImage])
  assert.equal(metadata.alternates.canonical, `/talks/jbp-andrew-critch/`)
  const { document } = new JSDOM(renderToStaticMarkup(await TalkPage({ params: Promise.resolve({ slug }) }))).window
  assert.equal(document.querySelector('h1').textContent, talk.title)
  assert.equal(document.querySelectorAll('iframe[src="https://www.youtube.com/embed/83qjYTtOaKs"]').length, 1)
  assert.match(document.querySelector('h1').nextElementSibling.textContent, /Andrew Critch/)
  assert.ok(![...document.querySelector('h1').nextElementSibling.querySelectorAll('a')].some((a) => a.textContent === 'Andrew Critch'))
  const notes = document.querySelector('.page-content')
  assert.equal(notes.querySelectorAll('ul:first-of-type li').length, 35)
  assert.match(notes.querySelector('ul:first-of-type li:last-child').textContent, /02:30:56.*MAISI/)
  for (const url of ['https://www.juanbenetpodcast.com/p/can-math-save-us-from-superintelligence', 'https://open.spotify.com/episode/4CRexpdaP6SwaRzJuatrhy', 'https://www.youtube.com/watch?v=83qjYTtOaKs']) assert.ok(notes.querySelector(`a[href="${url}"]`))
  assert.ok(generateStaticParams().some((params) => params.slug === slug))
  const search = JSON.parse(fs.readFileSync('public/search-index.json', 'utf8')).filter((item) => item.relpermalink === '/talks/jbp-andrew-critch/')
  assert.deepEqual(search.map((item) => item.title), [talk.title])
  assert.ok(fs.readFileSync('public/feed.xml', 'utf8').includes('https://www.plrd.org/talks/jbp-andrew-critch/'))
})
