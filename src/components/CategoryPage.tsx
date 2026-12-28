import { useMemo, useState } from 'react';
import { ChevronDown, Search, Sparkles, X } from 'lucide-react';
import type { CategoryItem, Drama, RouteKey } from '../types';
import { DramaPosterCard } from './DramaPosterCard';

interface CategoryPageProps {
  category: CategoryItem;
  dramas: Drama[];
  onSelectDrama: (drama: Drama) => void;
  onNavigate: (target: RouteKey, opts?: { slug?: string; categorySlug?: string }) => void;
}

/**
 * Dynamic OTT Category Page.
 * STRICT RULE: Displays ONLY category posters, search, and a simple "Watch & Earn" button.
 * NO membership pricing cards, NO Golden/Diamond details, NO membership banners!
 */
export function CategoryPage({
  category,
  dramas,
  onSelectDrama,
  onNavigate,
}: CategoryPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(50);

  // Strict category scope: show entries assigned to this category placement or matching category slug
  const categoryDramas = useMemo(() => {
    const slug = category.slug;
    const direct = dramas.filter((d) => d.placement === slug);
    const tagged = dramas.filter((d) => d.placement === 'home' && d.category === slug);
    const seen = new Set<string>();
    const combined: Drama[] = [];
    for (const item of [...direct, ...tagged]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      combined.push(item);
    }
    return combined;
  }, [dramas, category.slug]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categoryDramas;
    return categoryDramas.filter(
      (d) =>
        (d.title && d.title.toLowerCase().includes(q)) ||
        (d.description && d.description.toLowerCase().includes(q)) ||
        (d.language && d.language.toLowerCase().includes(q)),
    );
  }, [categoryDramas, searchQuery]);

  const featuredDrama = useMemo(() => {
    if (category.featuredDramaId) {
      const explicit = categoryDramas.find((d) => d.id === category.featuredDramaId);
      if (explicit) return explicit;
    }
    return categoryDramas.find((d) => d.posterUrl) || categoryDramas[0] || null;
  }, [category.featuredDramaId, categoryDramas]);

  const heroImage = category.heroImageUrl || featuredDrama?.posterUrl || '';
  const visibleItems = filtered.slice(0, visibleCount);
  const remaining = Math.max(0, filtered.length - visibleItems.length);

  return (
    <div
      className="min-h-screen text-[#F4F2ED]"
      style={{
        backgroundColor: category.bgHex || '#08080B',
        backgroundImage: `radial-gradient(55% 36% at 50% 0%, ${category.accentHex}24 0%, transparent 72%)`,
      }}
    >
      {/* Category Header & Compact Featured Banner */}
      <section className="relative overflow-hidden border-b border-white/10">
        {heroImage && (
          <img
            src={heroImage}
            alt={category.name}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-30"
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(180deg, ${category.bgHex || '#08080B'}AA 0%, ${category.bgHex || '#08080B'} 100%)`,
          }}
        />

        <div className="relative z-10 mx-auto max-w-[1600px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.22em]"
                style={{ color: category.accentHex }}
              >
                {category.kicker || 'Curated Collection'}
              </p>
              <h1 className="mt-1.5 font-display text-4xl font-semibold tracking-tight text-[#F4F2ED] sm:text-5xl">
                {category.name}
              </h1>
              {category.description && (
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-300/90 sm:text-base">
                  {category.description}
                </p>
              )}
            </div>

            {/* Simple Watch & Earn button ONLY — zero pricing cards or plan details */}
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('watch-earn')}
                className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#060608] transition-colors hover:bg-[#E5C158] cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Watch &amp; Earn
              </button>
            </div>
          </div>

          {/* Search within category */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(50);
                }}
                placeholder={`Filter ${category.name} series...`}
                className="w-full rounded-md border border-white/15 bg-black/50 py-2 pl-9 pr-9 text-sm text-[#F4F2ED] placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <p className="text-xs text-zinc-400 font-mono-tabular">
              Showing {visibleItems.length} of {filtered.length} series
            </p>
          </div>
        </div>
      </section>

      {/* Compact 50-Poster Grid */}
      <section className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
        {visibleItems.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-black/40 px-6 py-16 text-center">
            <p className="text-sm text-zinc-400">
              {searchQuery
                ? `No ${category.name} series matched "${searchQuery}".`
                : `No posters uploaded to ${category.name} yet.`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10">
            {visibleItems.map((drama) => (
              <DramaPosterCard
                key={drama.id}
                drama={drama}
                onSelect={onSelectDrama}
                accentHex={category.accentHex}
                gridTile
              />
            ))}
          </div>
        )}

        {remaining > 0 && (
          <div className="mt-7 flex justify-center">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 50)}
              className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-black/50 px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#F4F2ED] hover:border-white/40 cursor-pointer transition-colors"
            >
              <ChevronDown className="h-4 w-4" />
              Load More ({remaining} remaining)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
