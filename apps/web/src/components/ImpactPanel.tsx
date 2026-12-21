import { useState, type FormEvent } from 'react';
import type {
  ImpactResult,
  ImpactTargetType,
  SymbolRecord,
} from '@code-atlas/shared';
import { api, ApiClientError } from '../api/client.ts';
import { ImpactResults } from './ImpactResults.tsx';

interface ImpactPanelProps {
  repoId: string | null;
  files: Array<{ path: string; lineCount: number }>;
  symbols: SymbolRecord[];
  result: ImpactResult | null;
  onResult: (result: ImpactResult | null) => void;
}

export function ImpactPanel({
  repoId,
  files,
  symbols,
  result,
  onResult,
}: ImpactPanelProps) {
  const [targetType, setTargetType] = useState<ImpactTargetType>('symbol');
  const [target, setTarget] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!repoId || !target.trim() || loading) return;

    setLoading(true);
    setError(null);
    try {
      const res = await api.analyzeImpact(repoId, {
        type: targetType,
        target: target.trim(),
        includeSummary: true,
      });
      onResult(res);
    } catch (err) {
      onResult(null);
      if (err instanceof ApiClientError) {
        setError(`${err.code}: ${err.message}`);
      } else {
        setError(err instanceof Error ? err.message : 'Impact analysis failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
        {(['symbol', 'file', 'diff'] as ImpactTargetType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTargetType(t);
              setTarget('');
              setError(null);
            }}
            className={`flex-1 rounded-md py-1.5 capitalize ${
              targetType === t
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        {targetType === 'diff' ? (
          <textarea
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            rows={6}
            placeholder="Paste unified diff text (--- a/... +++ b/... @@ ...)"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
        ) : (
          <>
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              list={targetType === 'file' ? 'atlas-files' : 'atlas-symbols'}
              placeholder={
                targetType === 'file'
                  ? 'Select or type file path (e.g., src/index.ts)'
                  : 'Select or type symbol name (e.g., isOdd)'
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
            {targetType === 'file' ? (
              <datalist id="atlas-files">
                {files.map((f) => (
                  <option key={f.path} value={f.path} />
                ))}
              </datalist>
            ) : (
              <datalist id="atlas-symbols">
                {symbols.slice(0, 200).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.filePath})
                  </option>
                ))}
              </datalist>
            )}
          </>
        )}

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={!repoId || !target.trim() || loading}
            className="flex-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Analyzing…' : 'Analyze Impact'}
          </button>
          {result && (
            <button
              type="button"
              onClick={() => onResult(null)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Reset
            </button>
          )}
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-rose-800 bg-rose-950/60 p-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {result && <ImpactResults result={result} />}
    </div>
  );
}
