import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CheckCircle2, ExternalLink, FileCode2, ShieldAlert, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { AIReviewResponse, AnalysisResponse, Severity } from '../types/repo';
import { api } from '../lib/api';
import {
  AINotConfiguredNotice,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  OriginBadge,
  SectionHeader,
  SeverityBadge,
  Tabs,
} from '../components/ui/Primitives';

interface SecurityViewProps {
  analysis: AnalysisResponse | null;
  onInspectFile: (path: string) => void;
}

export function SecurityView({ analysis, onInspectFile }: SecurityViewProps) {
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [aiReview, setAiReview] = useState<AIReviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!analysis) return [];
    return analysis.securityFindings.filter((f) =>
      severityFilter === 'all' ? true : f.severity === severityFilter,
    );
  }, [analysis, severityFilter]);

  if (!analysis) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-5 w-5" />}
        title="Security Insights ready"
        description="Analyze a public GitHub repository to scan for masked hardcoded secrets, XSS sinks, unsafe execution patterns, and hygiene gaps."
      />
    );
  }

  const securityChecks = analysis.stats.healthChecks.filter(
    (c) => c.category === 'security' || c.id === 'license',
  );

  const runRemediationReview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.review(analysis.metadata.htmlUrl, 'security', analysis.analysisId);
      setAiReview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Security AI triage failed.');
    } finally {
      setLoading(false);
    }
  };

  const countBy = (sev: Severity) => analysis.securityFindings.filter((f) => f.severity === sev).length;
  const scoreTone =
    analysis.securityScore >= 85
      ? 'text-success'
      : analysis.securityScore >= 60
        ? 'text-warning'
        : 'text-danger';

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<ShieldAlert className="h-4 w-4" />}
        title="Security Insights"
        subtitle="Deterministic secret, injection, XSS, and hygiene checks (detected secrets are masked)"
        badge={<OriginBadge origin="verified" />}
        actions={
          analysis.aiStatus.configured && (
            <Button size="sm" onClick={runRemediationReview} loading={loading}>
              <Sparkles className="h-3.5 w-3.5" />
              {aiReview ? 'Re-run AI Review' : 'AI Remediation Advice'}
            </Button>
          )
        }
      />

      {!analysis.aiStatus.configured && <AINotConfiguredNotice compact />}
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4 flex items-center gap-3.5">
          <div className="h-11 w-11 rounded-lg border border-line bg-subtle flex items-center justify-center shrink-0">
            <ShieldCheck className={`h-5 w-5 ${scoreTone}`} />
          </div>
          <div>
            <div className="text-xs text-fg-muted">Static Security Score</div>
            <div className={`font-display text-2xl font-semibold ${scoreTone}`}>
              {analysis.securityScore}
              <span className="text-sm font-normal text-fg-subtle">/100</span>
            </div>
          </div>
        </Card>

        {(['critical', 'high', 'medium'] as const).map((sev) => (
          <Card key={sev} className="p-4">
            <div className="text-xs text-fg-muted capitalize">{sev} Findings</div>
            <div className="mt-1 font-display text-2xl font-semibold text-fg">{countBy(sev)}</div>
            <div className="text-[11px] text-fg-subtle">Static pattern scan</div>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="font-display text-sm font-semibold text-fg mb-3">Repository Security Hygiene</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {securityChecks.map((check) => (
            <div
              key={check.id}
              className="flex items-start gap-2.5 rounded-md bg-subtle/50 border border-line px-3 py-2"
            >
              {check.passed ? (
                <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />
              ) : (
                <XCircle className="h-4 w-4 text-danger shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-medium text-fg">{check.label}</div>
                <div className="text-[11px] font-mono text-fg-subtle truncate">{check.evidence}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {aiReview && (
        <Card className="border-secondary/30 bg-secondary-soft/40">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-secondary" />
              AI Security Triage &amp; Remediation
            </h2>
            <OriginBadge origin="ai-suggestion" />
          </div>
          <div className="md-prose">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiReview.text}</ReactMarkdown>
          </div>
        </Card>
      )}

      <Tabs
        items={(['all', 'critical', 'high', 'medium', 'low'] as const).map((sev) => ({
          id: sev,
          label: sev,
          count: sev === 'all' ? analysis.securityFindings.length : countBy(sev),
        }))}
        value={severityFilter}
        onChange={setSeverityFilter}
      />

      <div className="space-y-3">
        {filtered.map((finding) => (
          <Card key={finding.id} className="p-4 border-danger/20">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <SeverityBadge severity={finding.severity} />
                  {finding.cwe && (
                    <Badge tone="neutral" className="font-mono text-[10px]">
                      {finding.cwe}
                    </Badge>
                  )}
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
            <pre className="mt-3 rounded-md bg-code border border-line px-3 py-2 font-mono text-[11px] text-danger overflow-x-auto">
              {finding.snippet}
            </pre>
            <div className="mt-2.5 text-xs text-fg-muted">
              <span className="font-medium text-success">Remediation:</span> {finding.recommendation}
            </div>
          </Card>
        ))}

        {filtered.length === 0 && (
          <Card className="py-10 text-center text-sm text-fg-muted">
            No static security pattern matches triggered in the sampled files. Static regex checks do not replace full SAST/DAST or CVE audits.
          </Card>
        )}
      </div>
    </div>
  );
}
