import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Copy, Download, FileText, Sparkles } from 'lucide-react';
import { AnalysisResponse, DocGenerationResponse } from '../types/repo';
import { api } from '../lib/api';
import { copyToClipboard, downloadTextFile } from '../lib/export';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingPanel,
  OriginBadge,
  SectionHeader,
} from '../components/ui/Primitives';

interface DocsGeneratorViewProps {
  analysis: AnalysisResponse | null;
  docsCache: Partial<Record<DocGenerationResponse['type'], DocGenerationResponse>>;
  onDocGenerated: (doc: DocGenerationResponse) => void;
  onToast: (msg: string) => void;
}

const DOC_TYPES: Array<{
  type: DocGenerationResponse['type'];
  label: string;
  file: string;
  desc: string;
}> = [
  { type: 'onboarding', label: 'Onboarding Guide', file: 'ONBOARDING.md', desc: 'Setup, reading order, deps, and checklist.' },
  { type: 'architecture', label: 'Architecture Spec', file: 'ARCHITECTURE.md', desc: 'Entry points, layers, imports, and Mermaid.' },
  { type: 'security', label: 'Security Report', file: 'SECURITY_REPORT.md', desc: 'Hygiene checks, masked findings, and CWEs.' },
  { type: 'overview', label: 'Analysis Brief', file: 'ANALYSIS_REPORT.md', desc: 'Executive snapshot of metrics & health.' },
];

export function DocsGeneratorView({
  analysis,
  docsCache,
  onDocGenerated,
  onToast,
}: DocsGeneratorViewProps) {
  const [selectedType, setSelectedType] = useState<DocGenerationResponse['type']>('onboarding');
  const [useAI, setUseAI] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!analysis) {
    return (
      <EmptyState
        icon={<FileText className="h-5 w-5" />}
        title="Documentation Generator ready"
        description="Analyze a public GitHub repository to generate grounded ONBOARDING.md, ARCHITECTURE.md, SECURITY_REPORT.md, and ANALYSIS_REPORT.md files."
      />
    );
  }

  const activeDoc = docsCache[selectedType] ?? null;

  const generate = async (type: DocGenerationResponse['type']) => {
    setSelectedType(type);
    setLoading(true);
    setError(null);
    try {
      const doc = await api.generateDoc(
        analysis.metadata.htmlUrl,
        type,
        useAI && analysis.aiStatus.configured,
        analysis.analysisId,
      );
      onDocGenerated(doc);
      onToast(`Generated ${doc.filename}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Documentation generation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<FileText className="h-4 w-4" />}
        title="Documentation Generator"
        subtitle="Generate verified Markdown documentation grounded directly in real repository files"
        badge={<OriginBadge origin={activeDoc ? activeDoc.origin : 'verified'} />}
        actions={
          analysis.aiStatus.configured && (
            <label className="inline-flex h-8 items-center gap-2 rounded-md border border-line bg-card px-2.5 text-xs text-fg cursor-pointer">
              <input
                type="checkbox"
                checked={useAI}
                onChange={(e) => setUseAI(e.target.checked)}
                className="accent-secondary"
              />
              <Sparkles className="h-3.5 w-3.5 text-secondary" />
              Enhance with AI
            </label>
          )
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {DOC_TYPES.map((dt) => {
          const isSelected = selectedType === dt.type;
          const isReady = Boolean(docsCache[dt.type]);
          return (
            <Card
              key={dt.type}
              className={`p-4 flex flex-col justify-between ${
                isSelected ? 'border-accent/50 bg-accent-soft/25' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10.5px] text-accent font-medium">{dt.file}</span>
                  {isReady && (
                    <span className="h-2 w-2 rounded-full bg-success" title="Generated" />
                  )}
                </div>
                <h2 className="mt-1.5 font-display text-sm font-semibold text-fg">{dt.label}</h2>
                <p className="mt-1 text-xs text-fg-muted">{dt.desc}</p>
              </div>
              <Button
                variant={isSelected ? 'primary' : 'secondary'}
                size="sm"
                className="mt-4 w-full"
                loading={loading && selectedType === dt.type}
                onClick={() => generate(dt.type)}
              >
                {isReady ? 'Regenerate' : 'Generate'}
              </Button>
            </Card>
          );
        })}
      </div>

      {loading && (
        <LoadingPanel
          title="Building Markdown document…"
          subtitle={`Compiling ${selectedType} report from verified repository data`}
        />
      )}

      {!loading && activeDoc && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-line">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-base font-semibold text-fg">{activeDoc.title}</h3>
                <OriginBadge origin={activeDoc.origin} />
              </div>
              <div className="text-[11px] font-mono text-fg-subtle mt-0.5">
                {activeDoc.filename}
                {activeDoc.provider ? ` · ${activeDoc.provider} (${activeDoc.model})` : ' · Deterministic Verified Report'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  if (await copyToClipboard(activeDoc.markdown)) onToast(`Copied ${activeDoc.filename}`);
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  downloadTextFile(activeDoc.filename, activeDoc.markdown, 'text/markdown;charset=utf-8');
                  onToast(`Downloaded ${activeDoc.filename}`);
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Download .md
              </Button>
            </div>
          </div>

          <div className="md-prose max-h-[600px] overflow-y-auto pr-2">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeDoc.markdown}</ReactMarkdown>
          </div>
        </Card>
      )}
    </div>
  );
}
