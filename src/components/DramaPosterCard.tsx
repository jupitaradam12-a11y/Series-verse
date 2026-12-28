import type { Drama, PosterStyle } from '../types';

interface DramaPosterCardProps {
  drama: Drama;
  onSelect: (drama: Drama) => void;
  accentHex?: string;
  compact?: boolean;
  /** Ultra-dense poster-wall mode for 50-poster homepage & category galleries */
  gridTile?: boolean;
}

const STYLE_PALETTE: Record<PosterStyle, { from: string; to: string; accent: string }> = {
  image: { from: '#16161C', to: '#08080B', accent: '#D4AF37' },
  'noir-crimson': { from: '#3B0A13', to: '#0B0406', accent: '#EF4444' },
  'noir-amber': { from: '#3A2E07', to: '#0B0903', accent: '#FACC15' },
  'noir-emerald': { from: '#073123', to: '#040B08', accent: '#10B981' },
  'noir-gold': { from: '#3D2D09', to: '#0C0904', accent: '#F59E0B' },
  'noir-slate': { from: '#1E242E', to: '#090A0D', accent: '#CBD5E1' },
  'noir-purple': { from: '#281140', to: '#08050E', accent: '#A855F7' },
  'noir-ice': { from: '#0B283A', to: '#040A0E', accent: '#38BDF8' },
  'noir-bronze': { from: '#3A200C', to: '#0C0704', accent: '#D97706' },
  'noir-blue': { from: '#0E213D', to: '#05080F', accent: '#60A5FA' },
  'noir-saffron': { from: '#3D2508', to: '#0C0804', accent: '#FBBF24' },
};

function GenreArtwork({ drama, accent }: { drama: Drama; accent: string }) {
  const palette = STYLE_PALETTE[drama.posterStyle || 'noir-slate'] || STYLE_PALETTE['noir-slate'];
  const effectiveAccent = accent || palette.accent;
  const monogram = (drama.title || drama.category || 'SV')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className="relative flex h-full w-full flex-col justify-between overflow-hidden p-3 sm:p-4"
      style={{
        background: `radial-gradient(circle at 70% 20%, ${effectiveAccent}33 0%, transparent 55%), linear-gradient(155deg, ${palette.from} 0%, ${palette.to} 100%)`,
      }}
    >
      {/* Subtle geometric cinema framing */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
        viewBox="0 0 240 320"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line x1="0" y1="72" x2="240" y2="72" stroke={effectiveAccent} strokeWidth="0.7" />
        <line x1="0" y1="248" x2="240" y2="248" stroke={effectiveAccent} strokeWidth="0.7" />
        <circle cx="190" cy="70" r="64" fill="none" stroke={effectiveAccent} strokeWidth="0.7" />
      </svg>

      <div className="relative z-10 flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.18em] text-white/60">
        <span className="truncate">{drama.category.replace(/-/g, ' ')}</span>
        {drama.year && <span className="font-mono-tabular shrink-0">{drama.year}</span>}
      </div>

      <div className="relative z-10 my-auto text-center">
        <span
          className="font-display text-4xl sm:text-5xl font-semibold tracking-wider opacity-85"
          style={{ color: effectiveAccent }}
        >
          {monogram || 'SV'}
        </span>
      </div>

      <div className="relative z-10">
        <div
          className="h-px w-8 mb-1.5"
          style={{ backgroundColor: `${effectiveAccent}88` }}
        />
        {drama.title && (
          <p className="font-display text-xs sm:text-sm font-semibold leading-tight text-[#F4F2ED] line-clamp-2">
            {drama.title}
          </p>
        )}
      </div>
    </div>
  );
}

export function DramaPosterCard({
  drama,
  onSelect,
  accentHex,
  compact = false,
  gridTile = false,
}: DramaPosterCardProps) {
  const hasImage = Boolean(drama.posterUrl);
  const titleText = drama.title?.trim() || '';
  const metaParts = [drama.year, drama.language ? drama.language.split('/')[0].trim() : null].filter(Boolean);

  if (gridTile) {
    return (
      <button
        type="button"
        onClick={() => onSelect(drama)}
        className="card-hover-lift group relative block w-full overflow-hidden rounded-lg border border-white/10 bg-[#0D0D12] text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/60"
        style={{
          ['--hover-accent' as string]: accentHex || '#D4AF37',
        }}
        aria-label={titleText ? `View ${titleText}` : `View ${drama.category} series`}
      >
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#0A0A0E]">
          {hasImage ? (
            <img
              src={drama.posterUrl}
              alt={titleText || `${drama.category} series poster`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
            />
          ) : (
            <GenreArtwork drama={drama} accent={accentHex || ''} />
          )}

          {/* Subtle bottom scrim only for legibility */}
          {hasImage && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-2 pb-2 pt-8">
              {titleText && (
                <p className="truncate text-[11px] sm:text-xs font-medium text-[#F4F2ED] leading-tight">
                  {titleText}
                </p>
              )}
              {metaParts.length > 0 && (
                <p className="truncate text-[10px] text-zinc-400 font-mono-tabular">
                  {metaParts.join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(drama)}
      className="card-hover-lift group flex w-full flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0C0C11] text-left cursor-pointer hover:border-white/25 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/60"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#08080B]">
        {hasImage ? (
          <img
            src={drama.posterUrl}
            alt={titleText || `${drama.category} series poster`}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <GenreArtwork drama={drama} accent={accentHex || ''} />
        )}
      </div>

      <div className={compact ? 'p-2.5' : 'p-3'}>
        <p className="truncate text-xs sm:text-sm font-semibold text-[#F4F2ED]">
          {titleText || 'Featured Poster'}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-zinc-400">
          {[drama.category.replace(/-/g, ' '), drama.year].filter(Boolean).join(' · ')}
        </p>
      </div>
    </button>
  );
}
