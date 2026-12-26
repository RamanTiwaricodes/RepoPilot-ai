export type ViewId =
  | 'landing'
  | 'dashboard'
  | 'analyzer'
  | 'explainer'
  | 'architecture'
  | 'bugs'
  | 'security'
  | 'dependencies'
  | 'chat'
  | 'docs'
  | 'compare'
  | 'export';

export type OriginTag = 'verified' | 'ai-suggestion';
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface GitHubRateLimit {
  limit: number | null;
  remaining: number | null;
  resetAt: string | null;
  authenticated: boolean;
}

export interface AIStatus {
  configured: boolean;
  provider: string | null;
  model: string | null;
  note?: string;
}

export interface HealthStatusResponse {
  ok: boolean;
  service: string;
  version: string;
  ai: AIStatus;
  github: GitHubRateLimit;
  timestamp: string;
}

export interface RepoMetadata {
  name: string;
  fullName: string;
  owner: string;
  description: string;
  htmlUrl: string;
  homepage: string;
  language: string;
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number;
  sizeKb: number;
  defaultBranch: string;
  topics: string[];
  license: string;
  isFork: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
}

export interface FileEntry {
  path: string;
  size: number;
  category: 'source' | 'test' | 'config' | 'docs' | 'style' | 'asset' | 'other';
  extension: string;
}

export interface LanguageStat {
  language: string;
  files: number;
  bytes: number;
  percentage: number;
  color: string;
}

export interface HealthCheckItem {
  id: string;
  label: string;
  passed: boolean;
  evidence: string;
  category: 'docs' | 'quality' | 'security' | 'devops';
}

export interface RepoStats {
  totalFilesInTree: number;
  analyzedTreeFiles: number;
  filteredOutFiles: number;
  sampledSourceFiles: number;
  treeTruncated: boolean;
  sourceFiles: number;
  testFiles: number;
  configFiles: number;
  docsFiles: number;
  healthScore: number;
  healthChecks: HealthCheckItem[];
}

export interface CommitInfo {
  sha: string;
  shortSha: string;
  branch: string;
  message: string;
  author: string;
  committedAt: string;
  htmlUrl: string;
}

export interface AnalysisHistoryItem {
  id: string;
  repositoryId: string;
  fullName: string;
  htmlUrl: string;
  commitSha: string | null;
  shortSha: string | null;
  commitMessage: string | null;
  commitAuthor: string | null;
  committedAt: string | null;
  branch: string;
  analyzedAt: string;
  healthScore: number;
  securityScore: number;
  bugCount: number;
  securityCount: number;
  dependencyCount: number;
  totalFiles: number;
  isLegacy: boolean;
  latestCommitSha: string | null;
  isOutdated: boolean;
  isLatestAnalyzed: boolean;
}

export interface AnalysisStatusCheck {
  analysisId: string;
  fullName: string;
  branch: string;
  analyzedSha: string | null;
  analyzedShortSha: string | null;
  latestSha: string | null;
  latestShortSha: string | null;
  latestCommit: CommitInfo | null;
  isOutdated: boolean;
  isLegacy: boolean;
  checkedAt: string;
  rateLimit: GitHubRateLimit;
}

export interface StaticFinding {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  file: string;
  line: number;
  snippet: string;
  rule: string;
  category: 'bug-risk' | 'maintainability' | 'reliability' | 'security';
  cwe?: string;
  recommendation: string;
  origin: 'verified';
  commitSha?: string | null;
  permalink?: string | null;
}

export interface DependencyItem {
  name: string;
  version: string;
  scope: 'production' | 'development' | 'optional' | 'peer';
  manifest: string;
  ecosystem: 'npm' | 'python' | 'go' | 'rust' | 'ruby' | 'other';
  flags: string[];
}

export interface ManifestSummary {
  path: string;
  ecosystem: 'npm' | 'python' | 'go' | 'rust' | 'ruby' | 'other';
  totalCount: number;
  productionCount: number;
  devCount: number;
}

export interface ArchNode {
  id: string;
  label: string;
  path: string;
  layer: 'entry' | 'ui' | 'api' | 'service' | 'data' | 'config' | 'test' | 'module';
  connections: number;
  size: number;
  origin: 'verified';
}

export interface ArchEdge {
  from: string;
  to: string;
  importStatement: string;
  line: number;
  origin: 'verified';
  commitSha?: string | null;
  permalink?: string | null;
}

export interface ArchitectureGraph {
  nodes: ArchNode[];
  edges: ArchEdge[];
  entryPoints: Array<{ file: string; reason: string; permalink?: string | null }>;
  layers: Array<{ name: string; count: number; files: string[] }>;
  mermaid: string;
  scannedFiles: number;
}

export interface CodeStructure {
  path: string;
  language: string;
  lines: number;
  bytes: number;
  imports: Array<{ line: number; target: string; raw: string }>;
  exports: Array<{ line: number; name: string; kind: string }>;
  symbols: Array<{ line: number; name: string; kind: 'function' | 'class' | 'component' | 'route' | 'interface' }>;
  todoCount: number;
}

export interface AIInsightBundle {
  provider: string;
  model: string;
  generatedAt: string;
  summary: string;
  architecturePattern: string;
  architectureNotes: string[];
  keyStrengths: string[];
  suggestedNextSteps: Array<{ title: string; detail: string; files: string[] }>;
  onboardingPath: Array<{ step: number; title: string; description: string; files: string[] }>;
  caveats: string[];
  origin: 'ai-suggestion';
}

export interface AnalysisResponse {
  analysisId: string;
  commit: CommitInfo | null;
  latestCommitSha: string | null;
  isOutdated: boolean;
  isHistorical: boolean;
  isLegacy: boolean;
  metadata: RepoMetadata;
  stats: RepoStats;
  languages: LanguageStat[];
  fileTree: FileEntry[];
  sampleFiles: string[];
  architecture: ArchitectureGraph;
  dependencies: {
    manifests: ManifestSummary[];
    items: DependencyItem[];
  };
  bugFindings: StaticFinding[];
  securityFindings: StaticFinding[];
  securityScore: number;
  aiInsights: AIInsightBundle | null;
  aiStatus: AIStatus;
  rateLimit: GitHubRateLimit;
  analyzedAt: string;
  cached: boolean;
  repoContextSummary: string;
}

export interface FileDetailResponse {
  path: string;
  fullName: string;
  branch: string;
  commitSha: string | null;
  source: 'snapshot' | 'commit' | 'branch';
  permalink: string | null;
  content: string;
  truncated: boolean;
  structure: CodeStructure;
  explanation: {
    text: string;
    provider: string;
    model: string;
    origin: 'ai-suggestion';
  } | null;
  rateLimit: GitHubRateLimit;
}

export interface DocGenerationResponse {
  type: 'onboarding' | 'architecture' | 'security' | 'overview';
  title: string;
  filename: string;
  markdown: string;
  origin: OriginTag;
  provider?: string;
  model?: string;
  generatedAt: string;
}

export interface AIReviewResponse {
  text: string;
  provider: string;
  model: string;
  origin: 'ai-suggestion';
}

export interface CompareResponse {
  left: Omit<AnalysisResponse, 'aiInsights' | 'repoContextSummary'>;
  right: Omit<AnalysisResponse, 'aiInsights' | 'repoContextSummary'>;
  comparison: {
    sharedDependencies: string[];
    onlyLeftDependencies: string[];
    onlyRightDependencies: string[];
    sharedLanguages: string[];
    metrics: Array<{
      metric: string;
      leftValue: number | string;
      rightValue: number | string;
      winner: 'left' | 'right' | 'tie';
    }>;
  };
  aiSummary: AIReviewResponse | null;
  comparedAt: string;
}

export interface RecentRepoEntry {
  fullName: string;
  htmlUrl: string;
  language: string;
  stars: number;
  healthScore: number;
  analyzedAt: string;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  model?: string;
  timestamp: string;
  error?: boolean;
}
