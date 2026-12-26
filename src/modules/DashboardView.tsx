import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bug,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  GitCompareArrows,
  MessageSquareCode,
  Network,
  Package,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AnalysisResponse, RecentRepoEntry, ViewId } from '../types/repo';
import { ActivityEvent } from '../lib/storage';
import { useTheme } from '../lib/theme';
import { formatCompactNumber } from '../lib/export';
import {
  AINotConfiguredNotice,
  Badge,
  Button,
  Card,
  OriginBadge,
} from '../components/ui/Primitives';
import { EXAMPLE_REPOS } from '../components/layout/nav';

interface DashboardViewProps {
  analysis: AnalysisResponse | null;
  recentRepos: RecentRepoEntry[];
  activity: ActivityEvent[];
  analyzing: boolean;
  onAnalyze: (url: string) => void;
  onClearRecent: () => void;
  onClearActivity: () => void;
  onNavigate: (view: ViewId) => void;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function DashboardView({
  analysis,
  recentRepos,
  activity,
  analyzing,
  onAnalyze,
  onClearRecent,
  onClearActivity,
  onNavigate,
}: DashboardViewProps) {
  const [inputUrl, setInputUrl] = useState('');
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputUrl.trim()) return;
    onAnalyze(inputUrl.trim());
    setInputUrl('');
  };

  const quickActions: Array<{
    view: ViewId;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { view: 'explainer', label: 'Explain Source File', desc: 'Line-by-line inspection', icon: FileCode2 },
    { view: 'architecture', label: 'Architecture Graph', desc: 'Explore verified imports', icon: Network },
    { view: 'docs', label: 'Generate Docs', desc: 'ONBOARDING.md & specs', icon: FileText },
    { view: 'compare', label: 'Compare Repos', desc: 'Side-by-side benchmark', icon: GitCompareArrows },
    { view: 'chat', label: 'Repository Chat', desc: 'Ask grounded questions', icon: MessageSquareCode },
    { view: 'export', label: 'Export Center', desc: 'JSON, CSV & Mermaid', icon: Download },
  ];

  const chartAxis = isDark ? '#94A3B8' : '#68758A';
  const chartTooltipBg = isDark ? '#111C31' : '#FFFFFF';
  const chartTooltipBorder = isDark ? '#26334A' : '#E5EAF2';
  const chartTooltipText = isDark ? '#F1F5F9' : '#172033';

  return (
    <div className="space-y-6">
      {/* Welcome Header + Analysis Input */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between pb-5 border-b border-line">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-fg">
            {analysis ? analysis.metadata.fullName : 'Workspace Overview'}
          </h1>
          <p className="mt-1 text-sm text-fg-muted max-w-2xl">
            {analysis
              ? analysis.metadata.description || 'Public GitHub repository analyzed with verified static checks.'
              : 'Analyze a public GitHub repository to inspect architecture, health, security insights, and dependencies.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2 w-full lg:w-auto lg:min-w-[380px]">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-subtle" />
            <input
              type="text"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              placeholder="Paste GitHub URL or owner/repo"
              aria-label="Analyze repository"
              className="h-9 w-full rounded-md border border-line bg-card pl-9 pr-3 text-sm font-mono text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>
          <Button type="submit" loading={analyzing}>
            Analyze
          </Button>
        </form>
      </div>

      {/* Empty state quick starters when no repo loaded */}
      {!analysis && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="lg:col-span-2 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-fg">Start with a public repository</h2>
              <p className="mt-1 text-sm text-fg-muted">
                Every analysis runs deterministic GitHub API metadata collection, manifest parsing, relative-import graphing, and static bug/security pattern checks.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {EXAMPLE_REPOS.map((repo) => (
                  <Button
                    key={repo}
                    variant="secondary"
                    size="sm"
                    onClick={() => onAnalyze(`https://github.com/${repo}`)}
                    className="font-mono"
                  >
                    {repo}
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                ))}
              </div>
            </div>

            {recentRepos.length > 0 && (
              <div className="mt-6 pt-5 border-t border-line">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-fg-subtle flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Recently Analyzed
                  </span>
                  <button
                    onClick={onClearRecent}
                    className="text-xs text-fg-subtle hover:text-danger inline-flex items-center gap-1"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {recentRepos.map((repo) => (
                    <button
                      key={repo.fullName}
                      onClick={() => onAnalyze(repo.htmlUrl)}
                      className="rounded-md border border-line bg-subtle/50 p-3 text-left hover:border-accent/50 transition-colors"
                    >
                      <div className="font-mono text-xs font-medium text-fg truncate">
                        {repo.fullName}
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-[11px] text-fg-muted">
                        <span>{repo.language}</span>
                        <span>★ {formatCompactNumber(repo.stars)}</span>
                        <span className="text-success font-medium">Health {repo.healthScore}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="font-display text-sm font-semibold text-fg mb-3">Quick Actions</h2>
            <div className="space-y-1">
              {quickActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.view}
                    onClick={() => onNavigate(act.view)}
                    className="w-full flex items-center gap-3 rounded-md px-2.5 py-2 text-left hover:bg-subtle transition-colors"
                  >
                    <Icon className="h-4 w-4 text-fg-muted shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-fg">{act.label}</div>
                      <div className="text-[11px] text-fg-subtle truncate">{act.desc}</div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-fg-subtle shrink-0" />
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* Loaded Analysis Dashboard */}
      {analysis && (
        <>
          {!analysis.aiStatus.configured && <AINotConfiguredNotice compact />}

          {/* Analysis Statistics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>GitHub Stars</span>
                <Star className="h-4 w-4 text-warning" />
              </div>
              <div className="mt-2 font-display text-2xl font-semibold text-fg tracking-tight">
                {formatCompactNumber(analysis.metadata.stars)}
              </div>
              <div className="mt-1 text-xs text-fg-subtle font-mono">
                {formatCompactNumber(analysis.metadata.forks)} forks · {analysis.metadata.openIssues} issues
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Health Score</span>
                <CheckCircle2 className="h-4 w-4 text-success" />
              </div>
              <div className="mt-2 font-display text-2xl font-semibold text-fg tracking-tight">
                {analysis.stats.healthScore}
                <span className="text-sm font-normal text-fg-subtle">/100</span>
              </div>
              <div className="mt-1 text-xs text-fg-subtle">
                {analysis.stats.healthChecks.filter((c) => c.passed).length} of {analysis.stats.healthChecks.length} checks passing
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Security Score</span>
                <ShieldCheck className={`h-4 w-4 ${analysis.securityScore >= 80 ? 'text-success' : 'text-danger'}`} />
              </div>
              <div className="mt-2 font-display text-2xl font-semibold text-fg tracking-tight">
                {analysis.securityScore}
                <span className="text-sm font-normal text-fg-subtle">/100</span>
              </div>
              <div className="mt-1 text-xs text-fg-subtle">
                {analysis.securityFindings.length} static security finding{analysis.securityFindings.length === 1 ? '' : 's'}
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Dependencies / Bugs</span>
                <Package className="h-4 w-4 text-accent" />
              </div>
              <div className="mt-2 font-display text-2xl font-semibold text-fg tracking-tight">
                {analysis.dependencies.items.length}
                <span className="text-sm font-normal text-fg-subtle"> pkgs</span>
              </div>
              <div className="mt-1 text-xs text-fg-subtle">
                {analysis.bugFindings.length} bug signal{analysis.bugFindings.length === 1 ? '' : 's'} in {analysis.stats.sampledSourceFiles} scanned files
              </div>
            </Card>
          </div>

          {/* Middle Row: Language Distribution + Health & Security Overview */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Card className="xl:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-fg">Language Distribution</h2>
                  <p className="text-xs text-fg-muted mt-0.5">
                    Share by byte volume across {analysis.stats.analyzedTreeFiles} active files
                  </p>
                </div>
                <OriginBadge origin="verified" />
              </div>
              {analysis.languages.length > 0 ? (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analysis.languages.slice(0, 7)} layout="vertical" margin={{ left: 6, right: 20 }}>
                      <XAxis type="number" unit="%" stroke={chartAxis} fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis type="category" dataKey="language" width={92} stroke={chartAxis} fontSize={12} tickLine={false} axisLine={false} />
                      <Tooltip
                        cursor={{ fill: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.04)' }}
                        contentStyle={{
                          backgroundColor: chartTooltipBg,
                          border: `1px solid ${chartTooltipBorder}`,
                          borderRadius: '8px',
                          color: chartTooltipText,
                          fontSize: '12px',
                        }}
                        formatter={(val: number) => [`${val}%`, 'Share']}
                      />
                      <Bar dataKey="percentage" radius={[0, 4, 4, 0]} maxBarSize={22}>
                        {analysis.languages.slice(0, 7).map((entry) => (
                          <Cell key={entry.language} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-fg-muted">
                  No recognized language files detected.
                </div>
              )}
            </Card>

            {/* Security Insights Summary */}
            <Card className="flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-accent" />
                    Security Insights
                  </h2>
                  <OriginBadge origin="verified" />
                </div>

                <div className="space-y-2.5 text-xs">
                  {(['critical', 'high', 'medium', 'low'] as const).map((sev) => {
                    const count = analysis.securityFindings.filter((f) => f.severity === sev).length;
                    return (
                      <div key={sev} className="flex items-center justify-between py-1.5 border-b border-line last:border-none">
                        <span className="capitalize text-fg-muted">{sev} severity</span>
                        <Badge tone={count > 0 && (sev === 'critical' || sev === 'high') ? 'danger' : count > 0 ? 'warning' : 'neutral'}>
                          {count}
                        </Badge>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 pt-3 border-t border-line flex items-center justify-between text-xs text-fg-muted">
                  <span>Bug / Risk signals</span>
                  <span className="font-mono font-medium text-fg flex items-center gap-1">
                    <Bug className="h-3.5 w-3.5 text-warning" />
                    {analysis.bugFindings.length}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex gap-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => onNavigate('security')}>
                  Open Security
                </Button>
                <a
                  href={analysis.metadata.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-card text-fg-muted hover:bg-subtle hover:text-fg"
                  title="Open on GitHub"
                  aria-label="Open repository on GitHub"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </Card>
          </div>

          {/* Health Overview */}
          <Card>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-fg">Repository Health Overview</h2>
                <p className="text-xs text-fg-muted mt-0.5">Automated checks for docs, tests, CI, config, and security hygiene</p>
              </div>
              <Badge tone={analysis.stats.healthScore >= 75 ? 'success' : 'warning'}>
                {analysis.stats.healthScore}/100
              </Badge>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {analysis.stats.healthChecks.map((check) => (
                <div
                  key={check.id}
                  className="flex items-start gap-2.5 rounded-md border border-line bg-subtle/40 px-3 py-2"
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

          {/* Bottom Row: Quick Actions + Recent Activity + Recent Repos */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card>
              <h2 className="font-display text-sm font-semibold text-fg mb-3">Quick Actions</h2>
              <div className="grid grid-cols-2 gap-2">
                {quickActions.map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.view}
                      onClick={() => onNavigate(act.view)}
                      className="rounded-md border border-line bg-subtle/40 p-2.5 text-left hover:border-accent/50 hover:bg-subtle transition-colors"
                    >
                      <Icon className="h-4 w-4 text-accent mb-1.5" />
                      <div className="text-xs font-medium text-fg leading-snug">{act.label}</div>
                    </button>
                  );
                })}
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-accent" />
                  Recent Activity
                </h2>
                {activity.length > 0 && (
                  <button onClick={onClearActivity} className="text-[11px] text-fg-subtle hover:text-danger">
                    Clear
                  </button>
                )}
              </div>
              {activity.length > 0 ? (
                <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                  {activity.slice(0, 6).map((evt) => (
                    <div key={evt.id} className="flex items-start justify-between gap-2 text-xs pb-2 border-b border-line last:border-none last:pb-0">
                      <div className="min-w-0">
                        <div className="font-medium text-fg truncate">{evt.action}</div>
                        <div className="text-[11px] font-mono text-fg-subtle truncate">{evt.target}</div>
                      </div>
                      <span className="text-[10px] text-fg-subtle whitespace-nowrap shrink-0">
                        {formatRelativeTime(evt.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-fg-subtle py-6 text-center">
                  Session actions (analyses, docs, exports) will appear here.
                </p>
              )}
            </Card>

            <Card>
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-fg-muted" />
                  Recent Repositories
                </h2>
                {recentRepos.length > 0 && (
                  <button onClick={onClearRecent} className="text-[11px] text-fg-subtle hover:text-danger">
                    Clear
                  </button>
                )}
              </div>
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {recentRepos.map((repo) => (
                  <button
                    key={repo.fullName}
                    onClick={() => onAnalyze(repo.htmlUrl)}
                    className={`w-full flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors ${
                      repo.fullName === analysis.metadata.fullName
                        ? 'border-accent/40 bg-accent-soft text-accent'
                        : 'border-line bg-subtle/40 text-fg hover:border-line-strong'
                    }`}
                  >
                    <span className="font-mono truncate">{repo.fullName}</span>
                    <span className="text-[10px] font-mono shrink-0 opacity-80">
                      H:{repo.healthScore}
                    </span>
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
