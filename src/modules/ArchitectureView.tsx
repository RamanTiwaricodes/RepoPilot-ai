import { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Maximize2,
  Network,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnalysisResponse, ArchNode } from '../types/repo';
import { copyToClipboard, downloadTextFile, safeSlug } from '../lib/export';
import { useTheme } from '../lib/theme';
import {
  Button,
  Card,
  EmptyState,
  OriginBadge,
  SectionHeader,
} from '../components/ui/Primitives';

interface ArchitectureViewProps {
  analysis: AnalysisResponse | null;
  onInspectFile: (path: string) => void;
  onToast: (msg: string) => void;
}

const DARK_LAYER_COLORS: Record<ArchNode['layer'], { fill: string; stroke: string; text: string }> = {
  entry: { fill: '#172554', stroke: '#648BFF', text: '#DBEAFE' },
  ui: { fill: '#2E1065', stroke: '#8B7CFF', text: '#EDE9FE' },
  api: { fill: '#164E63', stroke: '#22D3EE', text: '#CFFAFE' },
  service: { fill: '#064E3B', stroke: '#34D399', text: '#D1FAE5' },
  data: { fill: '#451A03', stroke: '#FBBF24', text: '#FEF3C7' },
  config: { fill: '#1E293B', stroke: '#94A3B8', text: '#E2E8F0' },
  test: { fill: '#4C0519', stroke: '#FB7185', text: '#FFE4E6' },
  module: { fill: '#111C31', stroke: '#648BFF', text: '#F1F5F9' },
};

const LIGHT_LAYER_COLORS: Record<ArchNode['layer'], { fill: string; stroke: string; text: string }> = {
  entry: { fill: '#EFF4FF', stroke: '#4267E8', text: '#1E3A8A' },
  ui: { fill: '#F3F0FF', stroke: '#7562D9', text: '#4C1D95' },
  api: { fill: '#ECFEFF', stroke: '#0891B2', text: '#155E75' },
  service: { fill: '#ECFDF5', stroke: '#059669', text: '#065F46' },
  data: { fill: '#FFFBEB', stroke: '#D97706', text: '#92400E' },
  config: { fill: '#F1F5F9', stroke: '#64748B', text: '#334155' },
  test: { fill: '#FFF1F2', stroke: '#E11D48', text: '#9F1239' },
  module: { fill: '#FFFFFF', stroke: '#4267E8', text: '#172033' },
};

const LAYER_ORDER: ArchNode['layer'][] = [
  'entry',
  'ui',
  'api',
  'service',
  'data',
  'module',
  'config',
  'test',
];

export function ArchitectureView({ analysis, onInspectFile, onToast }: ArchitectureViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [showMermaid, setShowMermaid] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const palette = isDark ? DARK_LAYER_COLORS : LIGHT_LAYER_COLORS;

  const layout = useMemo(() => {
    if (!analysis) return { positioned: [], width: 920, height: 480 };
    const nodes = analysis.architecture.nodes;
    const grouped = new Map<ArchNode['layer'], ArchNode[]>();
    for (const node of nodes) {
      const list = grouped.get(node.layer) ?? [];
      list.push(node);
      grouped.set(node.layer, list);
    }

    const activeLayers = LAYER_ORDER.filter((l) => (grouped.get(l)?.length ?? 0) > 0);
    const colGap = 215;
    const rowGap = 76;
    const padX = 110;
    const padY = 60;
    const maxRows = Math.max(1, ...activeLayers.map((l) => grouped.get(l)?.length ?? 0));
    const width = Math.max(760, activeLayers.length * colGap + padX);
    const height = Math.max(360, maxRows * rowGap + padY * 2);

    const positioned: Array<ArchNode & { x: number; y: number }> = [];
    activeLayers.forEach((layer, colIdx) => {
      const list = grouped.get(layer) ?? [];
      const colHeight = (list.length - 1) * rowGap;
      const startY = (height - colHeight) / 2;
      list.forEach((node, rowIdx) => {
        positioned.push({
          ...node,
          x: padX + colIdx * colGap,
          y: startY + rowIdx * rowGap,
        });
      });
    });

    return { positioned, width, height };
  }, [analysis]);

  if (!analysis) {
    return (
      <EmptyState
        icon={<Network className="h-5 w-5" />}
        title="Architecture Visualizer ready"
        description="Analyze a GitHub repository to explore an interactive, theme-aware dependency graph built directly from parsed import statements."
      />
    );
  }

  const nodeById = new Map(layout.positioned.map((n) => [n.id, n]));
  const selectedNode = selectedId ? nodeById.get(selectedId) ?? null : null;
  const { edges, entryPoints, layers, mermaid } = analysis.architecture;

  const connectedEdges = selectedNode
    ? edges.filter((e) => e.from === selectedNode.id || e.to === selectedNode.id)
    : [];

  const exportSvg = () => {
    if (!svgRef.current) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    downloadTextFile(`${safeSlug(analysis.metadata.fullName)}-architecture.svg`, xml, 'image/svg+xml;charset=utf-8');
    onToast('Downloaded architecture SVG');
  };

  const edgeBaseColor = isDark ? '#384966' : '#CBD5E1';
  const edgeActiveColor = isDark ? '#648BFF' : '#4267E8';
  const subTextColor = isDark ? '#94A3B8' : '#68758A';

  return (
    <div className="space-y-5">
      <SectionHeader
        icon={<Network className="h-4 w-4" />}
        title="Architecture Visualizer"
        subtitle={`Verified import graph across ${analysis.architecture.scannedFiles} scanned files (${layout.positioned.length} nodes · ${edges.length} edges)`}
        badge={<OriginBadge origin="verified" />}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="secondary" size="sm" onClick={() => setShowMermaid((v) => !v)}>
              {showMermaid ? 'Show Graph' : 'Mermaid Syntax'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                if (await copyToClipboard(mermaid)) onToast('Copied Mermaid diagram');
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Mermaid
            </Button>
            <Button variant="secondary" size="sm" onClick={exportSvg}>
              <Download className="h-3.5 w-3.5" />
              SVG
            </Button>
          </div>
        }
      />

      {showMermaid ? (
        <Card>
          <div className="text-xs font-medium text-fg-muted mb-2">Generated Mermaid Flowchart</div>
          <pre className="rounded-md bg-code border border-line p-4 font-mono text-xs text-fg overflow-x-auto">
            {mermaid}
          </pre>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <Card className="xl:col-span-9 p-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 flex-wrap px-4 py-2 border-b border-line bg-subtle/60">
              <div className="flex items-center gap-3 flex-wrap">
                {layers.slice(0, 6).map((l) => {
                  const style = palette[l.name as ArchNode['layer']] ?? palette.module;
                  return (
                    <span key={l.name} className="inline-flex items-center gap-1.5 text-[11px] font-mono text-fg-muted">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: style.stroke }}
                      />
                      {l.name} ({l.count})
                    </span>
                  );
                })}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                  className="p-1.5 rounded-md text-fg-muted hover:bg-hover hover:text-fg"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="text-[11px] font-mono text-fg-muted w-10 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                  className="p-1.5 rounded-md text-fg-muted hover:bg-hover hover:text-fg"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setZoom(1)}
                  className="p-1.5 rounded-md text-fg-muted hover:bg-hover hover:text-fg"
                  aria-label="Reset zoom"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="overflow-auto bg-code max-h-[540px] p-4">
              {layout.positioned.length > 0 ? (
                <svg
                  ref={svgRef}
                  width={layout.width * zoom}
                  height={layout.height * zoom}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  className="select-none"
                >
                  <defs>
                    <marker
                      id="arrow-base"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill={edgeBaseColor} />
                    </marker>
                    <marker
                      id="arrow-accent"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill={edgeActiveColor} />
                    </marker>
                  </defs>

                  {edges.map((edge) => {
                    const a = nodeById.get(edge.from);
                    const b = nodeById.get(edge.to);
                    if (!a || !b) return null;
                    const highlighted = selectedId === edge.from || selectedId === edge.to;
                    const dimmed = selectedId !== null && !highlighted;
                    const mx = (a.x + b.x) / 2;
                    return (
                      <path
                        key={`${edge.from}->${edge.to}`}
                        d={`M ${a.x + 74} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x - 78} ${b.y}`}
                        fill="none"
                        stroke={highlighted ? edgeActiveColor : edgeBaseColor}
                        strokeWidth={highlighted ? 2 : 1.25}
                        strokeOpacity={dimmed ? 0.2 : highlighted ? 1 : 0.85}
                        markerEnd={highlighted ? 'url(#arrow-accent)' : 'url(#arrow-base)'}
                      />
                    );
                  })}

                  {layout.positioned.map((node) => {
                    const style = palette[node.layer] ?? palette.module;
                    const isSelected = selectedId === node.id;
                    const isNeighbor =
                      selectedId !== null &&
                      edges.some(
                        (e) =>
                          (e.from === selectedId && e.to === node.id) ||
                          (e.to === selectedId && e.from === node.id),
                      );
                    const dimmed = selectedId !== null && !isSelected && !isNeighbor;

                    return (
                      <g
                        key={node.id}
                        transform={`translate(${node.x - 76}, ${node.y - 22})`}
                        onClick={() => setSelectedId(isSelected ? null : node.id)}
                        style={{ cursor: 'pointer', opacity: dimmed ? 0.28 : 1 }}
                      >
                        <rect
                          width="152"
                          height="44"
                          rx="8"
                          fill={style.fill}
                          stroke={isSelected ? (isDark ? '#F1F5F9' : '#172033') : style.stroke}
                          strokeWidth={isSelected ? 2 : 1.25}
                        />
                        <text
                          x="76"
                          y="19"
                          textAnchor="middle"
                          fill={style.text}
                          fontSize="11"
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {node.label.length > 18 ? `${node.label.slice(0, 16)}…` : node.label}
                        </text>
                        <text
                          x="76"
                          y="33"
                          textAnchor="middle"
                          fill={subTextColor}
                          fontSize="9"
                          fontFamily="Inter, sans-serif"
                        >
                          {node.layer} · {node.connections} link{node.connections === 1 ? '' : 's'}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              ) : (
                <div className="py-16 text-center text-sm text-fg-subtle">
                  No source modules were resolved for graph rendering.
                </div>
              )}
            </div>
          </Card>

          <Card className="xl:col-span-3 flex flex-col">
            <h2 className="font-display text-sm font-semibold text-fg mb-3">
              {selectedNode ? 'Module Inspector' : 'Select a node'}
            </h2>

            {selectedNode ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-md bg-subtle/60 border border-line p-3">
                  <div className="font-mono text-fg break-all font-medium">{selectedNode.path}</div>
                  <div className="mt-1.5 text-fg-muted">
                    Layer: <span className="text-accent capitalize">{selectedNode.layer}</span> · Links: {selectedNode.connections}
                  </div>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => onInspectFile(selectedNode.path)}
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  Explain This File
                </Button>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2">
                    Verified Edges ({connectedEdges.length})
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-1.5">
                    {connectedEdges.map((edge) => {
                      const isOutgoing = edge.from === selectedNode.id;
                      const other = isOutgoing ? edge.to : edge.from;
                      return (
                        <div
                          key={`${edge.from}->${edge.to}`}
                          className="rounded-md bg-subtle/60 border border-line p-2"
                        >
                          <div className="text-[10px] text-fg-subtle">
                            {isOutgoing ? 'Imports →' : '← Imported by'}
                          </div>
                          <div className="font-mono text-[11px] text-fg break-all">{other}</div>
                          <div className="font-mono text-[9.5px] text-fg-subtle mt-0.5 truncate">
                            L{edge.line}: {edge.importStatement}
                          </div>
                          {edge.permalink && (
                            <a
                              href={edge.permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-[10px] text-accent hover:underline"
                            >
                              <ExternalLink className="h-2.5 w-2.5" />
                              Commit line {edge.line}
                            </a>
                          )}
                        </div>
                      );
                    })}
                    {connectedEdges.length === 0 && (
                      <div className="text-[11px] text-fg-subtle">
                        No internal relative imports linked to this node in sampled files.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs text-fg-muted">
                <p>Click any node in the graph to highlight its incoming and outgoing verified import edges.</p>
                {entryPoints.length > 0 && (
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-warning mb-2">
                      Detected Entry Points
                    </div>
                    <div className="space-y-1.5">
                      {entryPoints.map((ep) => (
                        <button
                          key={ep.file}
                          onClick={() => onInspectFile(ep.file)}
                          className="w-full text-left rounded-md bg-subtle/60 border border-line p-2.5 hover:border-accent/50 transition-colors"
                        >
                          <div className="font-mono text-[11px] font-medium text-fg">{ep.file}</div>
                          <div className="text-[10px] text-fg-subtle mt-0.5">{ep.reason}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
