import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api, setUserToken } from './lib/api';
import type {
  CategoryItem,
  Drama,
  MembershipProviderStatus,
  PublicUser,
  RouteKey,
  SiteSettings,
  SocialLinks,
} from './types';
import { AuthPanel } from './components/AuthPanel';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { Navbar } from './components/Navbar';

// Code-split secondary routes for faster initial load on mobile & Cloudflare Pages
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const CategoryPage = lazy(() =>
  import('./components/CategoryPage').then((m) => ({ default: m.CategoryPage })),
);
const ChatPage = lazy(() =>
  import('./components/ChatPage').then((m) => ({ default: m.ChatPage })),
);
const DramaDetailPage = lazy(() =>
  import('./components/DramaDetailPage').then((m) => ({ default: m.DramaDetailPage })),
);
const GuidelinesPage = lazy(() =>
  import('./components/GuidelinesPage').then((m) => ({ default: m.GuidelinesPage })),
);
const InfoPage = lazy(() =>
  import('./components/InfoPage').then((m) => ({ default: m.InfoPage })),
);
const MembershipPage = lazy(() =>
  import('./components/MembershipPage').then((m) => ({ default: m.MembershipPage })),
);

const DEFAULT_SETTINGS: SiteSettings = {
  siteName: 'SERIESVERSE',
  tagline: 'Every Series, Every Story.',
  logoUrl: '',
  heroTitle: 'Citadel of Gold',
  heroSubtitle:
    'Explore curated global web series across 13 genres—with free Golden (3 months) & Diamond (6 months) memberships earned through verified rewarded ads.',
  featuredHeroDramaId: null,
  announcementText: '',
  homeInitialPosters: 50,
  showTrendingRow: true,
  showRecentRow: true,
  showPopularRow: false,
  showLatestRow: false,
  aboutTitle: 'About SERIESVERSE',
  aboutText:
    'SERIESVERSE is a cinematic dark-themed web series discovery platform built for fast browsing across mobile and desktop.',
  contactEmail: 'support@seriesverse.local',
  contactPhone: '',
  contactWhatsApp: '',
  contactNote:
    'For missing series requests or membership questions, sign in and message us directly inside Chat / Support.',
  updatedAt: '',
};

const DEFAULT_SOCIAL: SocialLinks = {
  whatsappUrl: '',
  whatsappEnabled: false,
  telegramUrl: '',
  telegramEnabled: false,
  updatedAt: '',
};

interface ParsedRoute {
  route: RouteKey;
  dramaSlug: string | null;
  categorySlug: string | null;
}

function parseRouteFromPath(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return { route: 'home', dramaSlug: null, categorySlug: null };
  if (clean === '/watch-earn') return { route: 'watch-earn', dramaSlug: null, categorySlug: null };
  if (clean === '/membership') return { route: 'membership', dramaSlug: null, categorySlug: null };
  if (clean === '/guidelines') return { route: 'guidelines', dramaSlug: null, categorySlug: null };
  if (clean === '/about') return { route: 'about', dramaSlug: null, categorySlug: null };
  if (clean === '/contact') return { route: 'contact', dramaSlug: null, categorySlug: null };
  if (clean === '/chat') return { route: 'chat', dramaSlug: null, categorySlug: null };
  if (clean === '/admin') return { route: 'admin', dramaSlug: null, categorySlug: null };
  if (clean === '/love-stories') return { route: 'category', dramaSlug: null, categorySlug: 'romance' };
  if (clean.startsWith('/series/')) {
    return { route: 'drama', dramaSlug: decodeURIComponent(clean.slice(8)), categorySlug: null };
  }
  if (clean.startsWith('/drama/')) {
    return { route: 'drama', dramaSlug: decodeURIComponent(clean.slice(7)), categorySlug: null };
  }
  // Treat any single-segment path as a dynamic category slug (e.g. /horror, /turkish-series)
  const segment = clean.slice(1);
  if (segment && !segment.includes('/')) {
    return { route: 'category', dramaSlug: null, categorySlug: decodeURIComponent(segment).toLowerCase() };
  }
  return { route: 'home', dramaSlug: null, categorySlug: null };
}

function pathForRoute(
  route: RouteKey,
  opts?: { slug?: string | null; categorySlug?: string | null },
): string {
  if (route === 'drama' && opts?.slug) return `/series/${encodeURIComponent(opts.slug)}`;
  if (route === 'category' && opts?.categorySlug) return `/${encodeURIComponent(opts.categorySlug)}`;
  if (route === 'home') return '/';
  return `/${route}`;
}

export default function App() {
  const initial = parseRouteFromPath(window.location.pathname);
  const [route, setRoute] = useState<RouteKey>(initial.route);
  const [dramaSlug, setDramaSlug] = useState<string | null>(initial.dramaSlug);
  const [categorySlug, setCategorySlug] = useState<string | null>(initial.categorySlug);

  const [dramas, setDramas] = useState<Drama[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [selectedDrama, setSelectedDrama] = useState<Drama | null>(null);
  const [relatedDramas, setRelatedDramas] = useState<Drama[]>([]);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [socialLinks, setSocialLinks] = useState<SocialLinks>(DEFAULT_SOCIAL);
  const [providerStatus, setProviderStatus] = useState<MembershipProviderStatus | null>(null);

  const [user, setUser] = useState<PublicUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(true);

  const loadCatalog = useCallback(async () => {
    try {
      const [dramasRes, publicRes] = await Promise.all([api.getDramas(), api.getPublicSettings()]);
      setDramas(dramasRes.dramas);
      setSettings(publicRes.settings);
      setSocialLinks(publicRes.socialLinks);
      setProviderStatus(publicRes.providerStatus);
      setCategories(publicRes.categories || []);
    } catch {
      // Keep existing state on transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    const onPop = () => {
      const parsed = parseRouteFromPath(window.location.pathname);
      setRoute(parsed.route);
      setDramaSlug(parsed.dramaSlug);
      setCategorySlug(parsed.categorySlug);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (route !== 'drama' || !dramaSlug) return;
    let active = true;
    api
      .getDramaDetail(dramaSlug)
      .then((res) => {
        if (!active) return;
        setSelectedDrama(res.drama);
        setRelatedDramas(res.related);
        document.title = res.drama.title
          ? `${res.drama.title} – ${settings.siteName}`
          : `${res.drama.category.toUpperCase()} Series – ${settings.siteName}`;
      })
      .catch(() => {
        if (!active) return;
        setSelectedDrama(null);
      });
    return () => {
      active = false;
    };
  }, [route, dramaSlug, settings.siteName]);

  const activeCategory = categorySlug
    ? categories.find((c) => c.slug === categorySlug) || null
    : null;

  useEffect(() => {
    const titles: Record<RouteKey, string> = {
      home: `${settings.siteName} – ${settings.tagline}`,
      category: activeCategory
        ? `${activeCategory.name} – ${settings.siteName}`
        : `${settings.siteName} – Categories`,
      'watch-earn': `Watch & Earn – ${settings.siteName}`,
      membership: `Membership Plans – ${settings.siteName}`,
      guidelines: `SERIESVERSE GUIDELINES (اردو / EN) – ${settings.siteName}`,
      about: `About – ${settings.siteName}`,
      contact: `Contact Us – ${settings.siteName}`,
      chat: `Chat / Support – ${settings.siteName}`,
      admin: `Admin Console – ${settings.siteName}`,
      drama: selectedDrama?.title
        ? `${selectedDrama.title} – ${settings.siteName}`
        : settings.siteName,
    };
    document.title = titles[route];
  }, [route, settings.siteName, settings.tagline, selectedDrama, activeCategory]);

  const navigate = useCallback(
    (
      next: RouteKey,
      opts?: { slug?: string; categorySlug?: string; authMode?: 'login' | 'register' },
    ) => {
      const targetPath = pathForRoute(next, {
        slug: opts?.slug ?? null,
        categorySlug: opts?.categorySlug ?? null,
      });
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      setRoute(next);
      setDramaSlug(opts?.slug ?? null);
      setCategorySlug(opts?.categorySlug ?? null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  const handleOpenAuth = useCallback((mode: 'login' | 'register') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const handleSelectDrama = useCallback(
    (drama: Drama) => {
      setSelectedDrama(drama);
      setRelatedDramas(
        dramas
          .filter(
            (d) =>
              d.id !== drama.id && (d.category === drama.category || d.placement === drama.placement),
          )
          .slice(0, 12),
      );
      navigate('drama', { slug: drama.slug });
    },
    [dramas, navigate],
  );

  const handleLogout = useCallback(async () => {
    try {
      await api.logout('user');
    } catch {
      // ignore
    }
    setUserToken(null);
    setUser(null);
  }, []);

  const routeFallback = (
    <div className="mx-auto max-w-7xl px-4 py-24 text-center text-sm text-zinc-500">
      Loading...
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#060608] text-[#F4F2ED]">
      {route !== 'admin' && (
        <Navbar
          route={route}
          activeCategorySlug={categorySlug}
          categories={categories}
          allDramas={dramas}
          siteName={settings.siteName}
          logoUrl={settings.logoUrl}
          announcementText={settings.announcementText}
          user={user}
          onNavigate={navigate}
          onSelectDrama={handleSelectDrama}
          onOpenAuth={handleOpenAuth}
          onLogout={() => void handleLogout()}
        />
      )}

      <main className="flex-1">
        {loading && dramas.length === 0 ? (
          <div className="mx-auto max-w-7xl px-4 py-24 text-center text-sm text-zinc-500">
            Loading {settings.siteName}...
          </div>
        ) : route === 'home' ? (
          <HomePage
            dramas={dramas}
            categories={categories}
            settings={settings}
            onSelectDrama={handleSelectDrama}
            onNavigate={navigate}
          />
        ) : (
          <Suspense fallback={routeFallback}>
            {route === 'category' && activeCategory ? (
              <CategoryPage
                category={activeCategory}
                dramas={dramas}
                onSelectDrama={handleSelectDrama}
                onNavigate={navigate}
              />
            ) : route === 'category' && !loading ? (
              <div className="mx-auto max-w-3xl px-4 py-24 text-center">
                <h1 className="font-display text-4xl text-[#F4F2ED]">Category Not Found</h1>
                <p className="mt-2 text-sm text-zinc-400">
                  This category may have been hidden or renamed.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="mt-6 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#060608] cursor-pointer"
                >
                  Return Home
                </button>
              </div>
            ) : route === 'category' ? (
              routeFallback
            ) : route === 'drama' && selectedDrama ? (
              <DramaDetailPage
                drama={selectedDrama}
                related={relatedDramas}
                categories={categories}
                onBack={(catSlug) =>
                  catSlug ? navigate('category', { categorySlug: catSlug }) : navigate('home')
                }
                onSelectDrama={handleSelectDrama}
                onNavigate={navigate}
              />
            ) : route === 'drama' ? (
              <div className="mx-auto max-w-3xl px-4 py-24 text-center">
                <h1 className="font-display text-4xl text-[#F4F2ED]">Series Not Found</h1>
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="mt-6 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#060608] cursor-pointer"
                >
                  Return Home
                </button>
              </div>
            ) : route === 'watch-earn' ? (
              <MembershipPage
                mode="watch-earn"
                user={user}
                providerStatus={providerStatus}
                onUserUpdated={setUser}
              />
            ) : route === 'membership' ? (
              <MembershipPage
                mode="membership"
                user={user}
                providerStatus={providerStatus}
                onUserUpdated={setUser}
              />
            ) : route === 'guidelines' ? (
              <GuidelinesPage onNavigate={navigate} />
            ) : route === 'about' ? (
              <InfoPage
                mode="about"
                settings={settings}
                socialLinks={socialLinks}
                onNavigate={navigate}
              />
            ) : route === 'contact' ? (
              <InfoPage
                mode="contact"
                settings={settings}
                socialLinks={socialLinks}
                onNavigate={navigate}
              />
            ) : route === 'chat' ? (
              <ChatPage user={user} onUserUpdated={setUser} />
            ) : (
              <AdminDashboard onCatalogChanged={loadCatalog} onExit={() => navigate('home')} />
            )}
          </Suspense>
        )}
      </main>

      {route !== 'admin' && (
        <Footer
          settings={settings}
          socialLinks={socialLinks}
          categories={categories}
          onNavigate={navigate}
        />
      )}

      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative w-full max-w-md">
            <button
              type="button"
              aria-label="Close sign in dialog"
              onClick={() => setAuthModalOpen(false)}
              className="absolute right-3 top-3 z-10 rounded-md p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <AuthPanel
              key={authModalMode}
              initialMode={authModalMode}
              onAuthenticated={(authedUser) => {
                setUser(authedUser);
                setAuthModalOpen(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
