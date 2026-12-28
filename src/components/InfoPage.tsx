import { ExternalLink, Mail, MessageCircle, MessageSquare, Phone, Send, Sparkles } from 'lucide-react';
import type { RouteKey, SiteSettings, SocialLinks } from '../types';

interface InfoPageProps {
  mode: 'about' | 'contact';
  settings: SiteSettings;
  socialLinks: SocialLinks;
  onNavigate: (target: RouteKey) => void;
}

export function InfoPage({ mode, settings, socialLinks, onNavigate }: InfoPageProps) {
  if (mode === 'about') {
    return (
      <div className="min-h-screen bg-[#060608] text-[#F4F2ED] glow-gold">
        <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            {settings.tagline || 'Every Series, Every Story.'}
          </p>
          <h1 className="mt-2 font-display text-4xl font-semibold text-[#F4F2ED] sm:text-5xl">
            {settings.aboutTitle || `About ${settings.siteName}`}
          </h1>

          <div className="mt-6 space-y-5 rounded-xl border border-white/10 bg-[#0B0B10] p-6 sm:p-8 text-sm sm:text-base leading-relaxed text-zinc-300">
            {(settings.aboutText || '').split(/\n+/).filter(Boolean).map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-white/10 bg-[#0B0B10] p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D4AF37]">Discovery First</p>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                Fast, compact poster galleries across global genres—browse freely with zero login required.
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#0B0B10] p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D4AF37]">Honest Memberships</p>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                Free Golden (3 months, 15 verified ads) and Diamond (6 months, 25 verified ads) with server-verified callbacks.
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#0B0B10] p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D4AF37]">Direct Requests</p>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                Message the administrator inside Chat / Support anytime to request new dramas or web series.
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('watch-earn')}
              className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#060608] hover:bg-[#E5C158] cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              Watch &amp; Earn
            </button>
            <button
              type="button"
              onClick={() => onNavigate('guidelines')}
              className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.04] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#F4F2ED] hover:border-white/35 cursor-pointer"
            >
              Read Guidelines (اردو / EN)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060608] text-[#F4F2ED] glow-chat">
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-400">
          Support &amp; Inquiries
        </p>
        <h1 className="mt-2 font-display text-4xl font-semibold text-[#F4F2ED] sm:text-5xl">
          Contact Us
        </h1>
        {settings.contactNote && (
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300">
            {settings.contactNote}
          </p>
        )}

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {settings.contactEmail && (
            <div className="rounded-xl border border-white/10 bg-[#0B0B10] p-5">
              <Mail className="h-5 w-5 text-[#D4AF37]" />
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
                Email
              </p>
              <a
                href={`mailto:${settings.contactEmail}`}
                className="mt-1 block text-sm font-medium text-[#F4F2ED] hover:text-[#D4AF37] break-all"
              >
                {settings.contactEmail}
              </a>
            </div>
          )}

          {settings.contactPhone && (
            <div className="rounded-xl border border-white/10 bg-[#0B0B10] p-5">
              <Phone className="h-5 w-5 text-emerald-400" />
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
                Phone
              </p>
              <p className="mt-1 font-mono-tabular text-sm font-medium text-[#F4F2ED]">
                {settings.contactPhone}
              </p>
            </div>
          )}

          {settings.contactWhatsApp && (
            <a
              href={settings.contactWhatsApp}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-5 hover:border-emerald-400/60 transition-colors"
            >
              <MessageCircle className="h-5 w-5 text-emerald-400" />
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">
                Contact WhatsApp
              </p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-[#F4F2ED]">
                Open WhatsApp <ExternalLink className="h-3.5 w-3.5" />
              </p>
            </a>
          )}

          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="rounded-xl border border-purple-500/30 bg-purple-950/15 p-5 text-left hover:border-purple-400/60 transition-colors cursor-pointer"
          >
            <MessageSquare className="h-5 w-5 text-purple-300" />
            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-purple-300">
              Direct Chat / Support
            </p>
            <p className="mt-1 text-sm font-medium text-[#F4F2ED]">
              Message admin or request a series →
            </p>
          </button>
        </div>

        {(socialLinks.whatsappEnabled || socialLinks.telegramEnabled) && (
          <div className="mt-8 rounded-xl border border-white/10 bg-[#0B0B10] p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
              Public Community Channels
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {socialLinks.whatsappEnabled && socialLinks.whatsappUrl && (
                <a
                  href={socialLinks.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-950/25 px-4 py-2 text-xs font-semibold text-emerald-300 hover:border-emerald-400/60"
                >
                  <MessageCircle className="h-4 w-4" />
                  Public WhatsApp
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {socialLinks.telegramEnabled && socialLinks.telegramUrl && (
                <a
                  href={socialLinks.telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-md border border-sky-500/35 bg-sky-950/25 px-4 py-2 text-xs font-semibold text-sky-300 hover:border-sky-400/60"
                >
                  <Send className="h-4 w-4" />
                  Public Telegram
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
