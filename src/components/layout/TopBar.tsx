import React from 'react';
import {
  ChevronRight,
  Compass,
  Github,
  Menu,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AnalysisResponse, HealthStatusResponse, ViewId } from '../../types/repo';
import { Badge, Button } from '../ui/Primitives';
import { ThemeToggle } from '../ui/ThemeToggle';
import { NAV_ITEMS } from './nav';

interface TopBarProps {
  repoUrl: string;
  onRepoUrlChange: (val: string) => void;
  onAnalyze: (urlOverride?: string, forceRefresh?: boolean) => void;
  analyzing: boolean;
  analysis: AnalysisResponse | null;
  activeView: ViewId;
  health: HealthStatusResponse | null;
  onOpenMobile: () => void;
  onGoHome: () => void;
}

export function TopBar({
  repoUrl,
  onRepoUrlChange,
  onAnalyze,
  analyzing,
  analysis,
  activeView,
  health,
  onOpenMobile,
  onGoHome,
}: TopBarProps) {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAnalyze();
  };

  const currentNav = NAV_ITEMS.find((item) => item.id === activeView);
  const ghRemaining = health?.github?.remaining;
  const ghLimit = health?.github?.limit;

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-line bg-sidebar/95 backdrop-blur px-4 lg:px-6 flex items-center justify-between gap-3 transition-colors duration-150">
      {/* Left: Mobile menu + Breadcrumb */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onOpenMobile}
          className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-card text-fg-muted hover:bg-subtle hover:text-fg shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          onClick={onGoHome}
          className="lg:hidden inline-flex items-center gap-1.5 shrink-0"
          aria-label="RepoPilot AI Home"
        >
          <div className="h-6 w-6 rounded-md bg-accent flex items-center justify-center">
            <Compass className="h-3.5 w-3.5 text-white" />
          </div>
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs min-w-0"
        >
          <button
            onClick={onGoHome}
            className="hidden sm:inline text-fg-subtle hover:text-fg transition-colors whitespace-nowrap"
          >
            RepoPilot AI
          </button>
          <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-fg-subtle shrink-0" />
          <span className="font-medium text-fg truncate">
            {currentNav?.label ?? 'Workspace'}
          </span>
          {analysis && (
            <>
              <ChevronRight className="hidden md:inline h-3.5 w-3.5 text-fg-subtle shrink-0" />
              <span className="hidden md:inline font-mono text-[11px] text-fg-muted truncate max-w-[200px]">
                {analysis.metadata.fullName}
              </span>
            </>
          )}
        </nav>
      </div>

      {/* Right: Quick Repo Input + Status Pills + Theme Switcher */}
      <div className="flex items-center gap-2 shrink-0">
        <form
          onSubmit={handleSubmit}
          className="hidden md:flex items-center gap-1.5"
        >
          <div className="relative w-52 lg:w-64 xl:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-fg-subtle" />
            <input
              type="text"
              value={repoUrl}
              onChange={(e) => onRepoUrlChange(e.target.value)}
              placeholder="owner/repo or GitHub URL"
              aria-label="GitHub repository URL"
              className="h-8 w-full rounded-md border border-line bg-app pl-8 pr-2.5 text-xs font-mono text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 transition-colors"
            />
          </div>
          <Button type="submit" size="sm" loading={analyzing}>
            {analyzing ? 'Scanning' : 'Analyze'}
          </Button>
          {analysis && !analyzing && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="px-2"
              onClick={() => onAnalyze(undefined, true)}
              title="Re-fetch fresh data from GitHub"
              aria-label="Refresh analysis"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          )}
        </form>

        <div className="hidden xl:flex items-center gap-1.5 pl-1 border-l border-line">
          {health?.ai?.configured ? (
            <Badge tone="secondary">
              <Sparkles className="h-3 w-3" />
              {health.ai.provider}
            </Badge>
          ) : (
            <Badge tone="success" className="hidden 2xl:inline-flex">
              <ShieldCheck className="h-3 w-3" />
              Static Engine
            </Badge>
          )}

          <span
            className="inline-flex items-center gap-1 rounded-md border border-line bg-subtle px-2 py-0.5 text-[11px] font-mono text-fg-muted"
            title={
              health?.github?.authenticated
                ? 'Authenticated GitHub token active (5,000 req/hr)'
                : 'Unauthenticated GitHub limit (60 req/hr). Set GITHUB_TOKEN in .env for 5,000 req/hr.'
            }
          >
            <Github className="h-3 w-3" />
            {ghRemaining !== null && ghRemaining !== undefined && ghLimit
              ? `${ghRemaining}/${ghLimit}`
              : ghLimit
                ? `${ghLimit}/hr`
                : 'GitHub'}
          </span>
        </div>

        <ThemeToggle />
      </div>
    </header>
  );
}
