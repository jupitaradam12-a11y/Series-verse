import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { api } from '../lib/api';
import type { ChatMessage, ChatThread, PublicUser } from '../types';
import { AuthPanel } from './AuthPanel';

interface ChatPageProps {
  user: PublicUser | null;
  onUserUpdated: (user: PublicUser) => void;
}

export function ChatPage({ user, onUserUpdated }: ChatPageProps) {
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [dramaTitle, setDramaTitle] = useState('');
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadChat = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await api.getMyChat();
      setThread(res.thread);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !dramaTitle.trim()) return;
    setError('');
    setSending(true);
    try {
      const res = await api.sendChatMessage({
        text: text.trim(),
        dramaRequestTitle: dramaTitle.trim() || undefined,
      });
      setThread(res.thread);
      setMessages((prev) => [...prev, res.message]);
      setText('');
      setDramaTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#06040A] glow-chat">
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 border-b border-[#A855F7]/20 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.22em] uppercase text-[#C084FC]">
              Purple · Emerald Support Desk
            </p>
            <h1 className="font-display mt-2 text-4xl font-semibold text-[#F4F2ED] sm:text-5xl">
              Drama Request Chat
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              Request specific drama titles, ask about catalog updates, or receive direct replies from our team.
            </p>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => void loadChat()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 self-start rounded-md border border-[#10B981]/35 bg-[#10B981]/10 px-3.5 py-2 text-xs font-medium text-emerald-300 transition-colors hover:bg-[#10B981]/20 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        {!user ? (
          <div className="mt-12">
            <AuthPanel
              title="Sign In to Chat"
              subtitle="Sign in or create an account to send drama requests and receive replies directly from the administrator."
              accent="purple"
              onAuthenticated={onUserUpdated}
            />
          </div>
        ) : (
          <div className="mt-8 overflow-hidden rounded-xl border border-[#A855F7]/30 bg-[#0A0810]">
            {/* Thread meta header */}
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3 text-xs">
              <span className="text-zinc-300">
                Signed in as <strong className="font-medium text-[#F4F2ED]">{user.name}</strong>
              </span>
              {thread && (
                <span className="capitalize text-emerald-300">
                  Thread Status: {thread.status}
                </span>
              )}
            </div>

            {/* Messages area */}
            <div className="h-[400px] overflow-y-auto px-5 py-5 space-y-4">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <p className="font-display text-2xl text-zinc-200">Start a Conversation</p>
                  <p className="mt-2 max-w-sm text-xs leading-relaxed text-zinc-400">
                    Share the title of any horror, comedy, or romance drama you want added to Nocturne.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isAdmin = msg.senderRole === 'admin';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isAdmin ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-xl px-4 py-3 text-sm ${
                          isAdmin
                            ? 'border border-[#10B981]/35 bg-[#082018] text-emerald-50'
                            : 'border border-[#A855F7]/35 bg-[#1D102E] text-purple-50'
                        }`}
                      >
                        {msg.dramaRequestTitle && (
                          <p className="mb-1.5 text-[11px] font-semibold tracking-wider uppercase text-emerald-300">
                            Requested Title: {msg.dramaRequestTitle}
                          </p>
                        )}
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-zinc-500 font-mono-tabular">
                        <span>{isAdmin ? 'Admin' : 'You'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{new Date(msg.createdAt).toLocaleString()}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{msg.status}</span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="border-t border-white/[0.08] bg-[#07050B] p-4 space-y-3">
              {error && (
                <p role="alert" className="text-xs text-red-300">
                  {error}
                </p>
              )}
              <input
                type="text"
                value={dramaTitle}
                onChange={(e) => setDramaTitle(e.target.value)}
                placeholder="Optional: Drama title to request (e.g., Dhoop Kinare)"
                className="h-10 w-full rounded-md border border-[#10B981]/25 bg-black/60 px-3.5 text-xs text-[#F4F2ED] placeholder:text-zinc-500 focus:border-[#10B981] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Write your message..."
                  className="h-11 flex-1 rounded-md border border-[#A855F7]/30 bg-black/60 px-4 text-sm text-[#F4F2ED] placeholder:text-zinc-500 focus:border-[#A855F7] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || (!text.trim() && !dramaTitle.trim())}
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-gradient-to-r from-[#A855F7] to-[#10B981] px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Send className="h-4 w-4" />
                  Send
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
