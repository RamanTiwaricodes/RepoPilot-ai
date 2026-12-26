import { useMemo, useState } from 'react';
import { AlertTriangle, Download, Package, Search } from 'lucide-react';
import { AnalysisResponse, DependencyItem } from '../types/repo';
import { dependenciesToCsv, downloadTextFile, safeSlug } from '../lib/export';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  OriginBadge,
  SectionHeader,
  TableContainer,
  Tabs,
} from '../components/ui/Primitives';

interface DependencyViewProps {
  analysis: AnalysisResponse | null;
  onToast: (msg: string) => void;
}

export function DependencyView({ analysis, onToast }: DependencyViewProps) {
  const [scope, setScope] = useState<'all' | DependencyItem['scope']>('all');
  const [query, setQuery] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const filtered = useMemo(() => {
    if (!analysis) return [];
    const q = query.trim().toLowerCase();
    return analysis.dependencies.items.filter((d) => {
      if (scope !== 'all' && d.scope !== scope) return false;
      if (onlyFlagged && d.flags.length === 0) return false;
      if (q && !`${d.name} ${d.version} ${d.manifest}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [analysis, scope, query, onlyFlagged]);

  if (!analysis) {
    return (
      <EmptyState
        icon={<Package className="h-5 w-5" />}
        title="Dependency Analyzer ready"
        description="Analyze a GitHub repository to parse package.json, requirements.txt, pyproject.toml, go.mod, Cargo.toml, and Gemfile manifests."
      />
    );
  }

  const { manifests, items } = analysis.dependencies;
  const flaggedCount = items.filter((d) => d.flags.length > 0).length;

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<Package className="h-4 w-4" />}
        title="Dependency Analyzer"
        subtitle={`Parsed directly from ${manifests.length} repository manifest${manifests.length === 1 ? '' : 's'}`}
        badge={<OriginBadge origin="verified" />}
        actions={
          items.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                downloadTextFile(
                  `${safeSlug(analysis.metadata.fullName)}-dependencies.csv`,
                  dependenciesToCsv(analysis),
                  'text/csv;charset=utf-8',
                );
                onToast('Exported dependencies CSV');
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Total Dependencies</div>
          <div className="mt-1 font-display text-2xl font-semibold text-fg">{items.length}</div>
          <div className="text-[11px] text-fg-subtle">Across {manifests.length} manifest(s)</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Production</div>
          <div className="mt-1 font-display text-2xl font-semibold text-accent">
            {items.filter((d) => d.scope === 'production').length}
          </div>
          <div className="text-[11px] text-fg-subtle">Runtime packages</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Development</div>
          <div className="mt-1 font-display text-2xl font-semibold text-secondary">
            {items.filter((d) => d.scope === 'development').length}
          </div>
          <div className="text-[11px] text-fg-subtle">Build / test tooling</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-fg-muted">Flagged Specs</div>
          <div className={`mt-1 font-display text-2xl font-semibold ${flaggedCount > 0 ? 'text-warning' : 'text-success'}`}>
            {flaggedCount}
          </div>
          <div className="text-[11px] text-fg-subtle">Unpinned / insecure / local</div>
        </Card>
      </div>

      {manifests.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {manifests.map((m) => (
            <div
              key={m.path}
              className="inline-flex items-center gap-2 rounded-md border border-line bg-card px-2.5 py-1 text-xs shadow-card"
            >
              <span className="font-mono text-fg">{m.path}</span>
              <Badge tone="accent" className="font-mono text-[10px] uppercase">{m.ecosystem}</Badge>
              <span className="text-fg-muted">{m.totalCount} pkgs</span>
            </div>
          ))}
        </div>
      )}

      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              items={(['all', 'production', 'development', 'peer', 'optional'] as const).map((s) => ({
                id: s,
                label: s,
              }))}
              value={scope}
              onChange={setScope}
            />
            <button
              type="button"
              onClick={() => setOnlyFlagged((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                onlyFlagged
                  ? 'border-warning/40 bg-warning/10 text-warning'
                  : 'border-line bg-card text-fg-muted hover:bg-subtle hover:text-fg'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Flagged only
            </button>
          </div>
          <div className="w-full sm:w-60">
            <Input
              icon={<Search className="h-3.5 w-3.5" />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search packages…"
              className="h-8 text-xs font-mono"
            />
          </div>
        </div>

        {filtered.length > 0 ? (
          <TableContainer className="max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-subtle text-fg-muted uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-2.5 px-3 border-b border-line font-semibold">Package</th>
                  <th className="py-2.5 px-3 border-b border-line font-semibold">Version</th>
                  <th className="py-2.5 px-3 border-b border-line font-semibold">Scope</th>
                  <th className="py-2.5 px-3 border-b border-line font-semibold">Manifest</th>
                  <th className="py-2.5 px-3 border-b border-line font-semibold">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((dep, idx) => (
                  <tr key={`${dep.manifest}-${dep.name}-${dep.scope}-${idx}`} className="hover:bg-subtle/50">
                    <td className="py-2 px-3 font-mono text-fg font-medium">{dep.name}</td>
                    <td className="py-2 px-3 font-mono text-accent">{dep.version}</td>
                    <td className="py-2 px-3 capitalize text-fg-muted">{dep.scope}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-fg-subtle">{dep.manifest}</td>
                    <td className="py-2 px-3">
                      {dep.flags.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {dep.flags.map((flag) => (
                            <Badge key={flag} tone="warning" className="font-mono text-[10px]">
                              {flag}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-fg-subtle">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableContainer>
        ) : (
          <div className="py-10 text-center text-sm text-fg-muted">
            {items.length === 0
              ? 'No supported dependency manifests (package.json, requirements.txt, pyproject.toml, go.mod, Cargo.toml, Gemfile) were found.'
              : 'No dependencies match your current filter.'}
          </div>
        )}
      </Card>
    </div>
  );
}
