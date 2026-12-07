'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ContentTile } from '@/components/ContentTile'
import { FilterPill } from '@/components/FilterPill'
import type { AreaIconType } from '@/components/AreaIcons'

// Focus-area slug → icon, matching the mapping used on the /areas pages.
const AREA_ICON: Record<string, AreaIconType> = {
  'digital-human-rights': 'shield',
  'economies-governance': 'hexagon',
  'ai-robotics': 'neural',
  neurotech: 'brain',
}

export type InsightTile = {
  key: string
  href: string
  eyebrow?: string
  title: string
  description?: string
  external?: boolean
  areas: string[]
  /**
   * Optional cover/hero image for the card media header. `''` renders the
   * procedural gradient fallback; a URL renders that image; `undefined` keeps
   * the card text-only.
   */
  image?: string
  imageFit?: 'contain'
  /** ISO date string used to sort the unified "All types" feed newest-first. */
  date: string
}

export type InsightSection = {
  key: string
  label: string
  heading: string
  allHref: string
  allLabel: string
  items: InsightTile[]
}

export type AreaDef = { slug: string; title: string }

const ALL = 'all'
const DISPLAY_LIMIT = 12

export default function InsightsExplorer({
  sections,
  areas,
  initialArea,
}: {
  sections: InsightSection[]
  areas: AreaDef[]
  initialArea?: string
}) {
  const [type, setType] = useState<string>(ALL)
  const [area, setArea] = useState<string>(
    initialArea && areas.some((a) => a.slug === initialArea) ? initialArea : ALL,
  )

  const matchArea = (tile: InsightTile, a: string) => a === ALL || tile.areas.includes(a)

  // Area chip counts reflect the current TYPE selection.
  const typeScoped = sections.filter((s) => type === ALL || s.key === type).flatMap((s) => s.items)
  const areaCount = (slug: string) =>
    slug === ALL ? typeScoped.length : typeScoped.filter((t) => matchArea(t, slug)).length

  // Type tab counts reflect the current AREA selection.
  const typeCount = (key: string) => {
    const items = key === ALL ? sections.flatMap((s) => s.items) : sections.find((s) => s.key === key)?.items ?? []
    return items.filter((t) => matchArea(t, area)).length
  }

  // Unified, newest-first feed across every selected type. Each tile carries its
  // section's label/links so we can badge cards and surface the right "All …" links.
  const allTiles = sections.flatMap((s) =>
    s.items.map((t) => ({ ...t, typeKey: s.key, typeLabel: s.label, allHref: s.allHref, allLabel: s.allLabel }))
  )
  const filtered = allTiles
    .filter((t) => type === ALL || t.typeKey === type)
    .filter((t) => matchArea(t, area))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  const shown = filtered.slice(0, DISPLAY_LIMIT)

  // "All …" links: every populated section when unfiltered, else just the active one.
  const allLinks = (type === ALL ? sections : sections.filter((s) => s.key === type)).filter((s) =>
    s.items.some((t) => matchArea(t, area))
  )

  // Carry the selected focus area onto the listing subpages so the pill stays
  // selected there. No query when "All areas" is active → plain subpage.
  const areaQuery = area === ALL ? '' : `?area=${encodeURIComponent(area)}`

  const typeTabs = [{ key: ALL, label: 'All types' }, ...sections.map((s) => ({ key: s.key, label: s.label }))]
  const areaChips = [{ slug: ALL, title: 'All areas' }, ...areas]
  const activeAreaTitle = areas.find((a) => a.slug === area)?.title

  return (
    <div>
      {/* Filter toolbar: focus-area pills | content-type pills.
         Sticks below the site header (h-16) so filters stay reachable while scrolling. */}
      <div className="sticky top-16 z-30 -mx-6 bg-white flex flex-col gap-4 border-b border-gray-200 mb-12 px-6 pt-4 pb-5 sm:flex-row sm:items-center sm:gap-0">
        {/* Focus area */}
        <div className="flex flex-wrap gap-2">
          {areaChips.map((a) => {
            const count = areaCount(a.slug)
            return (
              <FilterPill
                key={a.slug}
                label={a.title}
                count={a.slug === ALL ? undefined : count}
                active={area === a.slug}
                disabled={a.slug !== ALL && count === 0}
                onClick={() => setArea(a.slug)}
              />
            )
          })}
        </div>

        {/* Divider between the two filter dimensions */}
        <div className="hidden sm:block self-stretch w-px bg-gray-300 mx-5" aria-hidden="true" />
        <div className="h-px w-full bg-gray-200 sm:hidden" aria-hidden="true" />

        {/* Content type */}
        <div className="flex flex-wrap gap-2">
          {typeTabs.map((f) => {
            const count = typeCount(f.key)
            return (
              <FilterPill
                key={f.key}
                label={f.label}
                count={f.key === ALL ? undefined : count}
                active={type === f.key}
                disabled={f.key !== ALL && count === 0}
                onClick={() => setType(f.key)}
              />
            )
          })}
        </div>
      </div>

      {/* Unified newest-first feed */}
      {shown.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-gray-500">
            No {type === ALL ? 'items' : sections.find((s) => s.key === type)?.label.toLowerCase()}
            {activeAreaTitle ? ` tagged ${activeAreaTitle}` : ''} yet.
          </p>
          <button
            type="button"
            onClick={() => setArea(ALL)}
            className="mt-3 text-blue hover:underline text-sm cursor-pointer"
          >
            Clear area filter
          </button>
        </div>
      ) : (
        <div className="mb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {shown.map(({ key, areas: tileAreas, typeKey: _typeKey, typeLabel, allHref: _h, allLabel: _l, ...tile }) => {
              const iconSlug = tileAreas.find((a) => AREA_ICON[a])
              return (
                <ContentTile
                  key={key}
                  {...tile}
                  badge={type === ALL ? typeLabel : undefined}
                  areaIcon={iconSlug ? AREA_ICON[iconSlug] : undefined}
                />
              )
            })}
          </div>
          {allLinks.length > 0 && (
            <div className="flex flex-wrap gap-x-6 gap-y-2 mt-8">
              {allLinks.map((s) => (
                <Link key={s.key} href={`${s.allHref}${areaQuery}`} className="text-base text-blue hover:underline">
                  {s.allLabel}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

