import { useState } from 'react';
import type { ImpactResult } from '@code-atlas/shared';
import { useRepo } from './state/useRepo.ts';
import { RepoForm } from './components/RepoForm.tsx';
import { StatusBar } from './components/StatusBar.tsx';
import { GraphView } from './components/GraphView.tsx';
import { AskPanel } from './components/AskPanel.tsx';
import { ImpactPanel } from './components/ImpactPanel.tsx';

type RightTab = 'ask' | 'impact';

export default function App() {
  const {
    health,
    repo,
    graph,
    files,
    symbols,
    viewMode,
    loading,
    error,
    ingest,
    changeViewMode,
    clearRepo,
  } = useRepo();
  const [rightTab, setRightTab] = useState<RightTab>('ask');
  const [impactResult, setImpactResult] = useState<ImpactResult | null>(null);

  const handleClear = async () => {
    setImpactResult(null);
    await clearRepo();
  };

  return (
    <div className="h-screen overflow-hidden flex flex-col bg-slate-950 text-slate-100">
      <header className="shrink-0 border-b border-slate-800 bg-slate-900/90 px-6 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">
              Code Atlas
            </h1>
            <p className="text-xs text-slate-400">
              JS/TS repository understanding, multilingual Q&amp;A, and change-impact analysis
            </p>
          </div>
          <div className="flex-1 max-w-2xl">
            <RepoForm
              loading={loading}
              hasRepo={Boolean(repo)}
              onSubmit={(url) => {
                setImpactResult(null);
                void ingest(url);
              }}
              onClear={() => void handleClear()}
            />
          </div>
        </div>
        <StatusBar health={health} repo={repo} error={error} />
      </header>

      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 overflow-y-auto lg:overflow-hidden">
        <section className="lg:col-span-8 h-[500px] lg:h-full min-h-0 flex flex-col overflow-hidden">
          <GraphView
            graph={graph}
            viewMode={viewMode}
            onViewModeChange={(mode) => void changeViewMode(mode)}
            impactResult={impactResult}
          />
        </section>

        <aside className="lg:col-span-4 min-h-0 flex flex-col rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
          <div className="shrink-0 flex border-b border-slate-800 text-xs font-medium">
            <button
              type="button"
              onClick={() => setRightTab('ask')}
              className={`flex-1 py-2.5 ${rightTab === 'ask'
                  ? 'border-b-2 border-sky-500 text-sky-400 bg-slate-900'
                  : 'text-slate-400 hover:text-slate-200'
                }`}
            >
              Ask Codebase
            </button>
            <button
              type="button"
              onClick={() => setRightTab('impact')}
              className={`flex-1 py-2.5 ${rightTab === 'impact'
                  ? 'border-b-2 border-sky-500 text-sky-400 bg-slate-900'
                  : 'text-slate-400 hover:text-slate-200'
                }`}
            >
              Change Impact
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-4">
            {rightTab === 'ask' ? (
              <AskPanel repoId={repo?.id ?? null} />
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <ImpactPanel
                  repoId={repo?.id ?? null}
                  files={files}
                  symbols={symbols}
                  result={impactResult}
                  onResult={setImpactResult}
                />
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}