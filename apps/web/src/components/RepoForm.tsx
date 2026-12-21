import { useState, type FormEvent } from 'react';

interface RepoFormProps {
  loading: boolean;
  hasRepo: boolean;
  onSubmit: (url: string) => void;
  onClear: () => void;
}

export function RepoForm({ loading, hasRepo, onSubmit, onClear }: RepoFormProps) {
  const [url, setUrl] = useState('https://github.com/jonschlinkert/is-odd');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim() || loading) return;
    onSubmit(url.trim());
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
      <input
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://github.com/owner/repo"
        aria-label="Public GitHub repository URL"
        className="flex-1 min-w-[280px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
      />
      <button
        type="submit"
        disabled={loading || !url.trim()}
        className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? 'Analyzing…' : 'Ingest Repository'}
      </button>
      {hasRepo && (
        <button
          type="button"
          onClick={onClear}
          className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
        >
          Clear
        </button>
      )}
    </form>
  );
}
