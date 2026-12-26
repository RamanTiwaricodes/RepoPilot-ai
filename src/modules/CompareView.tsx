import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { GitCompareArrows, Sparkles, Trophy } from 'lucide-react';
import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AnalysisResponse, CompareResponse } from '../types/repo';
import { api } from '../lib/api';
import { useTheme } from '../lib/theme';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Input,
  LoadingPanel,
  OriginBadge,
  SectionHeader,
  TableContainer,
} from '../components/ui/Primitives';

interface CompareViewProps {
  analysis: AnalysisResponse | null;
  onCompared?: (left: string, right: string) => void;
}

export function CompareView({ analysis, onCompared }: CompareViewProps) {
  const [leftUrl, setLeftUrl] = useState(analysis?.metadata.htmlUrl || 'https://github.com/expressjs/express');
  const [rightUrl, setRightUrl] = useState('https://github.com/pallets/flask');
  const [result, setResult] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const runCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.compare(leftUrl, rightUrl, true);
      setResult(res);
      onCompared?.(res.left.metadata.fullName, res.right.metadata.fullName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setLoading(false);
    }
  };

  const chartData = result
    ? [
        {
          metric: 'Health',
          [result.left.metadata.name]: result.left.stats.healthScore,
          [result.right.metadata.name]: result.right.stats.healthScore,
        },
        {
          metric: 'Security',
          [result.left.metadata.name]: result.left.securityScore,
          [result.right.metadata.name]: result.right.securityScore,
        },
        {
          metric: 'Tests (cap 100)',
          [result.left.metadata.name]: Math.min(100, result.left.stats.testFiles),
          [result.right.metadata.name]: Math.min(100, result.right.stats.testFiles),
        },
      ]
    : [];

  const leftColor = isDark ? '#648BFF' : '#4267E8';
  const rightColor = isDark ? '#8B7CFF' : '#7562D9';
  const axisColor = isDark ? '#94A3B8' : '#68758A';

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<GitCompareArrows className="h-4 w-4" />}
        title="Repository Comparison"
        subtitle="Side-by-side benchmark of two public GitHub repositories across quality, dependencies, and risk"
        badge={<OriginBadge origin="verified" />}
      />

      <Card>
        <form onSubmit={runCompare} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-fg-muted mb-1.5">Repository A</label>
            <Input
              value={leftUrl}
              onChange={(e) => setLeftUrl(e.target.value)}
              placeholder="owner/repo or GitHub URL"
              className="font-mono text-xs"
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-fg-muted mb-1.5">Repository B</label>
            <Input
              value={rightUrl}
              onChange={(e) => setRightUrl(e.target.value)}
              placeholder="owner/repo or GitHub URL"
              className="font-mono text-xs"
            />
          </div>
          <div className="md:col-span-2">
            <Button type="submit" loading={loading} className="w-full">
              Compare
            </Button>
          </div>
        </form>
      </Card>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {loading && (
        <LoadingPanel
          title="Comparing repositories…"
          subtitle="Fetching metadata, trees, manifests, and running static scans in parallel"
        />
      )}

      {!loading && result && (
        <div className="space-y-5">
          <Card>
            <h2 className="font-display text-sm font-semibold text-fg mb-4">Quality &amp; Security Benchmark</h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="metric" stroke={axisColor} fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke={axisColor} fontSize={11} domain={[0, 100]} tickLine={false} axisLine={false} />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.04)' }}
                    contentStyle={{
                      backgroundColor: isDark ? '#111C31' : '#FFFFFF',
                      border: `1px solid ${isDark ? '#26334A' : '#E5EAF2'}`,
                      borderRadius: '8px',
                      color: isDark ? '#F1F5F9' : '#172033',
                      fontSize: '12px',
                    }}
                  />
                  <Legend />
                  <Bar dataKey={result.left.metadata.name} fill={leftColor} radius={[4, 4, 0, 0]} maxBarSize={42} />
                  <Bar dataKey={result.right.metadata.name} fill={rightColor} radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <TableContainer>
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-subtle text-fg-muted">
                <tr>
                  <th className="py-2.5 px-4 border-b border-line font-semibold">Metric</th>
                  <th className="py-2.5 px-4 border-b border-line font-mono text-accent font-semibold">
                    {result.left.metadata.fullName}
                  </th>
                  <th className="py-2.5 px-4 border-b border-line font-mono text-secondary font-semibold">
                    {result.right.metadata.fullName}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.comparison.metrics.map((row) => (
                  <tr key={row.metric} className="hover:bg-subtle/50">
                    <td className="py-2.5 px-4 text-fg-muted font-medium">{row.metric}</td>
                    <td className="py-2.5 px-4 font-mono text-fg">
                      <span className="inline-flex items-center gap-1.5">
                        {typeof row.leftValue === 'number' ? row.leftValue.toLocaleString() : row.leftValue}
                        {row.winner === 'left' && <Trophy className="h-3.5 w-3.5 text-success" />}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-fg">
                      <span className="inline-flex items-center gap-1.5">
                        {typeof row.rightValue === 'number' ? row.rightValue.toLocaleString() : row.rightValue}
                        {row.winner === 'right' && <Trophy className="h-3.5 w-3.5 text-success" />}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableContainer>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-4">
              <div className="text-xs font-semibold text-success mb-2.5">
                Shared Dependencies ({result.comparison.sharedDependencies.length})
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {result.comparison.sharedDependencies.length ? (
                  result.comparison.sharedDependencies.map((d) => (
                    <Badge key={d} tone="success" className="font-mono text-[10px]">{d}</Badge>
                  ))
                ) : (
                  <span className="text-xs text-fg-subtle">None shared</span>
                )}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-semibold text-accent mb-2.5">
                Only in {result.left.metadata.name} ({result.comparison.onlyLeftDependencies.length})
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {result.comparison.onlyLeftDependencies.slice(0, 20).map((d) => (
                  <Badge key={d} tone="accent" className="font-mono text-[10px]">{d}</Badge>
                ))}
                {result.comparison.onlyLeftDependencies.length === 0 && (
                  <span className="text-xs text-fg-subtle">None unique</span>
                )}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-semibold text-secondary mb-2.5">
                Only in {result.right.metadata.name} ({result.comparison.onlyRightDependencies.length})
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {result.comparison.onlyRightDependencies.slice(0, 20).map((d) => (
                  <Badge key={d} tone="secondary" className="font-mono text-[10px]">{d}</Badge>
                ))}
                {result.comparison.onlyRightDependencies.length === 0 && (
                  <span className="text-xs text-fg-subtle">None unique</span>
                )}
              </div>
            </Card>
          </div>

          {result.aiSummary && (
            <Card className="border-secondary/30 bg-secondary-soft/40">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-secondary" />
                  AI Comparative Assessment
                </h2>
                <OriginBadge origin="ai-suggestion" />
              </div>
              <div className="md-prose">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.aiSummary.text}</ReactMarkdown>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
