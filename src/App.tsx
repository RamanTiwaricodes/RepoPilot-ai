import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AnalysisHistoryItem,
  AnalysisResponse,
  ChatTurn,
  DocGenerationResponse,
  HealthStatusResponse,
  RecentRepoEntry,
  ViewId,
} from './types/repo';
import { api } from './lib/api';
import {
  ActivityEvent,
  clearActivity,
  clearRecentRepos,
  loadActivity,
  loadRecentRepos,
  loadSidebarCollapsed,
  recordActivity,
  saveRecentRepo,
  saveSidebarCollapsed,
} from './lib/storage';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { LandingPage } from './components/landing/LandingPage';
import { DashboardSkeleton, ErrorBanner, Toast } from './components/ui/Primitives';
import { CommitBanner } from './components/ui/CommitBanner';
import { DashboardView } from './modules/DashboardView';
import { AnalyzerView } from './modules/AnalyzerView';
import { ExplainerView } from './modules/ExplainerView';
import { ArchitectureView } from './modules/ArchitectureView';
import { BugDetectorView } from './modules/BugDetectorView';
import { SecurityView } from './modules/SecurityView';
import { DependencyView } from './modules/DependencyView';
import { ChatView } from './modules/ChatView';
import { DocsGeneratorView } from './modules/DocsGeneratorView';
import { CompareView } from './modules/CompareView';
import { ExportCenterView } from './modules/ExportCenterView';

export function App() {
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [repoUrl, setRepoUrl] = useState('');
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatusResponse | null>(null);
  const [recentRepos, setRecentRepos] = useState<RecentRepoEntry[]>(() => loadRecentRepos());
  const [analysisHistory, setAnalysisHistory] = useState<AnalysisHistoryItem[]>([]);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [activity, setActivity] = useState<ActivityEvent[]>(() => loadActivity());
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => loadSidebarCollapsed());
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatTurn[]>([]);
  const [docsCache, setDocsCache] = useState<Partial<Record<DocGenerationResponse['type'], DocGenerationResponse>>>({});
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const pushActivity = useCallback((event: Omit<ActivityEvent, 'id' | 'timestamp'>) => {
    setActivity(recordActivity(event));
  }, []);

  const handleToggleCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      saveSidebarCollapsed(next);
      return next;
    });
  }, []);

  const refreshHistory = useCallback(async (repoFullName?: string) => {
    try {
      const res = await api.listAnalyses(repoFullName, 50);
      setAnalysisHistory(res.items);
    } catch {
      // Ignore transient history fetch errors
    }
  }, []);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => {
        // Backend may still be booting
      });
    refreshHistory();
  }, [refreshHistory]);

  const handleAnalyze = useCallback(
    async (urlOverride?: string, forceRefresh = false) => {
      const target = (urlOverride ?? repoUrl).trim();
      if (!target) {
        setError('Please enter a GitHub repository URL or owner/repo shorthand.');
        return;
      }

      setRepoUrl(target);
      setError(null);
      setAnalyzing(true);

      try {
        const result = await api.analyze(target, {
          maxFilesToScan: 24,
          includeAI: true,
          forceRefresh,
        });
        setAnalysis(result);
        setSelectedFilePath(result.sampleFiles[0] ?? result.architecture.entryPoints[0]?.file ?? null);
        setChatMessages([]);
        setDocsCache({});
        setHealth((prev) =>
          prev ? { ...prev, github: result.rateLimit, ai: result.aiStatus } : null,
        );
        setRecentRepos(
          saveRecentRepo({
            fullName: result.metadata.fullName,
            htmlUrl: result.metadata.htmlUrl,
            language: result.metadata.language,
            stars: result.metadata.stars,
            healthScore: result.stats.healthScore,
            analyzedAt: result.analyzedAt,
          }),
        );
        pushActivity({
          action: result.cached ? 'Loaded versioned analysis' : 'Analyzed repository',
          target: result.commit
            ? `${result.metadata.fullName} @ ${result.commit.shortSha}`
            : result.metadata.fullName,
          detail: `Health ${result.stats.healthScore}/100`,
          kind: 'analyze',
        });

        refreshHistory(result.metadata.fullName);

        if (activeView === 'landing') {
          setActiveView('dashboard');
        }
        showToast(
          result.cached
            ? `Loaded ${result.metadata.fullName}${result.commit ? ` @ ${result.commit.shortSha}` : ''}`
            : `Analyzed ${result.metadata.fullName}${result.commit ? ` @ ${result.commit.shortSha}` : ''}`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to analyze repository.');
      } finally {
        setAnalyzing(false);
      }
    },
    [repoUrl, activeView, showToast, pushActivity, refreshHistory],
  );

  const handleLoadHistoryAnalysis = useCallback(
    async (analysisId: string) => {
      setError(null);
      setAnalyzing(true);
      try {
        const snapshot = await api.getAnalysis(analysisId);
        setAnalysis(snapshot);
        setRepoUrl(snapshot.metadata.htmlUrl);
        setSelectedFilePath(
          snapshot.sampleFiles[0] ?? snapshot.architecture.entryPoints[0]?.file ?? null,
        );
        setChatMessages([]);
        setDocsCache({});
        refreshHistory(snapshot.metadata.fullName);
        pushActivity({
          action: 'Opened historical analysis',
          target: snapshot.commit
            ? `${snapshot.metadata.fullName} @ ${snapshot.commit.shortSha}`
            : snapshot.metadata.fullName,
          detail: new Date(snapshot.analyzedAt).toLocaleDateString(),
          kind: 'analyze',
        });
        showToast(
          snapshot.commit
            ? `Loaded snapshot @ ${snapshot.commit.shortSha}`
            : `Loaded legacy snapshot`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load historical analysis.');
      } finally {
        setAnalyzing(false);
      }
    },
    [pushActivity, refreshHistory, showToast],
  );

  const handleCheckCommitStatus = useCallback(async () => {
    if (!analysis) return;
    setCheckingStatus(true);
    setError(null);
    try {
      const status = await api.checkAnalysisStatus(analysis.analysisId);
      setAnalysis((prev) =>
        prev && prev.analysisId === status.analysisId
          ? {
              ...prev,
              latestCommitSha: status.latestSha,
              isOutdated: status.isOutdated,
              rateLimit: status.rateLimit,
            }
          : prev,
      );
      setHealth((prev) => (prev ? { ...prev, github: status.rateLimit } : null));
      refreshHistory(analysis.metadata.fullName);
      if (status.isOutdated) {
        showToast(
          `Newer commit detected: ${status.latestShortSha} (current: ${status.analyzedShortSha || 'legacy'})`,
        );
      } else {
        showToast('Analysis matches latest branch HEAD');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to check repository HEAD.');
    } finally {
      setCheckingStatus(false);
    }
  }, [analysis, refreshHistory, showToast]);

  const handleInspectFile = useCallback(
    (filePath: string) => {
      setSelectedFilePath(filePath);
      setActiveView('explainer');
      if (analysis) {
        pushActivity({
          action: 'Inspected file',
          target: filePath,
          detail: analysis.metadata.fullName,
          kind: 'inspect',
        });
      }
    },
    [analysis, pushActivity],
  );

  const handleDocGenerated = useCallback(
    (doc: DocGenerationResponse) => {
      setDocsCache((prev) => ({ ...prev, [doc.type]: doc }));
      pushActivity({
        action: `Generated ${doc.filename}`,
        target: analysis?.metadata.fullName ?? doc.title,
        detail: doc.origin,
        kind: 'doc',
      });
    },
    [analysis, pushActivity],
  );

  const handleClearRecent = useCallback(() => {
    clearRecentRepos();
    setRecentRepos([]);
    showToast('Cleared recent repositories');
  }, [showToast]);

  const handleClearActivity = useCallback(() => {
    clearActivity();
    setActivity([]);
    showToast('Cleared recent activity');
  }, [showToast]);

  if (activeView === 'landing') {
    return (
      <>
        <LandingPage
          onLaunchAnalyze={(url) => handleAnalyze(url)}
          onEnterWorkspace={(view) => setActiveView(view)}
          analyzing={analyzing}
          error={error}
          onClearError={() => setError(null)}
          health={health}
        />
        <Toast message={toast} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-app text-fg flex transition-colors duration-150">
      <Sidebar
        activeView={activeView}
        onSelect={setActiveView}
        analysis={analysis}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <TopBar
          repoUrl={repoUrl}
          onRepoUrlChange={setRepoUrl}
          onAnalyze={handleAnalyze}
          analyzing={analyzing}
          analysis={analysis}
          activeView={activeView}
          health={health}
          onOpenMobile={() => setMobileOpen(true)}
          onGoHome={() => setActiveView('landing')}
        />

        <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6 max-w-[1380px] w-full mx-auto min-w-0">
          {error && (
            <div className="mb-5">
              <ErrorBanner message={error} onDismiss={() => setError(null)} />
            </div>
          )}

          {analysis && !analyzing && activeView !== 'compare' && (
            <div className="mb-5">
              <CommitBanner
                analysis={analysis}
                history={analysisHistory}
                checkingStatus={checkingStatus}
                loadingAnalysis={analyzing}
                onCheckStatus={handleCheckCommitStatus}
                onAnalyzeLatest={() => handleAnalyze(analysis.metadata.htmlUrl, true)}
                onSelectHistory={handleLoadHistoryAnalysis}
                onToast={showToast}
              />
            </div>
          )}

          {analyzing ? (
            <DashboardSkeleton />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeView}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
              >
                {activeView === 'dashboard' && (
                  <DashboardView
                    analysis={analysis}
                    recentRepos={recentRepos}
                    activity={activity}
                    analyzing={analyzing}
                    onAnalyze={(u) => handleAnalyze(u)}
                    onClearRecent={handleClearRecent}
                    onClearActivity={handleClearActivity}
                    onNavigate={setActiveView}
                  />
                )}
                {activeView === 'analyzer' && (
                  <AnalyzerView analysis={analysis} onInspectFile={handleInspectFile} />
                )}
                {activeView === 'explainer' && (
                  <ExplainerView
                    analysis={analysis}
                    selectedFilePath={selectedFilePath}
                    onSelectFilePath={setSelectedFilePath}
                  />
                )}
                {activeView === 'architecture' && (
                  <ArchitectureView
                    analysis={analysis}
                    onInspectFile={handleInspectFile}
                    onToast={showToast}
                  />
                )}
                {activeView === 'bugs' && (
                  <BugDetectorView analysis={analysis} onInspectFile={handleInspectFile} />
                )}
                {activeView === 'security' && (
                  <SecurityView analysis={analysis} onInspectFile={handleInspectFile} />
                )}
                {activeView === 'dependencies' && (
                  <DependencyView analysis={analysis} onToast={showToast} />
                )}
                {activeView === 'chat' && (
                  <ChatView
                    analysis={analysis}
                    messages={chatMessages}
                    onMessagesChange={setChatMessages}
                  />
                )}
                {activeView === 'docs' && (
                  <DocsGeneratorView
                    analysis={analysis}
                    docsCache={docsCache}
                    onDocGenerated={handleDocGenerated}
                    onToast={showToast}
                  />
                )}
                {activeView === 'compare' && (
                  <CompareView
                    analysis={analysis}
                    onCompared={(left, right) =>
                      pushActivity({
                        action: 'Compared repositories',
                        target: `${left} vs ${right}`,
                        detail: 'Verified benchmark',
                        kind: 'compare',
                      })
                    }
                  />
                )}
                {activeView === 'export' && (
                  <ExportCenterView
                    analysis={analysis}
                    docsCache={docsCache}
                    onDocGenerated={handleDocGenerated}
                    onExported={(label, target) =>
                      pushActivity({
                        action: label,
                        target,
                        detail: 'Client download',
                        kind: 'export',
                      })
                    }
                    onToast={showToast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      <Toast message={toast} />
    </div>
  );
}

export default App;
