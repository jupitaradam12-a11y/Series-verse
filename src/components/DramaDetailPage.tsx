import { ArrowLeft, ExternalLink, MessageSquare, Sparkles } from 'lucide-react';
import type { CategoryItem, Drama, RouteKey } from '../types';
import { DramaPosterCard } from './DramaPosterCard';

interface DramaDetailPageProps {
  drama: Drama;
  related: Drama[];
  categories: CategoryItem[];
  onBack: (categorySlug?: string) => void;
  onSelectDrama: (drama: Drama) => void;
  onNavigate: (target: RouteKey, opts?: { slug?: string; categorySlug?: string }) => void;
}

export function DramaDetailPage({
  drama,
  related,
  categories,
  onBack,
  onSelectDrama,
  onNavigate,
}: DramaDetailPageProps) {
  const categoryObj = categories.find((c) => c.slug === drama.category);
  const accentHex = categoryObj?.accentHex || '#D4AF37';
  const categoryLabel = categoryObj?.name || drama.category.replace(/-/g, ' ');
  const metaParts = [
    drama.year ? String(drama.year) : null,
    drama.season ? `Season ${drama.season}` : null,
    drama.episodes ? `${drama.episodes} Episodes` : null,
    drama.language || null,
    drama.rating || null,
  ].filter(Boolean);

  return (
    <div
      className="min-h-screen bg-[#060608] text-[#F4F2ED]"
      style={{
        backgroundImage: `radial-gradient(50% 35% at 50% 0%, ${accentHex}22 0%, transparent 72%)`,
      }}
    >
      {/* Hero Backdrop */}
      <div className="relative border-b border-white/10">
        {drama.posterUrl && (
          <div className="absolute inset-0 overflow-hidden">
            <img
              src={drama.posterUrl}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover object-center opacity-20 blur-xl scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#060608] via-[#060608]/80 to-[#060608]/70" />
          </div>
        )}

        <div className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
          <button
            type="button"
            onClick={() => onBack(drama.placement !== 'home' ? drama.placement : undefined)}
            className="mb-6 inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-[#F4F2ED] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to {drama.placement === 'home' ? 'Home' : categoryLabel}
          </button>

          <div className="grid grid-cols-1 gap-8 md:grid-cols-[260px_1fr] lg:grid-cols-[300px_1fr]">
            {/* Large Poster */}
            <div className="mx-auto w-full max-w-[260px] md:max-w-none overflow-hidden rounded-xl border border-white/15 bg-[#0C0C11] shadow-2xl">
              <div className="aspect-[3/4] w-full">
                {drama.posterUrl ? (
                  <img
                    src={drama.posterUrl}
                    alt={drama.title || 'Series poster'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-white/5 to-transparent">
                    <span className="font-display text-5xl font-semibold" style={{ color: accentHex }}>
                      {(drama.title || 'SV').slice(0, 2).toUpperCase()}
                    </span>
                    <span className="mt-3 text-xs uppercase tracking-[0.2em] text-zinc-400">
                      {categoryLabel}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Editorial Metadata */}
            <div className="flex flex-col justify-center">
              <button
                type="button"
                onClick={() => onNavigate('category', { categorySlug: drama.category })}
                className="self-start text-[11px] font-semibold uppercase tracking-[0.22em] hover:underline cursor-pointer"
                style={{ color: accentHex }}
              >
                {categoryLabel}
              </button>

              <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-[#F4F2ED] sm:text-5xl">
                {drama.title || 'Featured Series Poster'}
              </h1>

              {metaParts.length > 0 && (
                <p className="mt-3 text-xs font-medium uppercase tracking-[0.1em] text-zinc-300 font-mono-tabular">
                  {metaParts.join(' · ')}
                </p>
              )}

              {drama.description && (
                <p className="mt-5 max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                  {drama.description}
                </p>
              )}

              {/* Optional Official / Authorized Viewing Info */}
              {(drama.officialWatchInfo || drama.officialWatchUrl) && (
                <div className="mt-6 rounded-lg border border-white/10 bg-white/[0.03] p-4 max-w-xl">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                    Official Viewing Info
                  </p>
                  {drama.officialWatchInfo && (
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                      {drama.officialWatchInfo}
                    </p>
                  )}
                  {drama.officialWatchUrl && (
                    <a
                      href={drama.officialWatchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37] hover:text-[#E5C158]"
                    >
                      Open Authorized Source
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('watch-earn')}
                  className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#060608] transition-colors hover:bg-[#E5C158] cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  Watch &amp; Earn
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('chat')}
                  className="inline-flex items-center gap-2 rounded-md border border-white/20 bg-white/[0.04] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#F4F2ED] transition-colors hover:border-emerald-400/50 hover:text-emerald-300 cursor-pointer"
                >
                  <MessageSquare className="h-4 w-4 text-emerald-400" />
                  Request in Chat
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Related Series Compact Grid */}
      {related.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <h2 className="mb-4 font-display text-2xl font-semibold text-[#F4F2ED]">
            More in {categoryLabel}
          </h2>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 md:grid-cols-6">
            {related.map((item) => (
              <DramaPosterCard
                key={item.id}
                drama={item}
                onSelect={onSelectDrama}
                accentHex={accentHex}
                gridTile
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
