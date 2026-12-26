import { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Braces, ExternalLink, FileCode2, RefreshCw, Search, Sparkles } from 'lucide-react';
import { AnalysisResponse, FileDetailResponse } from '../types/repo';
import { api } from '../lib/api';
import {
  AINotConfiguredNotice,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingPanel,
  OriginBadge,
  SectionHeader,
} from '../components/ui/Primitives';

interface ExplainerViewProps {
  analysis: AnalysisResponse | null;
  selectedFilePath: string | null;
  onSelectFilePath: (path: string) => void;
}

export function ExplainerView({
  analysis,
  selectedFilePath,
  onSelectFilePath,
}: ExplainerViewProps) {
  const [filter, setFilter] = useState('');
  const [detail, setDetail] = useState<FileDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const browsableFiles = useMemo(() => {
    if (!analysis) return [];
    const q = filter.trim().toLowerCase();
    return analysis.fileTree
      .filter((f) => f.category !== 'asset')
      .filter((f) => (!q ? true : f.path.toLowerCase().includes(q)))
      .slice(0, 150);
  }, [analysis, filter]);

  const activePath =
    selectedFilePath ||
    analysis?.sampleFiles[0] ||
    analysis?.architecture.entryPoints[0]?.file ||
    analysis?.fileTree.find((f) => f.category === 'source')?.path ||
    null;

  useEffect(() => {
    if (!analysis || !activePath) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .explainFile(analysis.metadata.htmlUrl, activePath, {
        branch: analysis.commit?.branch || analysis.metadata.defaultBranch,
        commitSha: analysis.commit?.sha ?? null,
        analysisId: analysis.analysisId,
        includeAI: true,
      })
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load file.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [analysis?.analysisId, analysis?.metadata.htmlUrl, analysis?.metadata.defaultBranch, analysis?.commit?.sha, activePath]);

  if (!analysis) {
    return (
      <EmptyState
        icon={<FileCode2 className="h-5 w-5" />}
        title="Code Explainer ready"
        description="Analyze a GitHub repository first, then select any file to inspect its source, parsed imports/exports/symbols, and grounded AI explanation."
      />
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<FileCode2 className="h-4 w-4" />}
        title="Code Explainer"
        subtitle="Inspect live repository files, extracted code structure, and grounded AI explanations"
        badge={<OriginBadge origin={detail?.explanation ? 'ai-suggestion' : 'verified'} />}
      />

      {!analysis.aiStatus.configured && <AINotConfiguredNotice compact />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-4 xl:col-span-3 p-3 flex flex-col max-h-[680px]">
          <div className="mb-2.5">
            <Input
              icon={<Search className="h-3.5 w-3.5" />}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search files…"
              className="h-8 text-xs font-mono"
            />
          </div>
          <div className="overflow-y-auto space-y-0.5 flex-1">
            {browsableFiles.map((file) => {
              const active = file.path === activePath;
              return (
                <button
                  key={file.path}
                  onClick={() => onSelectFilePath(file.path)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md font-mono text-[11px] truncate transition-colors ${
                    active
                      ? 'bg-accent-soft text-accent font-medium'
                      : 'text-fg-muted hover:bg-subtle hover:text-fg'
                  }`}
                  title={file.path}
                >
                  {file.path}
                </button>
              );
            })}
          </div>
        </Card>

        <div className="lg:col-span-8 xl:col-span-9 space-y-4 min-w-0">
          {error && <ErrorBanner message={error} />}
          {loading && <LoadingPanel title="Loading file from GitHub…" subtitle={activePath || ''} />}

          {!loading && detail && (
            <>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-semibold text-fg truncate">{detail.path}</div>
                    <div className="text-[11px] text-fg-muted mt-0.5">
                      {detail.structure.language} · {detail.structure.lines} lines · {(detail.structure.bytes / 1024).toFixed(1)} KB
                      {detail.truncated ? ' (truncated preview)' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge tone={detail.source === 'snapshot' ? 'accent' : 'neutral'} className="font-mono text-[10px]">
                      {detail.source === 'snapshot'
                        ? 'Snapshot'
                        : detail.commitSha
                          ? `@ ${detail.commitSha.slice(0, 7)}`
                          : detail.branch}
                    </Badge>
                    <OriginBadge origin="verified" />
                    {detail.permalink && (
                      <a
                        href={detail.permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-line bg-card px-2 text-xs text-fg-muted hover:text-accent hover:border-accent/50"
                        title="Open exact analyzed commit version on GitHub"
                      >
                        <ExternalLink className="h-3 w-3" />
                        GitHub
                      </a>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setLoading(true);
                        api
                          .explainFile(analysis.metadata.htmlUrl, detail.path, {
                            branch: detail.branch,
                            commitSha: detail.commitSha,
                            analysisId: analysis.analysisId,
                            includeAI: true,
                          })
                          .then(setDetail)
                          .catch((e) => setError(e instanceof Error ? e.message : 'Retry failed'))
                          .finally(() => setLoading(false));
                      }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="rounded-md bg-subtle/60 border border-line p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2 flex items-center gap-1.5">
                      <Braces className="h-3 w-3 text-accent" />
                      Imports ({detail.structure.imports.length})
                    </div>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {detail.structure.imports.slice(0, 12).map((imp) => (
                        <div key={`${imp.line}-${imp.target}`} className="font-mono text-[10.5px] text-fg truncate">
                          <span className="text-fg-subtle">L{imp.line}:</span> {imp.target}
                        </div>
                      ))}
                      {detail.structure.imports.length === 0 && (
                        <div className="text-[11px] text-fg-subtle">No imports detected</div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-md bg-subtle/60 border border-line p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2">
                      Symbols ({detail.structure.symbols.length})
                    </div>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {detail.structure.symbols.slice(0, 12).map((sym) => (
                        <div key={`${sym.line}-${sym.name}`} className="font-mono text-[10.5px] text-fg truncate">
                          <span className="text-secondary">{sym.kind}</span> {sym.name}{' '}
                          <span className="text-fg-subtle">L{sym.line}</span>
                        </div>
                      ))}
                      {detail.structure.symbols.length === 0 && (
                        <div className="text-[11px] text-fg-subtle">No top-level symbols detected</div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-md bg-subtle/60 border border-line p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2">
                      Exports ({detail.structure.exports.length})
                    </div>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {detail.structure.exports.slice(0, 12).map((exp) => (
                        <div key={`${exp.line}-${exp.name}`} className="font-mono text-[10.5px] text-success truncate">
                          {exp.name} <span className="text-fg-subtle">({exp.kind} L{exp.line})</span>
                        </div>
                      ))}
                      {detail.structure.exports.length === 0 && (
                        <div className="text-[11px] text-fg-subtle">No explicit ES exports detected</div>
                      )}
                    </div>
                  </div>
                </div>
              </Card>

              {detail.explanation && (
                <Card className="border-secondary/30 bg-secondary-soft/40">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="text-sm font-semibold text-fg flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-secondary" />
                      Grounded AI Explanation
                    </h2>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-fg-muted">
                        {detail.explanation.provider} · {detail.explanation.model}
                      </span>
                      <OriginBadge origin="ai-suggestion" />
                    </div>
                  </div>
                  <div className="md-prose">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{detail.explanation.text}</ReactMarkdown>
                  </div>
                </Card>
              )}

              <Card className="p-0 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2 border-b border-line bg-subtle/70">
                  <span className="font-mono text-xs text-fg-muted">Source Preview</span>
                  <span className="text-[10.5px] font-mono text-fg-subtle">
                    {detail.structure.todoCount} TODO/FIXME marker{detail.structure.todoCount === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="max-h-[440px] overflow-auto bg-code p-3 font-mono text-[11.5px] leading-relaxed">
                  {detail.content
                    .split(/\r?\n/)
                    .slice(0, 350)
                    .map((line, idx) => (
                      <div key={idx} className="flex hover:bg-hover/40 rounded-sm">
                        <span className="w-10 shrink-0 select-none text-right pr-3 text-fg-subtle">
                          {idx + 1}
                        </span>
                        <span className="whitespace-pre text-fg">{line || ' '}</span>
                      </div>
                    ))}
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
