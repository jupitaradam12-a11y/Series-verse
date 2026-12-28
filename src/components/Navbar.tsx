import { useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronRight,
  Home,
  Info,
  LogIn,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Search,
  Settings,
  Sparkles,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import type { CategoryItem, Drama, PublicUser, RouteKey } from '../types';

interface NavbarProps {
  route: RouteKey;
  activeCategorySlug: string | null;
  categories: CategoryItem[];
  allDramas: Drama[];
  onNavigate: (target: RouteKey, opts?: { slug?: string; categorySlug?: string; authMode?: 'login' | 'register' }) => void;
  onSelectDrama: (drama: Drama) => void;
  siteName: string;
  logoUrl?: string;
  announcementText?: string;
  user: PublicUser | null;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onLogout: () => void;
}

export function Navbar({
  route,
  activeCategorySlug,
  categories,
  allDramas,
  onNavigate,
  onSelectDrama,
  siteName,
  logoUrl,
  announcementText,
  user,
  onOpenAuth,
  onLogout,
}: NavbarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [searchOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (drawerOpen) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
  }, [drawerOpen]);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const searchResults = trimmedQuery
    ? allDramas
        .filter(
          (d) =>
            (d.title && d.title.toLowerCase().includes(trimmedQuery)) ||
            (d.language && d.language.toLowerCase().includes(trimmedQuery)) ||
            (d.category && d.category.toLowerCase().includes(trimmedQuery)) ||
            (d.description && d.description.toLowerCase().includes(trimmedQuery)),
        )
        .slice(0, 12)
    : [];

  const go = (target: RouteKey, opts?: { slug?: string; categorySlug?: string }) => {
    setDrawerOpen(false);
    setSearchOpen(false);
    setSearchQuery('');
    onNavigate(target, opts);
  };

  return (
    <>
      {announcementText && (
        <div className="w-full bg-[#121008] border-b border-[#D4AF37]/20 py-1.5 px-4 text-center text-[11px] font-medium tracking-wide text-[#E8CF87]">
          {announcementText}
        </div>
      )}

      <header className="sticky top-0 z-40 h-16 w-full border-b border-white/10 bg-[#060608]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Left: Brand Wordmark / Optional Custom Logo */}
          <button
            type="button"
            onClick={() => go('home')}
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap cursor-pointer focus:outline-none group"
            aria-label={siteName}
          >
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={siteName}
                className="h-7 w-7 rounded object-cover border border-[#D4AF37]/40"
              />
            ) : (
              <span className="h-2 w-2 rounded-full bg-[#D4AF37] shadow-[0_0_10px_rgba(212,175,55,0.75)] transition-transform group-hover:scale-110" />
            )}
            <span className="font-display text-xl sm:text-2xl font-semibold tracking-[0.14em] text-[#F4F2ED] uppercase">
              {siteName}
            </span>
          </button>

          {/* Right: Minimal Clean Controls */}
          <nav className="flex items-center gap-1.5 sm:gap-2.5 shrink-0" aria-label="Primary">
            <button
              type="button"
              onClick={() => go('home')}
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                route === 'home' ? 'text-[#F4F2ED]' : 'text-zinc-400 hover:text-[#F4F2ED]'
              }`}
            >
              <Home className="h-3.5 w-3.5" />
              Home
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen((prev) => !prev)}
              aria-label="Search series"
              aria-expanded={searchOpen}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                searchOpen
                  ? 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#F2D37A]'
                  : 'border-white/10 bg-[#0D0D12] text-zinc-300 hover:border-white/25 hover:text-white'
              }`}
            >
              {searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => go('watch-earn')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 sm:px-3.5 py-2 text-xs font-semibold tracking-wide whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                route === 'watch-earn' || route === 'membership'
                  ? 'bg-[#E5C158] text-[#060608]'
                  : 'bg-[#D4AF37] text-[#060608] hover:bg-[#E5C158]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>Watch &amp; Earn</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => go('membership')}
                className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0D0D12] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/30 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                title={user.email}
              >
                <User className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span>{user.name.split(' ')[0]}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-transparent px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/35 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Login</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0D0D12] px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#F4F2ED] hover:border-[#D4AF37]/50 hover:text-[#F2D37A] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Menu className="h-4 w-4" />
              <span className="hidden sm:inline">Menu</span>
            </button>
          </nav>
        </div>

        {/* Slide-down Live Search Overlay */}
        {searchOpen && (
          <div className="border-b border-white/15 bg-[#0A0A0F]/98 backdrop-blur-xl shadow-2xl">
            <div className="mx-auto max-w-4xl px-4 py-4 sm:px-6">
              <div className="relative flex items-center">
                <Search className="absolute left-3.5 h-4 w-4 text-zinc-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search series title, genre, or language..."
                  className="w-full rounded-lg border border-white/15 bg-[#12121A] py-2.5 pl-10 pr-10 text-sm text-[#F4F2ED] placeholder:text-zinc-500 focus:border-[#D4AF37]/60 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-3 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {trimmedQuery && (
                <div className="mt-3 max-h-[60vh] overflow-y-auto divide-y divide-white/10">
                  {searchResults.length === 0 ? (
                    <p className="py-6 text-center text-sm text-zinc-400">
                      No series matched &ldquo;{searchQuery}&rdquo;. Request it anytime in Chat / Support.
                    </p>
                  ) : (
                    searchResults.map((drama) => (
                      <button
                        key={drama.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          onSelectDrama(drama);
                        }}
                        className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-white/[0.04] px-2 rounded-md transition-colors cursor-pointer"
                      >
                        {drama.posterUrl ? (
                          <img
                            src={drama.posterUrl}
                            alt={drama.title || 'Series poster'}
                            className="h-12 w-9 shrink-0 rounded object-cover bg-zinc-900"
                          />
                        ) : (
                          <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded bg-zinc-900 text-[10px] font-mono-tabular text-zinc-500 border border-white/10">
                            TV
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[#F4F2ED]">
                            {drama.title || 'Featured Poster'}
                          </p>
                          <p className="truncate text-xs text-zinc-400">
                            {[drama.category.replace(/-/g, ' '), drama.language, drama.year]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-zinc-500 shrink-0" />
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Full Slide-Over OTT Menu Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Navigation Menu">
          <div
            className="drawer-backdrop fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="drawer-panel relative z-10 flex h-full w-full max-w-sm flex-col border-l border-white/10 bg-[#0A0A0F] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-5 shrink-0">
              <span className="font-display text-lg font-semibold tracking-[0.14em] text-[#D4AF37] uppercase">
                {siteName} Menu
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-white/30 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
              {/* Primary Entry */}
              <div>
                <button
                  type="button"
                  onClick={() => go('home')}
                  className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                    route === 'home'
                      ? 'bg-white/10 text-[#F4F2ED]'
                      : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Home className="h-4 w-4 text-[#D4AF37]" />
                    Home
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-500" />
                </button>
              </div>

              {/* Dynamic Categories Section */}
              <div className="border-t border-white/10 pt-4">
                <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                  Browse Categories
                </p>
                <div className="space-y-0.5">
                  {categories.map((cat) => {
                    const active = route === 'category' && activeCategorySlug === cat.slug;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => go('category', { categorySlug: cat.slug })}
                        className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm transition-colors cursor-pointer ${
                          active
                            ? 'bg-white/10 font-semibold text-white'
                            : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: cat.accentHex }}
                          />
                          <span className="truncate">{cat.name}</span>
                        </span>
                        <span className="font-mono-tabular text-[11px] text-zinc-500 ml-2 shrink-0">
                          {cat.count ?? 0}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Membership & Support */}
              <div className="border-t border-white/10 pt-4 space-y-0.5">
                <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                  Membership &amp; Platform
                </p>
                <button
                  type="button"
                  onClick={() => go('watch-earn')}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors cursor-pointer ${
                    route === 'watch-earn' ? 'bg-[#D4AF37]/15 text-[#F2D37A] font-semibold' : 'text-[#E8CF87] hover:bg-white/[0.05]'
                  }`}
                >
                  <Sparkles className="h-4 w-4 text-[#D4AF37]" />
                  Watch &amp; Earn
                </button>
                <button
                  type="button"
                  onClick={() => go('membership')}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors cursor-pointer ${
                    route === 'membership' ? 'bg-white/10 text-white font-semibold' : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <Award className="h-4 w-4 text-zinc-400" />
                  Membership
                </button>
                <button
                  type="button"
                  onClick={() => go('guidelines')}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors cursor-pointer ${
                    route === 'guidelines' ? 'bg-white/10 text-white font-semibold' : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <BookOpen className="h-4 w-4 text-zinc-400" />
                  Website Guidelines (اردو / EN)
                </button>
                <button
                  type="button"
                  onClick={() => go('about')}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors cursor-pointer ${
                    route === 'about' ? 'bg-white/10 text-white font-semibold' : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <Info className="h-4 w-4 text-zinc-400" />
                  About {siteName}
                </button>
                <button
                  type="button"
                  onClick={() => go('contact')}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors cursor-pointer ${
                    route === 'contact' ? 'bg-white/10 text-white font-semibold' : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <Mail className="h-4 w-4 text-zinc-400" />
                  Contact Us
                </button>
                <button
                  type="button"
                  onClick={() => go('chat')}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors cursor-pointer ${
                    route === 'chat' ? 'bg-white/10 text-white font-semibold' : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <MessageSquare className="h-4 w-4 text-emerald-400" />
                  Chat / Support
                </button>
              </div>

              {/* Account Actions */}
              <div className="border-t border-white/10 pt-4 space-y-2">
                <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                  Account
                </p>
                {user ? (
                  <div className="space-y-1.5 px-3">
                    <div className="rounded-md border border-white/10 bg-[#12121A] p-3">
                      <p className="text-sm font-semibold text-[#F4F2ED] truncate">{user.name}</p>
                      <p className="text-xs text-zinc-400 truncate">{user.email}</p>
                      <p className="mt-1 text-[11px] uppercase tracking-wider text-[#D4AF37]">
                        {user.isActiveMember ? `${user.membershipTier} Plan Active` : 'Free Member'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onLogout();
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-md border border-white/15 py-2 text-xs font-medium text-zinc-300 hover:border-red-400/50 hover:text-red-300 cursor-pointer transition-colors"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onOpenAuth('login');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/15 py-2 text-xs font-semibold text-zinc-200 hover:border-white/35 hover:text-white cursor-pointer"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Login
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onOpenAuth('register');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#D4AF37] py-2 text-xs font-semibold text-[#060608] hover:bg-[#E5C158] cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Sign Up
                    </button>
                  </div>
                )}

                <div className="pt-2 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => go('admin')}
                    className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-xs text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300 cursor-pointer transition-colors"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Admin Console
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
