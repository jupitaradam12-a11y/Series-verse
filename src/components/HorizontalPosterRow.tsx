import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CategoryItem, Drama } from '../types';
import { DramaPosterCard } from './DramaPosterCard';

interface HorizontalPosterRowProps {
  title: string;
  subtitle?: string;
  dramas: Drama[];
  categories?: CategoryItem[];
  onSelectDrama: (drama: Drama) => void;
  accentHex?: string;
  onViewAll?: () => void;
  viewAllLabel?: string;
}

export function HorizontalPosterRow({
  title,
  subtitle,
  dramas,
  categories = [],
  onSelectDrama,
  accentHex = '#D4AF37',
  onViewAll,
  viewAllLabel = 'View All',
}: HorizontalPosterRowProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  if (dramas.length === 0) return null;

  const accentMap = new Map(categories.map((c) => [c.slug, c.accentHex]));

  const scrollBy = (direction: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(260, Math.round(el.clientWidth * 0.78));
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-3.5 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F4F2ED] sm:text-2xl">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-zinc-400">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="mr-1 text-xs font-medium hover:underline whitespace-nowrap cursor-pointer"
              style={{ color: accentHex }}
            >
              {viewAllLabel} →
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollBy('left')}
            aria-label={`Scroll ${title} left`}
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/60 text-zinc-300 transition-colors hover:border-white/35 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy('right')}
            aria-label={`Scroll ${title} right`}
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/60 text-zinc-300 transition-colors hover:border-white/35 hover:text-white cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth [scrollbar-width:thin]"
      >
        {dramas.map((drama) => (
          <div
            key={drama.id}
            className="w-[116px] shrink-0 snap-start sm:w-[138px] md:w-[150px] lg:w-[160px]"
          >
            <DramaPosterCard
              drama={drama}
              onSelect={onSelectDrama}
              accentHex={accentMap.get(drama.category) || accentHex}
              gridTile
            />
          </div>
        ))}
      </div>
    </section>
  );
}
