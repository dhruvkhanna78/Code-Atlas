import { useState, type FormEvent } from 'react';
import type { AskLanguage, AskResponse } from '@code-atlas/shared';
import { api, ApiClientError } from '../api/client.ts';
import { CitationList } from './CitationList.tsx';

interface AskPanelProps {
  repoId: string | null;
}

export function AskPanel({ repoId }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [language, setLanguage] = useState<AskLanguage | 'auto'>('auto');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<AskResponse | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!repoId || !question.trim() || loading) return;

    setLoading(true);
    setError(null);
    try {
      const res = await api.ask(repoId, {
        question: question.trim(),
        language: language === 'auto' ? undefined : language,
      });
      setResponse(res);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(`${err.code}: ${err.message}`);
      } else {
        setError(err instanceof Error ? err.message : 'Q&A request failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={3}
          placeholder="Ask in English, हिंदी, or Hinglish (e.g., 'ye repo kaise kaam karta hai?')"
          className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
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
          <button
            type="submit"
            disabled={!repoId || !question.trim() || loading}
            className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Thinking…' : 'Ask'}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-amber-800 bg-amber-950/50 p-2.5 text-xs text-amber-200">
          {error}
        </div>
      )}

      {response && (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>Language: {response.language}</span>
              <span>
                {response.retrievedChunkCount} chunks · {response.model}
              </span>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
              {response.answer}
            </p>
          </div>
          <CitationList
            citations={response.citations}
            invalidCitationCount={response.invalidCitationCount}
          />
        </div>
      )}
    </div>
  );
}
