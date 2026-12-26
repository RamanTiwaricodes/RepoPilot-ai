import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  History,
  RefreshCw,
} from 'lucide-react';
import { AnalysisHistoryItem, AnalysisResponse } from '../../types/repo';
import { copyToClipboard } from '../../lib/export';
import { Badge, Button, Modal } from './Primitives';

interface CommitBannerProps {
  analysis: AnalysisResponse;
  history: AnalysisHistoryItem[];
  checkingStatus: boolean;
  loadingAnalysis: boolean;
  onCheckStatus: () => void;
  onAnalyzeLatest: () => void;
  onSelectHistory: (analysisId: string) => void;
  onToast: (msg: string) => void;
}

export function CommitBanner({
  analysis,
  history,
  checkingStatus,
  loadingAnalysis,
  onCheckStatus,
  onAnalyzeLatest,
  onSelectHistory,
  onToast,
}: CommitBannerProps) {
  const [copied, setCopied] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const commit = analysis.commit;
  const branch = commit?.branch || analysis.metadata.defaultBranch;
  const analyzedDate = new Date(analysis.analyzedAt).toLocaleString();
  const repoHistory = history.filter(
    (h) => h.fullName.toLowerCase() === analysis.metadata.fullName.toLowerCase(),
  );

  const handleCopySha = async () => {
    if (!commit?.sha) return;
    if (await copyToClipboard(commit.sha)) {
      setCopied(true);
      onToast(`Copied commit SHA ${commit.shortSha}`);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <>
      <div
        className={`rounded-lg border px-3.5 py-2.5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between ${
          analysis.isOutdated
            ? 'border-warning/40 bg-warning/[0.08]'
            : 'border-line bg-card'
        } shadow-card`}
      >
        <div className="flex items-center gap-2.5 flex-wrap min-w-0 text-xs">
          {/* Status badge */}
          {analysis.isLegacy || !commit ? (
            <Badge tone="neutral">Legacy · No SHA</Badge>
          ) : analysis.isOutdated ? (
            <Badge tone="warning">
              <AlertTriangle className="h-3 w-3" />
              Outdated
            </Badge>
          ) : analysis.isHistorical ? (
            <Badge tone="secondary">
              <History className="h-3 w-3" />
              Historical Snapshot
            </Badge>
          ) : (
            <Badge tone="success">
              <GitCommitHorizontal className="h-3 w-3" />
              Latest Analyzed
            </Badge>
          )}

          {/* Shortened SHA + copy full SHA */}
          {commit && (
            <div className="inline-flex items-center rounded-md border border-line bg-subtle overflow-hidden">
              <span
                className="px-2 py-0.5 font-mono text-[11px] font-medium text-fg"
                title={commit.sha}
              >
                {commit.shortSha}
              </span>
              <button
                type="button"
                onClick={handleCopySha}
                className="px-1.5 py-0.5 border-l border-line text-fg-muted hover:text-accent hover:bg-hover transition-colors"
                title="Copy full commit SHA"
                aria-label="Copy full commit SHA"
              >
                {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
              </button>
              <a
                href={commit.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="px-1.5 py-0.5 border-l border-line text-fg-muted hover:text-accent hover:bg-hover transition-colors"
                title="View commit on GitHub"
                aria-label="View commit on GitHub"
              >
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {/* Branch */}
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-fg-muted">
            <GitBranch className="h-3 w-3" />
            {branch}
          </span>

          {/* Timestamp */}
          <span className="inline-flex items-center gap-1 text-[11px] text-fg-subtle">
            <Clock className="h-3 w-3" />
            {analyzedDate}
          </span>

          {/* Outdated HEAD delta notice */}
          {analysis.isOutdated && analysis.latestCommitSha && (
            <span className="text-[11px] text-warning font-medium">
              Newer HEAD available:{' '}
              <code className="font-mono bg-card/80 px-1 py-0.5 rounded border border-warning/30">
                {analysis.latestCommitSha.slice(0, 7)}
              </code>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button
            variant="ghost"
            size="sm"
            onClick={onCheckStatus}
            loading={checkingStatus}
            className="h-7 px-2 text-xs"
            title="Check GitHub for newer commits on this branch"
          >
            <RefreshCw className="h-3 w-3" />
            Check HEAD
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setHistoryOpen(true)}
            className="h-7 px-2.5 text-xs"
          >
            <History className="h-3 w-3" />
            History ({repoHistory.length || 1})
          </Button>

          {(analysis.isOutdated || analysis.isHistorical) && (
            <Button
              size="sm"
              loading={loadingAnalysis}
              onClick={onAnalyzeLatest}
              className="h-7 px-2.5 text-xs"
            >
              Analyze Latest
            </Button>
          )}
        </div>
      </div>

      {/* Analysis History Modal */}
      <Modal
        open={historyOpen}
        title={`Analysis History — ${analysis.metadata.fullName}`}
        onClose={() => setHistoryOpen(false)}
      >
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {repoHistory.length === 0 ? (
            <p className="text-xs text-fg-muted py-4 text-center">
              No previous analyses recorded yet for this repository.
            </p>
          ) : (
            repoHistory.map((item) => {
              const isCurrent = item.id === analysis.analysisId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectHistory(item.id);
                    setHistoryOpen(false);
                  }}
                  className={`w-full rounded-md border p-3 text-left transition-colors ${
                    isCurrent
                      ? 'border-accent/50 bg-accent-soft/50'
                      : 'border-line bg-subtle/40 hover:border-line-strong hover:bg-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <code className="font-mono text-xs font-semibold text-fg">
                        {item.shortSha || 'legacy'}
                      </code>
                      <span className="font-mono text-[10.5px] text-fg-subtle">
                        {item.branch}
                      </span>
                      {item.isLegacy ? (
                        <Badge tone="neutral" className="text-[9.5px] py-0">Legacy</Badge>
                      ) : item.isOutdated ? (
                        <Badge tone="warning" className="text-[9.5px] py-0">Outdated</Badge>
                      ) : item.isLatestAnalyzed ? (
                        <Badge tone="success" className="text-[9.5px] py-0">Latest</Badge>
                      ) : (
                        <Badge tone="secondary" className="text-[9.5px] py-0">Historical</Badge>
                      )}
                      {isCurrent && (
                        <Badge tone="accent" className="text-[9.5px] py-0">Viewing</Badge>
                      )}
                    </div>
                    <span className="text-[10.5px] text-fg-subtle">
                      {new Date(item.analyzedAt).toLocaleString()}
                    </span>
                  </div>

                  {item.commitMessage && (
                    <div className="mt-1 text-xs text-fg-muted truncate">
                      {item.commitMessage}
                    </div>
                  )}

                  <div className="mt-2 flex items-center gap-3 text-[11px] font-mono text-fg-subtle">
                    <span>Health {item.healthScore}</span>
                    <span>Security {item.securityScore}</span>
                    <span>{item.bugCount} bugs</span>
                    <span>{item.securityCount} sec</span>
                    <span>{item.dependencyCount} deps</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </Modal>
    </>
  );
}
