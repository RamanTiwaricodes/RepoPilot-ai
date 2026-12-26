import React, { useState } from 'react';
import {
  ArrowRight,
  Compass,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { HealthStatusResponse, ViewId } from '../../types/repo';
import { Badge, Button, Card, ErrorBanner } from '../ui/Primitives';
import { ThemeToggle } from '../ui/ThemeToggle';
import { EXAMPLE_REPOS, NAV_ITEMS } from '../layout/nav';

interface LandingPageProps {
  onLaunchAnalyze: (url: string) => void;
  onEnterWorkspace: (view: ViewId) => void;
  analyzing: boolean;
  error: string | null;
  onClearError: () => void;
  health: HealthStatusResponse | null;
}

export function LandingPage({
  onLaunchAnalyze,
  onEnterWorkspace,
  analyzing,
  error,
  onClearError,
  health,
}: LandingPageProps) {
  const [url, setUrl] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLaunchAnalyze(url);
  };

  const modules = NAV_ITEMS.filter((i) => i.id !== 'dashboard');

  return (
    <div className="min-h-screen bg-app text-fg transition-colors duration-150 relative">
      {/* Subtle architectural grid */}
      <div className="pointer-events-none absolute inset-0 bg-subtle-grid [mask-image:linear-gradient(to_bottom,black,transparent_70%)]" />

      {/* Top Navigation */}
      <header className="relative z-10 border-b border-line bg-sidebar/85 backdrop-blur sticky top-0">
        <div className="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-md bg-accent flex items-center justify-center">
              <Compass className="h-4 w-4 text-white" />
            </div>
            <span className="font-display text-sm font-semibold tracking-tight text-fg">
              RepoPilot <span className="text-accent">AI</span>
            </span>
            <Badge tone="neutral" className="hidden sm:inline-flex font-mono text-[10px]">
              v2.1
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button variant="secondary" size="sm" onClick={() => onEnterWorkspace('dashboard')}>
              Open Workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 max-w-6xl mx-auto px-5 pt-16 sm:pt-20 pb-20">
        <div className="max-w-3xl mx-auto text-center">
          <Badge tone="accent" className="mb-5">
            <ShieldCheck className="h-3 w-3" />
            Verified Static Analysis · Optional Server-Side AI
          </Badge>

          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-fg leading-[1.1]">
            Engineering intelligence for any GitHub repository.
          </h1>

          <p className="mt-4 text-base text-fg-muted max-w-2xl mx-auto leading-relaxed">
            Inspect import-based architecture graphs, detect secrets and bug risks with exact line citations, audit dependency manifests, compare repositories, and export clean engineering documentation.
          </p>

          {/* Search bar */}
          <form onSubmit={handleSubmit} className="mt-8 max-w-xl mx-auto">
            <div className="flex flex-col sm:flex-row gap-2 p-1.5 rounded-lg border border-line bg-card shadow-card">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-subtle" />
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://github.com/expressjs/express"
                  aria-label="GitHub repository URL"
                  className="h-10 w-full bg-transparent pl-9 pr-3 text-sm font-mono text-fg placeholder:text-fg-subtle focus:outline-none"
                />
              </div>
              <Button type="submit" size="lg" loading={analyzing} className="shrink-0">
                {analyzing ? 'Analyzing…' : 'Analyze Repository'}
                {!analyzing && <ArrowRight className="h-4 w-4" />}
              </Button>
            </div>
          </form>

          {error && (
            <div className="mt-4 max-w-xl mx-auto text-left">
              <ErrorBanner message={error} onDismiss={onClearError} />
            </div>
          )}

          <div className="mt-4 flex items-center justify-center gap-1.5 flex-wrap text-xs text-fg-subtle">
            <span>Examples:</span>
            {EXAMPLE_REPOS.map((repo) => (
              <button
                key={repo}
                type="button"
                onClick={() => {
                  const full = `https://github.com/${repo}`;
                  setUrl(full);
                  onLaunchAnalyze(full);
                }}
                className="rounded-md border border-line bg-card px-2 py-0.5 font-mono text-[11px] text-fg-muted hover:border-line-strong hover:text-fg transition-colors"
              >
                {repo}
              </button>
            ))}
          </div>
        </div>

        {/* Principles strip */}
        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-fg">
              <ShieldCheck className="h-4 w-4 text-success" />
              Verified vs. AI Suggestion
            </div>
            <p className="mt-1.5 text-xs text-fg-muted leading-relaxed">
              Every metric, import edge, and static finding is clearly labeled separately from optional AI-generated narratives.
            </p>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-fg">
              <Lock className="h-4 w-4 text-accent" />
              Zero Client-Side Secrets
            </div>
            <p className="mt-1.5 text-xs text-fg-muted leading-relaxed">
              GitHub tokens and AI provider keys remain strictly in server environment variables — never bundled or stored in the browser.
            </p>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-fg">
              <Sparkles className="h-4 w-4 text-secondary" />
              {health?.ai?.configured ? `AI Connected: ${health.ai.provider}` : 'Static-First Reliability'}
            </div>
            <p className="mt-1.5 text-xs text-fg-muted leading-relaxed">
              {health?.ai?.configured
                ? `Active model ${health.ai.model} is ready for grounded explanations, chat, and AI-enhanced reports.`
                : 'Core analysis, architecture graphs, security scans, dependency audits, comparisons, and exports work without any API key.'}
            </p>
          </Card>
        </div>

        {/* Modules Matrix */}
        <section className="mt-16">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-fg">Ten integrated modules</h2>
              <p className="text-sm text-fg-muted mt-0.5">
                Designed for codebase onboarding, security reviews, and architectural due diligence.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onEnterWorkspace('dashboard')}>
              View Dashboard <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  onClick={() => onEnterWorkspace(mod.id)}
                  className="text-left rounded-lg border border-line bg-card p-4 shadow-card hover:border-accent/50 hover:bg-subtle/40 transition-colors duration-150 group"
                >
                  <div className="h-8 w-8 rounded-md border border-line bg-subtle flex items-center justify-center text-fg-muted group-hover:text-accent group-hover:border-accent/30 transition-colors mb-3">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="text-[13px] font-semibold text-fg leading-snug">{mod.label}</div>
                  <p className="mt-1 text-xs text-fg-muted leading-relaxed">{mod.shortDesc}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-16 pt-6 border-t border-line flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-fg-subtle">
          <span>
            RepoPilot AI v2.1 — Originally created for the{' '}
            <span className="text-fg-muted">IBM Bob Hackathon 2026</span>.
          </span>
          <span className="font-mono">MIT License · Open Source</span>
        </footer>
      </main>
    </div>
  );
}
