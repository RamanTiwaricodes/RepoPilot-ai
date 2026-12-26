import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bug, ExternalLink, FileCode2, Search, Sparkles } from 'lucide-react';
import { AIReviewResponse, AnalysisResponse, Severity } from '../types/repo';
import { api } from '../lib/api';
import {
  AINotConfiguredNotice,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  OriginBadge,
  SectionHeader,
  SeverityBadge,
  Tabs,
} from '../components/ui/Primitives';

interface BugDetectorViewProps {
  analysis: AnalysisResponse | null;
  onInspectFile: (path: string) => void;
}

export function BugDetectorView({ analysis, onInspectFile }: BugDetectorViewProps) {
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [query, setQuery] = useState('');
  const [aiReview, setAiReview] = useState<AIReviewResponse | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!analysis) return [];
    const q = query.trim().toLowerCase();
    return analysis.bugFindings.filter((f) => {
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (q && !`${f.title} ${f.file} ${f.rule} ${f.snippet}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [analysis, severityFilter, query]);

  if (!analysis) {
    return (
      <EmptyState
        icon={<Bug className="h-5 w-5" />}
        title="Bug Detector ready"
        description="Analyze a GitHub repository to run deterministic static reliability & bug-risk checks with exact file:line references."
      />
    );
  }

  const runAiTriage = async () => {
    setReviewLoading(true);
    setReviewError(null);
    try {
      const res = await api.review(analysis.metadata.htmlUrl, 'bugs', analysis.analysisId);
      setAiReview(res);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'AI triage failed.');
    } finally {
      setReviewLoading(false);
    }
  };

  const countBy = (sev: Severity) => analysis.bugFindings.filter((f) => f.severity === sev).length;

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<Bug className="h-4 w-4" />}
        title="Bug Detector"
        subtitle={`Verified static scanning over ${analysis.stats.sampledSourceFiles} sampled source files`}
        badge={<OriginBadge origin="verified" />}
        actions={
          analysis.aiStatus.configured && (
            <Button onClick={runAiTriage} loading={reviewLoading} size="sm">
              <Sparkles className="h-3.5 w-3.5" />
              {aiReview ? 'Re-run AI Triage' : 'AI Triage Findings'}
            </Button>
          )
        }
      />

      {!analysis.aiStatus.configured && <AINotConfiguredNotice compact />}
      {reviewError && <ErrorBanner message={reviewError} onDismiss={() => setReviewError(null)} />}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Total Signals</div>
          <div className="mt-1 font-display text-2xl font-semibold text-fg">{analysis.bugFindings.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Medium</div>
          <div className="mt-1 font-display text-2xl font-semibold text-warning">{countBy('medium')}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Low</div>
          <div className="mt-1 font-display text-2xl font-semibold text-accent">{countBy('low')}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Info / Maintainability</div>
          <div className="mt-1 font-display text-2xl font-semibold text-fg-muted">{countBy('info')}</div>
        </Card>
      </div>

      {aiReview && (
        <Card className="border-secondary/30 bg-secondary-soft/40">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-secondary" />
              AI Prioritized Triage
            </h2>
            <OriginBadge origin="ai-suggestion" />
          </div>
          <div className="md-prose">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiReview.text}</ReactMarkdown>
          </div>
        </Card>
      )}

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <Tabs
          items={(['all', 'high', 'medium', 'low', 'info'] as const).map((sev) => ({
            id: sev,
            label: sev,
            count: sev === 'all' ? analysis.bugFindings.length : countBy(sev),
          }))}
          value={severityFilter}
          onChange={setSeverityFilter}
        />
        <div className="w-full sm:w-64">
          <Input
            icon={<Search className="h-3.5 w-3.5" />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search rule, file, snippet…"
            className="h-8 text-xs"
          />
        </div>
      </div>

      <div className="space-y-3">
        {filtered.map((finding) => (
          <Card key={finding.id} className="p-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <SeverityBadge severity={finding.severity} />
                  <OriginBadge origin="verified" />
                  <span className="text-sm font-semibold text-fg">{finding.title}</span>
                </div>
                <p className="text-xs text-fg-muted">{finding.description}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => onInspectFile(finding.file)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-line bg-subtle px-2.5 py-1 font-mono text-[11px] text-accent hover:border-accent/50"
                >
                  <FileCode2 className="h-3 w-3" />
                  {finding.file}:{finding.line}
                </button>
                {finding.permalink && (
                  <a
                    href={finding.permalink}
                    target="_blank"
                    rel="noreferrer"
                    title={`Open pinned line at commit ${finding.commitSha?.slice(0, 7) ?? ''}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-card text-fg-muted hover:text-accent hover:border-accent/50"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
            <pre className="mt-3 rounded-md bg-code border border-line px-3 py-2 font-mono text-[11px] text-fg overflow-x-auto">
              {finding.snippet}
            </pre>
            <div className="mt-2.5 text-xs text-fg-muted">
              <span className="font-medium text-success">Fix guidance:</span> {finding.recommendation}
            </div>
          </Card>
        ))}

        {filtered.length === 0 && (
          <Card className="py-10 text-center text-sm text-fg-muted">
            No static bug-risk findings match your current filter.
          </Card>
        )}
      </div>
    </div>
  );
}
