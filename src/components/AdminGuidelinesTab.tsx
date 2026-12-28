import { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { GuidelineFaq, GuidelineSection, GuidelinesContent } from '../types';

interface AdminGuidelinesTabProps {
  onNotice: (type: 'success' | 'error', text: string) => void;
}

export function AdminGuidelinesTab({ onNotice }: AdminGuidelinesTabProps) {
  const [content, setContent] = useState<GuidelinesContent | null>(null);
  const [lang, setLang] = useState<'urdu' | 'english'>('urdu');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .getAdminGuidelines()
      .then((res) => setContent(res.guidelines))
      .catch((err) => onNotice('error', err instanceof Error ? err.message : 'Failed to load guidelines.'));
  }, [onNotice]);

  if (!content) {
    return <div className="py-12 text-center text-xs text-zinc-500">Loading bilingual guidelines editor...</div>;
  }

  const active = content[lang];
  const isUrdu = lang === 'urdu';

  const updateActive = (patch: Partial<typeof active>) => {
    setContent({
      ...content,
      [lang]: { ...active, ...patch },
    });
  };

  const updateSection = (idx: number, patch: Partial<GuidelineSection>) => {
    const next = [...active.sections];
    next[idx] = { ...next[idx], ...patch };
    updateActive({ sections: next });
  };

  const addSection = () => {
    const nextCode = String.fromCharCode(65 + active.sections.length);
    updateActive({
      sections: [
        ...active.sections,
        { id: `sec-${Date.now()}`, code: nextCode, title: '', body: '', bullets: [] },
      ],
    });
  };

  const removeSection = (idx: number) => {
    updateActive({ sections: active.sections.filter((_, i) => i !== idx) });
  };

  const updateFaq = (idx: number, patch: Partial<GuidelineFaq>) => {
    const next = [...active.faqs];
    next[idx] = { ...next[idx], ...patch };
    updateActive({ faqs: next });
  };

  const addFaq = () => {
    updateActive({
      faqs: [...active.faqs, { id: `faq-${Date.now()}`, question: '', answer: '' }],
    });
  };

  const removeFaq = (idx: number) => {
    updateActive({ faqs: active.faqs.filter((_, i) => i !== idx) });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.updateAdminGuidelines(content);
      setContent(res.guidelines);
      onNotice('success', 'Saved Urdu & English guidelines live on SERIESVERSE.');
    } catch (err) {
      onNotice('error', err instanceof Error ? err.message : 'Unable to save guidelines.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
            Bilingual Content Editor
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold text-[#F4F2ED]">
            Guidelines (Urdu / English)
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Edit both languages directly without modifying source code. Published changes update /guidelines immediately.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-white/15 bg-[#060608] p-1">
            <button
              type="button"
              onClick={() => setLang('urdu')}
              className={`rounded px-3 py-1.5 text-xs font-semibold cursor-pointer font-urdu ${
                isUrdu ? 'bg-[#D4AF37] text-[#060608]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              اردو
            </button>
            <button
              type="button"
              onClick={() => setLang('english')}
              className={`rounded px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                !isUrdu ? 'bg-[#D4AF37] text-[#060608]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              English
            </button>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#060608] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Both Languages'}
          </button>
        </div>
      </div>

      <div dir={isUrdu ? 'rtl' : 'ltr'} className={`space-y-5 ${isUrdu ? 'font-urdu' : ''}`}>
        {/* Page Header Fields */}
        <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5 space-y-3">
          <div>
            <label className="block text-xs text-zinc-400">Page Title</label>
            <input
              type="text"
              value={active.title}
              onChange={(e) => updateActive({ title: e.target.value })}
              className="mt-1 h-10 w-full rounded border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400">Subtitle</label>
            <input
              type="text"
              value={active.subtitle}
              onChange={(e) => updateActive({ subtitle: e.target.value })}
              className="mt-1 h-10 w-full rounded border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400">Top Important Notice</label>
            <textarea
              rows={2}
              value={active.notice}
              onChange={(e) => updateActive({ notice: e.target.value })}
              className="mt-1 w-full rounded border border-white/10 bg-[#060608] p-2.5 text-sm focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {/* Sections */}
        <div className="space-y-3">
          <div className="flex items-center justify-between" dir="ltr">
            <h2 className="font-display text-xl font-semibold text-[#F4F2ED]">
              Sections ({active.sections.length})
            </h2>
            <button
              type="button"
              onClick={addSection}
              className="inline-flex items-center gap-1 rounded border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:border-[#D4AF37]/50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Section
            </button>
          </div>

          {active.sections.map((sec, idx) => (
            <div key={sec.id} className="rounded-xl border border-white/10 bg-[#0B0B0F] p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={sec.code}
                  onChange={(e) => updateSection(idx, { code: e.target.value })}
                  className="w-12 h-9 rounded border border-white/10 bg-[#060608] px-2 text-center font-mono-tabular text-xs"
                  dir="ltr"
                />
                <input
                  type="text"
                  value={sec.title}
                  onChange={(e) => updateSection(idx, { title: e.target.value })}
                  placeholder="Section heading"
                  className="flex-1 h-9 rounded border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeSection(idx)}
                  aria-label="Remove section"
                  className="rounded p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <textarea
                rows={2}
                value={sec.body}
                onChange={(e) => updateSection(idx, { body: e.target.value })}
                placeholder="Paragraph description"
                className="w-full rounded border border-white/10 bg-[#060608] p-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
              />
              <div>
                <label className="block text-[11px] text-zinc-500">Bullet Points (one per line)</label>
                <textarea
                  rows={3}
                  value={sec.bullets.join('\n')}
                  onChange={(e) =>
                    updateSection(idx, {
                      bullets: e.target.value.split('\n'),
                    })
                  }
                  className="mt-1 w-full rounded border border-white/10 bg-[#060608] p-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>

        {/* FAQs */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between" dir="ltr">
            <h2 className="font-display text-xl font-semibold text-[#F4F2ED]">
              FAQs ({active.faqs.length})
            </h2>
            <button
              type="button"
              onClick={addFaq}
              className="inline-flex items-center gap-1 rounded border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:border-[#D4AF37]/50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add FAQ
            </button>
          </div>

          {active.faqs.map((faq, idx) => (
            <div key={faq.id} className="rounded-xl border border-white/10 bg-[#0B0B0F] p-4 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={faq.question}
                  onChange={(e) => updateFaq(idx, { question: e.target.value })}
                  placeholder="Question"
                  className="flex-1 h-9 rounded border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeFaq(idx)}
                  aria-label="Remove FAQ"
                  className="rounded p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <textarea
                rows={2}
                value={faq.answer}
                onChange={(e) => updateFaq(idx, { answer: e.target.value })}
                placeholder="Answer"
                className="w-full rounded border border-white/10 bg-[#060608] p-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
