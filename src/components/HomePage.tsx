import { useMemo, useState } from 'react';
import { ChevronDown, Play, Sparkles } from 'lucide-react';
import heroFallbackImage from '../assets/images/hero_featured_drama_1798366685692.jpg';
import type { CategoryItem, Drama, RouteKey, SiteSettings } from '../types';
import { DramaPosterCard } from './DramaPosterCard';
import { HorizontalPosterRow } from './HorizontalPosterRow';

interface HomePageProps {
  dramas: Drama[];
  categories: CategoryItem[];
  settings: SiteSettings;
  onSelectDrama: (drama: Drama) => void;
  onNavigate: (target: RouteKey, opts?: { slug?: string; categorySlug?: string }) => void;
}

export function HomePage({
  dramas,
  categories,
  settings,
  onSelectDrama,
  onNavigate,
}: HomePageProps) {
  const initialCount = Math.max(12, settings.homeInitialPosters || 50);
  const [visibleCount, setVisibleCount] = useState(initialCount);

  const accentMap = useMemo(
    () => new Map(categories.map((c) => [c.slug, c.accentHex])),
    [categories],
  );

  // Admin-selectable featured hero drama (falls back to top photo poster or heritage hero)
  const heroDrama = useMemo(() => {
    if (settings.featuredHeroDramaId) {
      const explicit = dramas.find((d) => d.id === settings.featuredHeroDramaId);
      if (explicit) return explicit;
    }
    return (
      dramas.find((d) => d.placement === 'home' && d.featured && d.posterUrl) ||
      dramas.find((d) => d.featured && d.posterUrl) ||
      dramas[0] ||
      null
    );
  }, [dramas, settings.featuredHeroDramaId]);

  const heroImageUrl = heroDrama?.posterUrl || heroFallbackImage;
  const heroTitle = heroDrama?.title || settings.heroTitle || 'SERIESVERSE';
  const heroDescription = heroDrama?.description || settings.heroSubtitle;
  const heroMeta = heroDrama
    ? [
        heroDrama.category.replace(/-/g, ' '),
        heroDrama.year,
        heroDrama.season ? `S${heroDrama.season}` : null,
        heroDrama.episodes ? `${heroDrama.episodes} Episodes` : null,
        heroDrama.language,
      ].filter(Boolean)
    : [];

  // Build mixed unique 50-poster catalog: homepage-assigned posters FIRST, then unique catalog posters
  const mixedGallery = useMemo(() => {
    const homeItems = dramas.filter((d) => d.placement === 'home');
    const otherItems = dramas.filter((d) => d.placement !== 'home');
    // Interleave image-bearing posters near the front so the wall opens with rich photography
    const withPhotos = [...homeItems, ...otherItems].filter((d) => Boolean(d.posterUrl));
    const withoutPhotos = [...homeItems, ...otherItems].filter((d) => !d.posterUrl);
    const seen = new Set<string>();
    const ordered: Drama[] = [];
    for (const item of [...withPhotos, ...withoutPhotos]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      ordered.push(item);
    }
    return ordered;
  }, [dramas]);

  const visibleGallery = mixedGallery.slice(0, visibleCount);
  const remainingCount = Math.max(0, mixedGallery.length - visibleGallery.length);

  // Optional compact horizontal rows
  const trendingRow = useMemo(
    () => dramas.filter((d) => d.trending || d.rowSection === 'trending').slice(0, 14),
    [dramas],
  );
  const recentRow = useMemo(
    () =>
      [...dramas]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 14),
    [dramas],
  );
  const popularRow = useMemo(
    () => dramas.filter((d) => d.featured || d.rowSection === 'popular').slice(0, 14),
    [dramas],
  );
  const latestRow = useMemo(
    () => dramas.filter((d) => d.rowSection === 'latest').slice(0, 14),
    [dramas],
  );

  return (
    <div className="min-h-screen bg-[#060608] text-[#F4F2ED]">
      {/* Large Cinematic Full-Bleed Hero Banner */}
      <section className="relative w-full overflow-hidden border-b border-white/10">
        <div className="relative min-h-[420px] sm:min-h-[500px] lg:min-h-[540px] w-full">
          <img
            src={heroImageUrl}
            alt={heroTitle}
            className="absolute inset-0 h-full w-full object-cover object-center"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060608] via-[#060608]/55 to-[#060608]/35" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#060608]/95 via-[#060608]/55 to-transparent" />

          <div className="relative z-10 mx-auto flex min-h-[420px] sm:min-h-[500px] lg:min-h-[540px] max-w-[1600px] flex-col justify-end px-4 pb-10 pt-20 sm:px-6 sm:pb-12 lg:px-8">
            <div className="max-w-2xl">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                {settings.tagline || 'Every Series, Every Story.'}
              </p>
              <h1 className="font-display text-4xl font-semibold tracking-tight text-[#F4F2ED] sm:text-5xl lg:text-6xl">
                {heroTitle}
              </h1>

              {heroMeta.length > 0 && (
                <p className="mt-2.5 text-xs font-medium uppercase tracking-[0.12em] text-zinc-300 font-mono-tabular">
                  {heroMeta.join(' · ')}
                </p>
              )}

              {heroDescription && (
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-300/95 line-clamp-3 sm:text-base">
                  {heroDescription}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {heroDrama && (
                  <button
                    type="button"
                    onClick={() => onSelectDrama(heroDrama)}
                    className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#060608] transition-colors hover:bg-[#E5C158] cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Watch Details
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('watch-earn')}
                  className="inline-flex items-center gap-2 rounded-md border border-white/25 bg-black/50 backdrop-blur-sm px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#F4F2ED] transition-colors hover:border-[#D4AF37]/60 hover:text-[#F2D37A] cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-[#D4AF37]" />
                  Watch &amp; Earn
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MAIN COMPACT 50-POSTER GALLERY (Directly below Hero) */}
      <section className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-white/10 pb-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#F4F2ED] sm:text-3xl">
              Explore Catalog
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Showing <span className="font-mono-tabular text-zinc-200">{visibleGallery.length}</span> of{' '}
              <span className="font-mono-tabular text-zinc-200">{mixedGallery.length}</span> curated series across all categories
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('guidelines')}
            className="text-xs font-medium text-zinc-400 hover:text-[#D4AF37] whitespace-nowrap cursor-pointer transition-colors"
          >
            Guidelines (اردو / EN) →
          </button>
        </div>

        {visibleGallery.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-[#0B0B0F] px-6 py-16 text-center">
            <p className="text-sm text-zinc-400">No posters published yet. Upload batches inside the Admin Console.</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10">
            {visibleGallery.map((drama) => (
              <DramaPosterCard
                key={drama.id}
                drama={drama}
                onSelect={onSelectDrama}
                accentHex={accentMap.get(drama.category)}
                gridTile
              />
            ))}
          </div>
        )}

        {remainingCount > 0 && (
          <div className="mt-7 flex justify-center">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 50)}
              className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#0D0D12] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#F4F2ED] hover:border-[#D4AF37]/50 hover:text-[#F2D37A] cursor-pointer transition-colors"
            >
              <ChevronDown className="h-4 w-4" />
              Load More ({remainingCount} remaining)
            </button>
          </div>
        )}
      </section>

      {/* Optional Compact Horizontal Rows (Admin-Toggleable) */}
      <div className="border-t border-white/5 pb-12">
        {settings.showTrendingRow && trendingRow.length > 0 && (
          <HorizontalPosterRow
            title="Trending Now"
            subtitle="Most viewed posters across genres"
            dramas={trendingRow}
            categories={categories}
            onSelectDrama={onSelectDrama}
          />
        )}

        {settings.showRecentRow && recentRow.length > 0 && (
          <HorizontalPosterRow
            title="Recently Added"
            subtitle="Fresh additions to the SERIESVERSE library"
            dramas={recentRow}
            categories={categories}
            onSelectDrama={onSelectDrama}
          />
        )}

        {settings.showPopularRow && popularRow.length > 0 && (
          <HorizontalPosterRow
            title="Popular Series"
            subtitle="Editor highlights and fan favorites"
            dramas={popularRow}
            categories={categories}
            onSelectDrama={onSelectDrama}
          />
        )}

        {settings.showLatestRow && latestRow.length > 0 && (
          <HorizontalPosterRow
            title="Latest Updates"
            subtitle="Newest seasons and discoveries"
            dramas={latestRow}
            categories={categories}
            onSelectDrama={onSelectDrama}
          />
        )}
      </div>
    </div>
  );
}
