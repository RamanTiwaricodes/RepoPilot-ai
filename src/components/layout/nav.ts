import {
  Bug,
  Download,
  FileCode2,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  MessageSquareCode,
  Network,
  Package,
  Radar,
  ShieldAlert,
} from 'lucide-react';
import React from 'react';
import { ViewId } from '../../types/repo';

export type NavGroup =
  | 'OVERVIEW'
  | 'CODE INTELLIGENCE'
  | 'SECURITY & DEPENDENCIES'
  | 'AI WORKSPACE';

export interface NavItem {
  id: ViewId;
  label: string;
  shortDesc: string;
  group: NavGroup;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_GROUPS: NavGroup[] = [
  'OVERVIEW',
  'CODE INTELLIGENCE',
  'SECURITY & DEPENDENCIES',
  'AI WORKSPACE',
];

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortDesc: 'Workspace overview & health', group: 'OVERVIEW', icon: LayoutDashboard },
  { id: 'analyzer', label: 'Repository Analyzer', shortDesc: 'Metadata, tree & hygiene', group: 'OVERVIEW', icon: Radar },
  { id: 'explainer', label: 'Code Explainer', shortDesc: 'Inspect & explain source files', group: 'CODE INTELLIGENCE', icon: FileCode2 },
  { id: 'architecture', label: 'Architecture Visualizer', shortDesc: 'Import graph & Mermaid', group: 'CODE INTELLIGENCE', icon: Network },
  { id: 'bugs', label: 'Bug Detector', shortDesc: 'Static risk & AI triage', group: 'CODE INTELLIGENCE', icon: Bug },
  { id: 'security', label: 'Security Insights', shortDesc: 'Secrets, XSS & hygiene', group: 'SECURITY & DEPENDENCIES', icon: ShieldAlert },
  { id: 'dependencies', label: 'Dependency Analyzer', shortDesc: 'Manifests & version audit', group: 'SECURITY & DEPENDENCIES', icon: Package },
  { id: 'chat', label: 'Repository Chat', shortDesc: 'Grounded codebase Q&A', group: 'AI WORKSPACE', icon: MessageSquareCode },
  { id: 'docs', label: 'Documentation Generator', shortDesc: 'Onboarding & tech specs', group: 'AI WORKSPACE', icon: FileText },
  { id: 'compare', label: 'Repository Comparison', shortDesc: 'Side-by-side benchmark', group: 'AI WORKSPACE', icon: GitCompareArrows },
  { id: 'export', label: 'Export Center', shortDesc: 'MD, JSON, CSV & Mermaid', group: 'AI WORKSPACE', icon: Download },
];

export const EXAMPLE_REPOS = [
  'expressjs/express',
  'fastapi/fastapi',
  'pallets/flask',
  'vitejs/vite',
];
