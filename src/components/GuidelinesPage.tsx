import { useEffect, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import type { GuidelinesContent, RouteKey } from '../types';

interface GuidelinesPageProps {
  onNavigate: (target: RouteKey) => void;
}

export function GuidelinesPage({ onNavigate }: GuidelinesPageProps) {
  const [lang, setLang] = useState<'urdu' | 'english'>('urdu');
  const [content, setContent] = useState<GuidelinesContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getGuidelines()
      .then((res) => {
        if (!active) return;
        setContent(res.guidelines);
        const firstFaq = res.guidelines.urdu.faqs[0]?.id || res.guidelines.english.faqs[0]?.id || null;
        setOpenFaqId(firstFaq);
      })
      .catch(() => {
        // leave empty state
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isUrdu = lang === 'urdu';
  const active = content ? (isUrdu ? content.urdu : content.english) : null;

  return (
    <div className="min-h-screen bg-[#060608] text-[#F4F2ED] glow-gold">
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        {/* Header */}
        <div className="border-b border-white/10 pb-7">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            SERIESVERSE GUIDELINES
          </p>
          <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1
                className={`text-3xl sm:text-4xl font-semibold text-[#F4F2ED] ${
                  isUrdu ? 'font-urdu text-right' : 'font-display'
                }`}
                dir={isUrdu ? 'rtl' : 'ltr'}
              >
                {active?.title || 'SERIESVERSE GUIDELINES'}
              </h1>
              {active?.subtitle && (
                <p
                  dir={isUrdu ? 'rtl' : 'ltr'}
                  className={`mt-2 max-w-2xl text-sm text-zinc-300 ${isUrdu ? 'font-urdu text-right' : ''}`}
                >
                  {active.subtitle}
                </p>
              )}
            </div>

            {/* Bilingual Toggle */}
            <div
              className="inline-flex rounded-lg border border-white/15 bg-[#0E0E14] p-1 shrink-0 self-start"
              role="tablist"
              aria-label="Guidelines language"
            >
              <button
                type="button"
                role="tab"
                aria-selected={isUrdu}
                onClick={() => setLang('urdu')}
                className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer font-urdu ${
                  isUrdu ? 'bg-[#D4AF37] text-[#060608]' : 'text-zinc-300 hover:text-white'
                }`}
              >
                اردو
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={!isUrdu}
                onClick={() => setLang('english')}
                className={`rounded-md px-4 py-1.5 text-xs font-semibold tracking-wide transition-colors cursor-pointer ${
                  !isUrdu ? 'bg-[#D4AF37] text-[#060608]' : 'text-zinc-300 hover:text-white'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-zinc-500">Loading guidelines...</div>
        ) : !active ? (
          <div className="py-16 text-center text-sm text-zinc-400">
            Guidelines are currently unavailable. Please try again shortly.
          </div>
        ) : (
          <div dir={isUrdu ? 'rtl' : 'ltr'} className={`mt-7 space-y-6 ${isUrdu ? 'font-urdu text-right' : ''}`}>
            {active.notice && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-xs sm:text-sm text-amber-100">
                <AlertCircle className="mt-1 h-4 w-4 shrink-0 text-amber-300" />
                <p>{active.notice}</p>
              </div>
            )}

            {/* Sections A–F */}
            <div className="space-y-4">
              {active.sections.map((section) => (
                <article
                  key={section.id}
                  className="rounded-xl border border-white/10 bg-[#0B0B10] p-5 sm:p-6"
                >
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono-tabular text-xs font-bold text-[#D4AF37] shrink-0">
                      {section.code}.
                    </span>
                    <h2 className={`text-lg sm:text-xl font-semibold text-[#F4F2ED] ${isUrdu ? 'font-urdu' : 'font-display'}`}>
                      {section.title}
                    </h2>
                  </div>
                  {section.body && (
                    <p className="mt-2.5 text-sm leading-relaxed text-zinc-300">{section.body}</p>
                  )}
                  {section.bullets.length > 0 && (
                    <ul className={`mt-3 space-y-2 text-sm text-zinc-300 list-disc ${isUrdu ? 'pr-5' : 'pl-5'}`}>
                      {section.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>

            {/* Section G: FAQs */}
            {active.faqs.length > 0 && (
              <section className="pt-4">
                <h2 className={`mb-4 text-2xl font-semibold text-[#F4F2ED] ${isUrdu ? 'font-urdu' : 'font-display'}`}>
                  {isUrdu ? 'G. اکثر پوچھے گئے سوالات (FAQs)' : 'G. Frequently Asked Questions'}
                </h2>
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0B0B10] overflow-hidden">
                  {active.faqs.map((faq) => {
                    const isOpen = openFaqId === faq.id;
                    return (
                      <div key={faq.id}>
                        <button
                          type="button"
                          onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                          className={`flex w-full items-center justify-between gap-4 px-5 py-4 text-sm font-medium text-[#F4F2ED] hover:bg-white/[0.03] transition-colors cursor-pointer ${
                            isUrdu ? 'text-right' : 'text-left'
                          }`}
                        >
                          <span>{faq.question}</span>
                          {isOpen ? (
                            <ChevronUp className="h-4 w-4 text-[#D4AF37] shrink-0" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-zinc-400 shrink-0" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-5 pb-4 text-sm leading-relaxed text-zinc-300">
                            {faq.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <div className="pt-4 flex justify-center" dir="ltr">
              <button
                type="button"
                onClick={() => onNavigate('watch-earn')}
                className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-6 py-2.5 text-xs sm:text-sm font-semibold text-[#060608] hover:bg-[#E5C158] cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                Go to Watch &amp; Earn
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
