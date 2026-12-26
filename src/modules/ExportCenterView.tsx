import { useState } from 'react';
import {
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Network,
  ShieldAlert,
} from 'lucide-react';
import { AnalysisResponse, DocGenerationResponse } from '../types/repo';
import { api } from '../lib/api';
import {
  copyToClipboard,
  dependenciesToCsv,
  downloadTextFile,
  findingsToCsv,
  safeSlug,
} from '../lib/export';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  OriginBadge,
  SectionHeader,
} from '../components/ui/Primitives';

interface ExportCenterViewProps {
  analysis: AnalysisResponse | null;
  docsCache: Partial<Record<DocGenerationResponse['type'], DocGenerationResponse>>;
  onDocGenerated: (doc: DocGenerationResponse) => void;
  onExported?: (label: string, target: string) => void;
  onToast: (msg: string) => void;
}

export function ExportCenterView({
  analysis,
  docsCache,
  onDocGenerated,
  onExported,
  onToast,
}: ExportCenterViewProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!analysis) {
    return (
      <EmptyState
        icon={<Download className="h-5 w-5" />}
        title="Export Center ready"
        description="Analyze a GitHub repository to download structured Markdown reports, JSON bundles, CSV tables, and Mermaid architecture diagrams."
      />
    );
  }

  const slug = safeSlug(analysis.metadata.fullName);

  const exportMarkdownDoc = async (type: DocGenerationResponse['type']) => {
    setBusyKey(type);
    setError(null);
    try {
      const existing = docsCache[type];
      const doc = existing ?? (await api.generateDoc(analysis.metadata.htmlUrl, type, false, analysis.analysisId));
      if (!existing) onDocGenerated(doc);
      const filename = `${slug}-${doc.filename}`;
      downloadTextFile(filename, doc.markdown, 'text/markdown;charset=utf-8');
      onExported?.(`Exported ${doc.filename}`, analysis.metadata.fullName);
      onToast(`Downloaded ${filename}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const exportsList = [
    {
      id: 'json',
      title: 'Full Analysis Bundle (JSON)',
      desc: 'Metadata, health checks, languages, architecture graph, dependencies, and static findings.',
      icon: FileJson,
      action: () => {
        const { repoContextSummary: _omit, ...clean } = analysis;
        downloadTextFile(`${slug}-analysis.json`, JSON.stringify(clean, null, 2), 'application/json;charset=utf-8');
        onExported?.('Exported JSON bundle', analysis.metadata.fullName);
        onToast('Downloaded JSON analysis bundle');
      },
    },
    {
      id: 'deps-csv',
      title: 'Dependencies Table (CSV)',
      desc: `${analysis.dependencies.items.length} parsed dependencies with versions, scopes, and risk flags.`,
      icon: FileSpreadsheet,
      action: () => {
        downloadTextFile(`${slug}-dependencies.csv`, dependenciesToCsv(analysis), 'text/csv;charset=utf-8');
        onExported?.('Exported dependencies CSV', analysis.metadata.fullName);
        onToast('Downloaded dependencies CSV');
      },
    },
    {
      id: 'security-csv',
      title: 'Security Findings (CSV)',
      desc: `${analysis.securityFindings.length} verified static security findings with CWE and masked snippets.`,
      icon: ShieldAlert,
      action: () => {
        downloadTextFile(`${slug}-security-findings.csv`, findingsToCsv(analysis.securityFindings), 'text/csv;charset=utf-8');
        onExported?.('Exported security CSV', analysis.metadata.fullName);
        onToast('Downloaded security findings CSV');
      },
    },
    {
      id: 'bugs-csv',
      title: 'Bug & Risk Signals (CSV)',
      desc: `${analysis.bugFindings.length} deterministic bug/reliability signals with exact line citations.`,
      icon: FileSpreadsheet,
      action: () => {
        downloadTextFile(`${slug}-bug-signals.csv`, findingsToCsv(analysis.bugFindings), 'text/csv;charset=utf-8');
        onExported?.('Exported bug signals CSV', analysis.metadata.fullName);
        onToast('Downloaded bug signals CSV');
      },
    },
    {
      id: 'mermaid',
      title: 'Architecture Flowchart (.mmd)',
      desc: 'Mermaid diagram syntax derived directly from verified import edges.',
      icon: Network,
      action: () => {
        downloadTextFile(`${slug}-architecture.mmd`, analysis.architecture.mermaid, 'text/plain;charset=utf-8');
        onExported?.('Exported Mermaid diagram', analysis.metadata.fullName);
        onToast('Downloaded Mermaid diagram');
      },
    },
    {
      id: 'onboarding-md',
      title: 'Onboarding Guide (Markdown)',
      desc: 'Verified ONBOARDING.md ready to commit to your repository.',
      icon: FileText,
      loadingKey: 'onboarding',
      action: () => exportMarkdownDoc('onboarding'),
    },
    {
      id: 'arch-md',
      title: 'Architecture Report (Markdown)',
      desc: 'ARCHITECTURE.md with entry points, layer map, imports, and embedded Mermaid.',
      icon: FileText,
      loadingKey: 'architecture',
      action: () => exportMarkdownDoc('architecture'),
    },
    {
      id: 'sec-md',
      title: 'Security Report (Markdown)',
      desc: 'SECURITY_REPORT.md with static score, hygiene checks, and masked findings.',
      icon: ShieldAlert,
      loadingKey: 'security',
      action: () => exportMarkdownDoc('security'),
    },
  ];

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<Download className="h-4 w-4" />}
        title="Export Center"
        subtitle={`Real client-side exports for ${analysis.metadata.fullName}`}
        badge={<OriginBadge origin="verified" />}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const summary = `${analysis.metadata.fullName} | Health: ${analysis.stats.healthScore}/100 | Security: ${analysis.securityScore}/100 | Deps: ${analysis.dependencies.items.length} | Bugs: ${analysis.bugFindings.length} | Sec Findings: ${analysis.securityFindings.length}`;
              if (await copyToClipboard(summary)) onToast('Copied summary to clipboard');
            }}
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Summary
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {exportsList.map((item) => {
          const Icon = item.icon;
          const isLoading = Boolean(item.loadingKey && busyKey === item.loadingKey);
          return (
            <Card key={item.id} className="p-4 flex flex-col justify-between">
              <div>
                <div className="h-9 w-9 rounded-md border border-line bg-subtle flex items-center justify-center text-accent mb-3">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="font-display text-sm font-semibold text-fg">{item.title}</h2>
                <p className="mt-1 text-xs text-fg-muted leading-relaxed">{item.desc}</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="mt-4 w-full"
                loading={isLoading}
                onClick={item.action}
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
