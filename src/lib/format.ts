export function formatDate(dateStr: string): string {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  // A publication day has no local time. Date-only ISO inputs parse at UTC midnight.
  const calendarDay = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
  return d.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    ...(calendarDay ? { timeZone: 'UTC' } : {}),
  })
}

export function externalSourceLabel(url: string): string {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '')
    // Preserve historical publisher labels while identifying PL Neuro cross-posts.
    return hostname === 'plneuro.xyz' ? hostname : 'protocol.ai'
  } catch {
    return ''
  }
}

export function stripFaPrefix(title: string): string {
  return title.replace(/^FA\d+:\s*/, '')
}

export function slugToName(slug: string): string {
  return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}
