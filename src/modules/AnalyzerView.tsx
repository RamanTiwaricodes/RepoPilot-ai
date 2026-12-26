import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FileCode2,
  FolderOpen,
  Radar,
  Search,
  Sparkles,
} from 'lucide-react';
import { AnalysisResponse, FileEntry } from '../types/repo';
import { formatCompactNumber } from '../lib/export';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  OriginBadge,
  SectionHeader,
  Tabs,
} from '../components/ui/Primitives';

interface AnalyzerViewProps {
  analysis: AnalysisResponse | null;
  onInspectFile: (path: string) => void;
}

const CATEGORIES: Array<'all' | FileEntry['category']> = [
  'all',
  'source',
  'test',
  'config',
  'docs',
  'style',
  'asset',
  'other',
];

export function AnalyzerView({ analysis, onInspectFile }: AnalyzerViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | FileEntry['category']>('all');

  const filteredFiles = useMemo(() => {
    if (!analysis) return [];
    const q = query.trim().toLowerCase();
    return analysis.fileTree.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (q && !f.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [analysis, query, category]);

  if (!analysis) {
    return (
      <EmptyState
        icon={<Radar className="h-5 w-5" />}
        title="No repository analyzed yet"
        description="Enter a public GitHub repository URL in the header bar to inspect metadata, filtered source tree, and repository hygiene."
      />
    );
  }

  const { metadata, stats, aiInsights } = analysis;

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<Radar className="h-4 w-4" />}
        title="Repository Analyzer"
        subtitle={`Structural analysis of ${metadata.fullName} · branch ${metadata.defaultBranch}`}
        badge={<OriginBadge origin="verified" />}
        actions={
          <a
            href={metadata.htmlUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-card px-2.5 text-xs font-medium text-fg hover:bg-subtle hover:border-line-strong transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            GitHub
          </a>
        }
      />

      {stats.treeTruncated && (
        <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs text-warning">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Large repository: GitHub truncated the recursive file tree response. Metrics reflect the returned active subset after filtering vendor, build, and lock files.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Active Files</div>
          <div className="mt-1 font-display text-2xl font-semibold text-fg">{stats.analyzedTreeFiles}</div>
          <div className="text-[11px] text-fg-subtle">{stats.filteredOutFiles} build/lock ignored</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Source / Test</div>
          <div className="mt-1 font-display text-2xl font-semibold text-accent">
            {stats.sourceFiles} / {stats.testFiles}
          </div>
          <div className="text-[11px] text-fg-subtle">{stats.sampledSourceFiles} deeply scanned</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Repository Size</div>
          <div className="mt-1 font-display text-2xl font-semibold text-fg">
            {metadata.sizeKb >= 1024 ? `${(metadata.sizeKb / 1024).toFixed(1)} MB` : `${metadata.sizeKb} KB`}
          </div>
          <div className="text-[11px] text-fg-subtle">{formatCompactNumber(metadata.watchers)} watchers</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Last Pushed</div>
          <div className="mt-1 font-display text-xl font-semibold text-fg font-mono">
            {new Date(metadata.pushedAt).toISOString().split('T')[0]}
          </div>
          <div className="text-[11px] text-fg-subtle">{metadata.license || 'No license detected'}</div>
        </Card>
      </div>

      {metadata.topics.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {metadata.topics.map((topic) => (
            <Badge key={topic} tone="accent">
              #{topic}
            </Badge>
          ))}
        </div>
      )}

      {aiInsights && (
        <Card className="border-secondary/30 bg-secondary-soft/40">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <h2 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-secondary" />
              Grounded AI Synthesis
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-fg-muted">
                {aiInsights.provider} · {aiInsights.model}
              </span>
              <OriginBadge origin="ai-suggestion" />
            </div>
          </div>
          <p className="text-sm text-fg leading-relaxed mb-4">{aiInsights.summary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {aiInsights.keyStrengths.length > 0 && (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-success mb-2">
                  Observed Strengths
                </div>
                <ul className="space-y-1 text-xs text-fg-muted list-disc pl-4">
                  {aiInsights.keyStrengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            )}
            {aiInsights.caveats.length > 0 && (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-warning mb-2">
                  Caveats &amp; Gaps
                </div>
                <ul className="space-y-1 text-xs text-fg-muted list-disc pl-4">
                  {aiInsights.caveats.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          {aiInsights.suggestedNextSteps.length > 0 && (
            <div className="mt-4 pt-4 border-t border-line">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-secondary mb-2">
                Suggested Next Steps
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {aiInsights.suggestedNextSteps.map((step, i) => (
                  <div key={i} className="rounded-md bg-card border border-line p-3">
                    <div className="text-xs font-medium text-fg">{step.title}</div>
                    <p className="text-[11px] text-fg-muted mt-1">{step.detail}</p>
                    {step.files?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {step.files.slice(0, 3).map((fp) => (
                          <button
                            key={fp}
                            onClick={() => onInspectFile(fp)}
                            className="rounded border border-line bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-accent hover:border-accent/50"
                          >
                            {fp}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
            <FolderOpen className="h-4 w-4 text-accent" />
            Filtered File Explorer
            <Badge tone="neutral" className="font-mono text-[10px]">{filteredFiles.length}</Badge>
          </div>
          <div className="w-full sm:w-64">
            <Input
              icon={<Search className="h-3.5 w-3.5" />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter file paths…"
              className="h-8 text-xs font-mono"
            />
          </div>
        </div>

        <div className="mb-3 overflow-x-auto pb-1">
          <Tabs
            items={CATEGORIES.map((c) => ({ id: c, label: c }))}
            value={category}
            onChange={setCategory}
          />
        </div>

        <div className="max-h-[420px] overflow-y-auto rounded-md border border-line divide-y divide-line">
          {filteredFiles.slice(0, 200).map((file) => {
            const isSampled = analysis.sampleFiles.includes(file.path);
            return (
              <div
                key={file.path}
                className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-subtle/60 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileCode2 className="h-3.5 w-3.5 text-fg-subtle shrink-0" />
                  <span className="font-mono text-xs text-fg truncate">{file.path}</span>
                  {isSampled && (
                    <Badge tone="success" className="hidden sm:inline-flex text-[9px] py-0 px-1.5 uppercase">
                      Scanned
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="hidden sm:inline text-[11px] font-mono text-fg-subtle capitalize">
                    {file.category}
                  </span>
                  <span className="text-[11px] font-mono text-fg-muted w-12 text-right">
                    {file.size >= 1024 ? `${(file.size / 1024).toFixed(1)}K` : `${file.size}B`}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onInspectFile(file.path)}
                    className="h-7 px-2 text-xs"
                  >
                    Explain
                  </Button>
                </div>
              </div>
            );
          })}
          {filteredFiles.length === 0 && (
            <div className="py-10 text-center text-xs text-fg-subtle">
              No files match your filter criteria.
            </div>
          )}
        </div>
        {filteredFiles.length > 200 && (
          <div className="mt-2 text-[11px] text-fg-subtle text-right">
            Showing first 200 of {filteredFiles.length} matching files. Narrow your filter to view more.
          </div>
        )}
      </Card>
    </div>
  );
}
