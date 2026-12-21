import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type {
  AskHistoryItem,
  AskLanguage,
  AskResponse,
} from '@code-atlas/shared';
import { api, ApiClientError } from '../api/client.ts';
import { CitationList } from './CitationList.tsx';

interface AskPanelProps {
  repoId: string | null;
}

type ChatMessage =
  | { id: string; role: 'user'; text: string; language: AskLanguage | 'auto' }
  | { id: string; role: 'assistant'; response: AskResponse }
  | { id: string; role: 'error'; text: string };

let seq = 0;
function makeId(): string {
  seq += 1;
  return `m-${Date.now()}-${seq}`;
}

function buildHistoryPayload(messages: ChatMessage[]): AskHistoryItem[] {
  const items: AskHistoryItem[] = [];
  for (const m of messages.slice(-6)) {
    if (m.role === 'user') {
      items.push({ role: 'user', content: m.text });
    } else if (m.role === 'assistant') {
      items.push({
        role: 'assistant',
        content: m.response.answer,
        citedFiles: m.response.citations.map((c) => c.filePath),
      });
    }
  }
  return items;
}

export function AskPanel({ repoId }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [language, setLanguage] = useState<AskLanguage | 'auto'>('auto');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setQuestion('');
    setLoading(false);
  }, [repoId]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!repoId || !trimmed || loading) return;

    const historyPayload = buildHistoryPayload(messages);

    setMessages((prev) => [
      ...prev,
      { id: makeId(), role: 'user', text: trimmed, language },
    ]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await api.ask(repoId, {
        question: trimmed,
        language: language === 'auto' ? undefined : language,
        history: historyPayload,
      });
      setMessages((prev) => [
        ...prev,
        { id: makeId(), role: 'assistant', response: res },
      ]);
    } catch (err) {
      const text =
        err instanceof ApiClientError
          ? `${err.code}: ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Q&A request failed.';
      setMessages((prev) => [...prev, { id: makeId(), role: 'error', text }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (repoId && question.trim() && !loading) {
        e.currentTarget.form?.requestSubmit();
      }
    }
  };

  const handleClearChat = () => {
    if (loading) return;
    setMessages([]);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div
        ref={listRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1"
      >
        {messages.length === 0 && !loading && (
          <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
            Poocho kuch bhi — English, हिंदी, ya Hinglish mein.
            <br />
            Follow-up questions bhi pooch sakte ho.
          </div>
        )}

        {messages.map((m) => {
          if (m.role === 'user') {
            return (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-lg rounded-br-sm border border-sky-800 bg-sky-950/60 px-3 py-2 text-sm text-sky-50">
                  <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                </div>
              </div>
            );
          }

          if (m.role === 'error') {
            return (
              <div
                key={m.id}
                className="rounded-lg border border-amber-800 bg-amber-950/50 p-2.5 text-xs text-amber-200"
              >
                {m.text}
              </div>
            );
          }

          const r = m.response;
          return (
            <div key={m.id} className="space-y-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Language: {r.language}</span>
                  <span>
                    {r.retrievedChunkCount} chunks · {r.model}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                  {r.answer}
                </p>
              </div>
              <CitationList
                citations={r.citations}
                invalidCitationCount={r.invalidCitationCount}
              />
            </div>
          );
        })}

        {loading && (
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400">
            Thinking…
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5 border-t border-slate-800 pt-3">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          placeholder="Ask in English, हिंदी, or Hinglish… (Enter to send, Shift+Enter for newline)"
          className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as AskLanguage | 'auto')}
              aria-label="Response language"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="auto">Auto-detect language</option>
              <option value="en">English</option>
              <option value="hi">Hindi (हिंदी)</option>
              <option value="hinglish">Hinglish</option>
            </select>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                disabled={loading}
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-500 hover:text-slate-100 disabled:opacity-40"
              >
                Clear
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={!repoId || !question.trim() || loading}
            className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Thinking…' : 'Ask'}
          </button>
        </div>
      </form>
    </div>
  );
}