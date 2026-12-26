import {
  Compass,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { AnalysisResponse, ViewId } from '../../types/repo';
import { formatCompactNumber } from '../../lib/export';
import { Tooltip } from '../ui/Primitives';
import { NAV_GROUPS, NAV_ITEMS } from './nav';

interface SidebarProps {
  activeView: ViewId;
  onSelect: (view: ViewId) => void;
  analysis: AnalysisResponse | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelect,
  analysis,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleNav = (id: ViewId) => {
    onSelect(id);
    onCloseMobile();
  };

  const countFor = (id: ViewId): string | null => {
    if (!analysis) return null;
    if (id === 'bugs') return String(analysis.bugFindings.length);
    if (id === 'security') return String(analysis.securityFindings.length);
    if (id === 'dependencies') return String(analysis.dependencies.items.length);
    return null;
  };

  const renderInner = (isCollapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col bg-sidebar border-r border-line transition-colors duration-150">
      {/* Brand Row */}
      <div
        className={`flex items-center h-14 border-b border-line shrink-0 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          onClick={() => handleNav('landing')}
          className="flex items-center gap-2.5 text-left min-w-0"
          title="Back to Landing Page"
        >
          <div className="h-7 w-7 rounded-md bg-accent flex items-center justify-center shrink-0">
            <Compass className="h-4 w-4 text-white" />
          </div>
          {!isCollapsed && (
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold tracking-tight text-fg leading-none">
                RepoPilot <span className="text-accent">AI</span>
              </div>
              <div className="text-[10px] font-mono text-fg-subtle mt-0.5 leading-none">
                v2.1 · Workspace
              </div>
            </div>
          )}
        </button>

        {isMobile ? (
          <button
            onClick={onCloseMobile}
            className="rounded-md p-1 text-fg-muted hover:bg-subtle hover:text-fg"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          !isCollapsed && (
            <button
              onClick={onToggleCollapse}
              className="rounded-md p-1 text-fg-subtle hover:bg-subtle hover:text-fg transition-colors"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Navigation Groups */}
      <nav
        className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5"
        aria-label="Primary navigation"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group}>
            {!isCollapsed ? (
              <div className="px-2 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-subtle">
                {group}
              </div>
            ) : (
              <div className="mx-2 mb-2 border-t border-line first:hidden" />
            )}

            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                const count = countFor(item.id);
                return (
                  <Tooltip key={item.id} label={item.label} show={isCollapsed && !isMobile}>
                    <button
                      onClick={() => handleNav(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`relative w-full flex items-center gap-2.5 rounded-md ${
                        isCollapsed ? 'justify-center px-0 py-2' : 'px-2.5 py-1.5'
                      } text-[13px] transition-colors duration-150 ${
                        active
                          ? 'bg-accent-soft text-accent font-medium'
                          : 'text-fg-muted hover:bg-subtle hover:text-fg'
                      }`}
                    >
                      {active && (
                        <span
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-accent"
                          aria-hidden="true"
                        />
                      )}
                      <Icon className="h-4 w-4 shrink-0" />
                      {!isCollapsed && (
                        <>
                          <span className="flex-1 truncate text-left">{item.label}</span>
                          {count !== null && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-mono leading-none ${
                                item.id === 'security' && Number(count) > 0
                                  ? 'bg-danger/10 text-danger'
                                  : 'bg-subtle text-fg-muted border border-line'
                              }`}
                            >
                              {count}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Expand button when collapsed */}
      {!isMobile && isCollapsed && (
        <div className="px-2 pb-2 flex justify-center border-t border-line pt-2">
          <Tooltip label="Expand sidebar" show>
            <button
              onClick={onToggleCollapse}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-fg-muted hover:bg-subtle hover:text-fg transition-colors"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </Tooltip>
        </div>
      )}

      {/* Active Repository Card (when expanded) */}
      {!isCollapsed && (
        <div className="p-3 border-t border-line shrink-0">
          {analysis ? (
            <div className="rounded-md border border-line bg-subtle/60 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-medium text-fg truncate">
                  {analysis.metadata.fullName}
                </span>
                <a
                  href={analysis.metadata.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-fg-subtle hover:text-accent shrink-0"
                  aria-label="Open repository on GitHub"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="mt-1.5 flex items-center gap-2.5 text-[10.5px] font-mono text-fg-muted">
                <span>★ {formatCompactNumber(analysis.metadata.stars)}</span>
                <span>⑂ {formatCompactNumber(analysis.metadata.forks)}</span>
                <span>{analysis.stats.analyzedTreeFiles} files</span>
              </div>
              <div className="mt-2 h-1 rounded-full bg-card overflow-hidden flex border border-line/50">
                {analysis.languages.slice(0, 5).map((lang) => (
                  <div
                    key={lang.language}
                    style={{ width: `${lang.percentage}%`, backgroundColor: lang.color }}
                    title={`${lang.language}: ${lang.percentage}%`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-fg-subtle leading-relaxed px-1">
              Analyze a public GitHub repo to inspect files, dependencies, and risk.
            </p>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[60px]' : 'w-[244px]'
        }`}
      >
        {renderInner(collapsed, false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full shadow-popover">
            {renderInner(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
