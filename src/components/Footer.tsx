import { ExternalLink, MessageCircle, Send } from 'lucide-react';
import type { CategoryItem, RouteKey, SiteSettings, SocialLinks } from '../types';

interface FooterProps {
  settings: SiteSettings;
  socialLinks: SocialLinks;
  categories: CategoryItem[];
  onNavigate: (target: RouteKey, opts?: { slug?: string; categorySlug?: string }) => void;
}

export function Footer({ settings, socialLinks, categories, onNavigate }: FooterProps) {
  const topCategories = categories.slice(0, 6);

  return (
    <footer className="border-t border-white/10 bg-[#050507] text-zinc-400">
      <div className="mx-auto max-w-[1600px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="font-display text-2xl font-semibold tracking-[0.14em] text-[#F4F2ED] uppercase cursor-pointer"
            >
              {settings.siteName}
            </button>
            <p className="text-xs leading-relaxed text-zinc-400 max-w-xs">
              {settings.tagline || 'Every Series, Every Story.'} Curated dark web series discovery across global genres.
            </p>
          </div>

          {/* Categories */}
          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              Top Categories
            </p>
            <ul className="space-y-1.5 text-xs">
              {topCategories.map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate('category', { categorySlug: cat.slug })}
                    className="hover:text-[#F4F2ED] transition-colors cursor-pointer"
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Platform */}
          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              Platform
            </p>
            <ul className="space-y-1.5 text-xs">
              <li>
                <button type="button" onClick={() => onNavigate('watch-earn')} className="text-[#D4AF37] hover:text-[#E5C158] cursor-pointer">
                  Watch &amp; Earn
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('membership')} className="hover:text-[#F4F2ED] cursor-pointer">
                  Membership Plans
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('guidelines')} className="hover:text-[#F4F2ED] cursor-pointer">
                  Guidelines (اردو / EN)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('about')} className="hover:text-[#F4F2ED] cursor-pointer">
                  About {settings.siteName}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('contact')} className="hover:text-[#F4F2ED] cursor-pointer">
                  Contact Us
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('chat')} className="hover:text-[#F4F2ED] cursor-pointer">
                  Chat / Support
                </button>
              </li>
            </ul>
          </div>

          {/* Community */}
          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              Community
            </p>
            <div className="space-y-2">
              {socialLinks.whatsappEnabled && socialLinks.whatsappUrl && (
                <a
                  href={socialLinks.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-between rounded-md border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-xs font-medium text-emerald-300 hover:border-emerald-400/60"
                >
                  <span className="flex items-center gap-2">
                    <MessageCircle className="h-3.5 w-3.5" />
                    Public WhatsApp Channel
                  </span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {socialLinks.telegramEnabled && socialLinks.telegramUrl && (
                <a
                  href={socialLinks.telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-between rounded-md border border-sky-500/30 bg-sky-950/20 px-3 py-2 text-xs font-medium text-sky-300 hover:border-sky-400/60"
                >
                  <span className="flex items-center gap-2">
                    <Send className="h-3.5 w-3.5" />
                    Public Telegram Channel
                  </span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {!socialLinks.whatsappEnabled && !socialLinks.telegramEnabled && (
                <p className="text-xs text-zinc-500">
                  Use Chat / Support inside the Menu drawer to reach the administrator.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-5 text-[11px] text-zinc-500 sm:flex-row">
          <p>© {new Date().getFullYear()} {settings.siteName}. All rights reserved.</p>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
          >
            Admin Console
          </button>
        </div>
      </div>
    </footer>
  );
}
