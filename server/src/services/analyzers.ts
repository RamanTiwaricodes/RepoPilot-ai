import crypto from 'node:crypto';
import {
  ArchEdge,
  ArchNode,
  ArchitectureGraph,
  CodeStructure,
  FileEntry,
  HealthCheckItem,
  LanguageStat,
  RepoMetadata,
  StaticFinding,
} from '../types.js';

const EXT_LANGUAGE_MAP: Record<string, { name: string; color: string }> = {
  ts: { name: 'TypeScript', color: '#3b82f6' },
  tsx: { name: 'TypeScript', color: '#3b82f6' },
  js: { name: 'JavaScript', color: '#eab308' },
  jsx: { name: 'JavaScript', color: '#eab308' },
  mjs: { name: 'JavaScript', color: '#eab308' },
  cjs: { name: 'JavaScript', color: '#eab308' },
  py: { name: 'Python', color: '#22c55e' },
  go: { name: 'Go', color: '#06b6d4' },
  rs: { name: 'Rust', color: '#f97316' },
  java: { name: 'Java', color: '#ef4444' },
  kt: { name: 'Kotlin', color: '#a855f7' },
  swift: { name: 'Swift', color: '#fb7185' },
  cpp: { name: 'C++', color: '#ec4899' },
  cc: { name: 'C++', color: '#ec4899' },
  c: { name: 'C', color: '#64748b' },
  h: { name: 'C/C++ Header', color: '#94a3b8' },
  hpp: { name: 'C++', color: '#ec4899' },
  cs: { name: 'C#', color: '#8b5cf6' },
  rb: { name: 'Ruby', color: '#e11d48' },
  php: { name: 'PHP', color: '#6366f1' },
  vue: { name: 'Vue', color: '#10b981' },
  svelte: { name: 'Svelte', color: '#f43f5e' },
  html: { name: 'HTML', color: '#f97316' },
  css: { name: 'CSS', color: '#38bdf8' },
  scss: { name: 'SCSS', color: '#f472b6' },
  sql: { name: 'SQL', color: '#14b8a6' },
  sh: { name: 'Shell', color: '#84cc16' },
  ps1: { name: 'PowerShell', color: '#60a5fa' },
  scala: { name: 'Scala', color: '#dc2626' },
};

export function computeLanguageStats(entries: FileEntry[]): LanguageStat[] {
  const agg = new Map<string, { files: number; bytes: number; color: string }>();
  for (const entry of entries) {
    const info = EXT_LANGUAGE_MAP[entry.extension];
    if (!info) continue;
    const prev = agg.get(info.name) ?? { files: 0, bytes: 0, color: info.color };
    prev.files += 1;
    prev.bytes += Math.max(entry.size, 1);
    agg.set(info.name, prev);
  }

  const totalBytes = Array.from(agg.values()).reduce((sum, v) => sum + v.bytes, 0) || 1;
  return Array.from(agg.entries())
    .map(([language, v]) => ({
      language,
      files: v.files,
      bytes: v.bytes,
      percentage: Number(((v.bytes / totalBytes) * 100).toFixed(1)),
      color: v.color,
    }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 10);
}

export function computeHealthChecks(
  entries: FileEntry[],
  metadata: RepoMetadata,
): { healthScore: number; healthChecks: HealthCheckItem[] } {
  const paths = entries.map((e) => e.path.toLowerCase());
  const findFirst = (predicate: (p: string) => boolean) => entries.find((e) => predicate(e.path.toLowerCase()))?.path;

  const readme = findFirst((p) => /^readme(\.[a-z]+)?$/.test(p));
  const licenseFile = findFirst((p) => /^license(\.[a-z]+)?$/.test(p) || p === 'copying');
  const testFile = entries.find((e) => e.category === 'test')?.path;
  const ciFile = findFirst(
    (p) =>
      p.startsWith('.github/workflows/') ||
      p === '.gitlab-ci.yml' ||
      p === '.travis.yml' ||
      p === 'circleci/config.yml' ||
      p === '.circleci/config.yml',
  );
  const contributing = findFirst((p) => p.includes('contributing'));
  const gitignore = findFirst((p) => p === '.gitignore');
  const securityMd = findFirst((p) => p === 'security.md' || p === '.github/security.md');
  const container = findFirst((p) => p === 'dockerfile' || p === 'docker-compose.yml' || p === 'docker-compose.yaml');
  const envExample = findFirst((p) => p === '.env.example' || p === '.env.sample' || p === '.env.template');
  const typeOrLint = findFirst(
    (p) =>
      p === 'tsconfig.json' ||
      p.startsWith('.eslintrc') ||
      p.startsWith('eslint.config') ||
      p === 'pyproject.toml' ||
      p === '.flake8' ||
      p === 'rustfmt.toml',
  );
  const committedEnv = paths.find((p) => p === '.env' || p.endsWith('/.env'));

  const checks: HealthCheckItem[] = [
    {
      id: 'readme',
      label: 'README Documentation',
      passed: Boolean(readme),
      evidence: readme || 'No root README file detected',
      category: 'docs',
    },
    {
      id: 'license',
      label: 'Open-Source License',
      passed: Boolean(metadata.license || licenseFile),
      evidence: metadata.license || licenseFile || 'No LICENSE file detected',
      category: 'docs',
    },
    {
      id: 'tests',
      label: 'Automated Tests',
      passed: Boolean(testFile),
      evidence: testFile ? `Found ${testFile}` : 'No test files detected in tree',
      category: 'quality',
    },
    {
      id: 'ci',
      label: 'CI/CD Pipeline',
      passed: Boolean(ciFile),
      evidence: ciFile || 'No GitHub Actions / CI config found',
      category: 'devops',
    },
    {
      id: 'lint-type',
      label: 'Type / Lint Config',
      passed: Boolean(typeOrLint),
      evidence: typeOrLint || 'No tsconfig / eslint / pyproject config found',
      category: 'quality',
    },
    {
      id: 'gitignore',
      label: '.gitignore Present',
      passed: Boolean(gitignore),
      evidence: gitignore || 'No .gitignore detected at root',
      category: 'security',
    },
    {
      id: 'no-committed-env',
      label: 'No Committed .env File',
      passed: !committedEnv,
      evidence: committedEnv ? `Detected committed ${committedEnv}` : 'No .env file found in repository tree',
      category: 'security',
    },
    {
      id: 'security-policy',
      label: 'SECURITY.md Policy',
      passed: Boolean(securityMd),
      evidence: securityMd || 'No SECURITY.md found',
      category: 'security',
    },
    {
      id: 'contributing',
      label: 'Contributing Guide',
      passed: Boolean(contributing),
      evidence: contributing || 'No CONTRIBUTING guide found',
      category: 'docs',
    },
    {
      id: 'container-or-env',
      label: 'Dockerfile / .env.example',
      passed: Boolean(container || envExample),
      evidence: container || envExample || 'Neither Dockerfile nor .env.example found',
      category: 'devops',
    },
  ];

  const weights: Record<string, number> = {
    readme: 14,
    license: 10,
    tests: 16,
    ci: 12,
    'lint-type': 10,
    gitignore: 8,
    'no-committed-env': 14,
    'security-policy': 6,
    contributing: 5,
    'container-or-env': 5,
  };
  const score = checks.reduce((acc, c) => acc + (c.passed ? weights[c.id] ?? 10 : 0), 0);
  return { healthScore: Math.min(100, score), healthChecks: checks };
}

function makeFindingId(rule: string, file: string, line: number): string {
  return crypto.createHash('sha1').update(`${rule}:${file}:${line}`).digest('hex').slice(0, 10);
}

function maskSecret(text: string): string {
  return text.replace(
    /((?:gsk_|ghp_|gho_|github_pat_|AIza|sk-[A-Za-z0-9_-]{8,}|AKIA)[A-Za-z0-9_-]{4,})/g,
    (match) => `${match.slice(0, 6)}••••••${match.slice(-2)}`,
  );
}

interface PatternRule {
  rule: string;
  title: string;
  description: string;
  severity: StaticFinding['severity'];
  category: StaticFinding['category'];
  cwe?: string;
  recommendation: string;
  regex: RegExp;
  fileFilter?: (filePath: string) => boolean;
}

const SECURITY_RULES: PatternRule[] = [
  {
    rule: 'hardcoded-api-key',
    title: 'Potential Hardcoded API Key or Token',
    description: 'Detected a string matching a known API key / token prefix committed in source code.',
    severity: 'critical',
    category: 'security',
    cwe: 'CWE-798',
    recommendation: 'Revoke this key immediately and load credentials strictly from server-side environment variables.',
    regex: /\b(gsk_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z\-_]{25,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/,
  },
  {
    rule: 'xss-innerhtml',
    title: 'Direct DOM HTML Injection Sink (innerHTML / outerHTML)',
    description: 'Assigning dynamic content to innerHTML/outerHTML or document.write can introduce Cross-Site Scripting (XSS) if input is not sanitized.',
    severity: 'high',
    category: 'security',
    cwe: 'CWE-79',
    recommendation: 'Use textContent, a safe templating library (React JSX), or sanitize HTML with DOMPurify before rendering.',
    regex: /(\.(?:innerHTML|outerHTML)\s*[+]?=|document\.write\s*\()/,
    fileFilter: (p) => /\.(js|jsx|ts|tsx|mjs|cjs|html|vue|svelte)$/i.test(p),
  },
  {
    rule: 'react-dangerous-html',
    title: 'Use of dangerouslySetInnerHTML',
    description: 'React dangerouslySetInnerHTML bypasses built-in XSS escaping.',
    severity: 'medium',
    category: 'security',
    cwe: 'CWE-79',
    recommendation: 'Verify the HTML string is strictly static or sanitized with DOMPurify before passing to dangerouslySetInnerHTML.',
    regex: /dangerouslySetInnerHTML/,
    fileFilter: (p) => /\.(js|jsx|ts|tsx)$/i.test(p),
  },
  {
    rule: 'dynamic-eval',
    title: 'Dynamic Code Execution (eval / new Function)',
    description: 'eval() or new Function() executes arbitrary strings as code and increases injection risk.',
    severity: 'high',
    category: 'security',
    cwe: 'CWE-95',
    recommendation: 'Replace dynamic evaluation with structured parsing (JSON.parse) or explicit mapping logic.',
    regex: /\b(eval\s*\(|new\s+Function\s*\()/,
    fileFilter: (p) => /\.(js|jsx|ts|tsx|mjs|cjs|py|php)$/i.test(p),
  },
  {
    rule: 'unsafe-shell-exec',
    title: 'Shell Command Execution Pattern',
    description: 'Subprocess/shell execution calls can lead to command injection if user input reaches the command string.',
    severity: 'high',
    category: 'security',
    cwe: 'CWE-78',
    recommendation: 'Avoid shell=True / string interpolation; pass argument arrays to execFile or subprocess.run with validated inputs.',
    regex: /(child_process.*exec\s*\(|subprocess\.(?:Popen|call|run)\([^)]*shell\s*=\s*True|os\.system\s*\()/,
  },
  {
    rule: 'python-unsafe-deserialize',
    title: 'Unsafe Deserialization (pickle / yaml.load)',
    description: 'Deserializing untrusted data with pickle or yaml.load without SafeLoader can allow arbitrary code execution.',
    severity: 'high',
    category: 'security',
    cwe: 'CWE-502',
    recommendation: 'Use json.loads() or yaml.safe_load() instead of pickle or unrestricted yaml.load().',
    regex: /(pickle\.loads?\s*\(|yaml\.load\s*\([^)]*(?!SafeLoader))/,
    fileFilter: (p) => /\.py$/i.test(p),
  },
  {
    rule: 'sql-string-concat',
    title: 'Potential Dynamic SQL String Construction',
    description: 'Interpolating variables directly inside SQL queries can enable SQL injection.',
    severity: 'high',
    category: 'security',
    cwe: 'CWE-89',
    recommendation: 'Use parameterized queries / prepared statements or an ORM query builder.',
    regex: /(`|\b)(SELECT|INSERT|UPDATE|DELETE)\b[^;`\n]{0,80}\$\{/i,
  },
  {
    rule: 'wildcard-cors',
    title: 'Permissive Wildcard CORS Header',
    description: 'Setting Access-Control-Allow-Origin to "*" allows any origin to read responses.',
    severity: 'medium',
    category: 'security',
    cwe: 'CWE-942',
    recommendation: 'Restrict allowed origins to trusted domains, especially when handling credentials or sensitive APIs.',
    regex: /Access-Control-Allow-Origin['"`\s:]+['"`]\*['"`]/i,
  },
  {
    rule: 'tls-verify-disabled',
    title: 'TLS / SSL Certificate Verification Disabled',
    description: 'Disabling TLS verification exposes requests to man-in-the-middle attacks.',
    severity: 'high',
    category: 'security',
    cwe: 'CWE-295',
    recommendation: 'Re-enable TLS verification in production environments.',
    regex: /(rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0|verify\s*=\s*False)/,
  },
  {
    rule: 'placeholder-client-secret',
    title: 'API Key Variable Defined in Client-Side Code',
    description: 'Frontend code appears to declare a hardcoded API key constant, which risks exposing secrets to browsers.',
    severity: 'medium',
    category: 'security',
    cwe: 'CWE-798',
    recommendation: 'Move AI / third-party API calls behind a secure server-side endpoint using environment variables.',
    regex: /(?:const|let|var)\s+(?:GROQ|OPENAI|GEMINI|ANTHROPIC|STRIPE|AWS)_API_KEY\s*=\s*['"][^'"]+['"]/,
    fileFilter: (p) => /\.(html|js|jsx|ts|tsx)$/i.test(p) && !p.startsWith('server/'),
  },
];

const BUG_RULES: PatternRule[] = [
  {
    rule: 'empty-catch-block',
    title: 'Empty Catch Block Swallowing Errors',
    description: 'An empty catch block silently suppresses exceptions, making runtime failures hard to diagnose.',
    severity: 'medium',
    category: 'reliability',
    recommendation: 'Log the error with context, return a typed fallback, or rethrow a meaningful error.',
    regex: /catch\s*(?:\([^)]*\))?\s*\{\s*\}/,
    fileFilter: (p) => /\.(js|jsx|ts|tsx|mjs|cjs|java|cs|html)$/i.test(p),
  },
  {
    rule: 'python-bare-except',
    title: 'Bare except Clause',
    description: 'A bare `except:` catches KeyboardInterrupt and SystemExit alongside application errors.',
    severity: 'medium',
    category: 'reliability',
    recommendation: 'Catch specific exception types (e.g., `except ValueError as err:`).',
    regex: /^\s*except\s*:/,
    fileFilter: (p) => /\.py$/i.test(p),
  },
  {
    rule: 'fetch-no-timeout',
    title: 'Network fetch() Without Explicit Timeout Signal',
    description: 'Unbounded fetch() calls can hang indefinitely if an upstream API stalls.',
    severity: 'low',
    category: 'reliability',
    recommendation: 'Attach AbortSignal.timeout(ms) or an AbortController so requests fail cleanly.',
    regex: /\bfetch\s*\(/,
    fileFilter: (p) => /\.(js|jsx|ts|tsx|mjs|cjs)$/i.test(p),
  },
  {
    rule: 'todo-fixme-marker',
    title: 'Unresolved TODO / FIXME / HACK Marker',
    description: 'Developer annotation indicates incomplete work, known debt, or a workaround.',
    severity: 'info',
    category: 'maintainability',
    recommendation: 'Review whether this item should be tracked as an issue or resolved before release.',
    regex: /\b(FIXME|HACK|XXX|TODO)\b[:\s]/,
  },
  {
    rule: 'loose-equality',
    title: 'Loose Equality Comparison (== / !=)',
    description: 'Loose equality triggers implicit type coercion in JavaScript/TypeScript.',
    severity: 'low',
    category: 'bug-risk',
    recommendation: 'Prefer strict equality (=== / !==) unless intentional nullish checking.',
    regex: /[^=!<>]==[^=]|[^!]!=[^=]/,
    fileFilter: (p) => /\.(js|jsx|ts|tsx|mjs|cjs)$/i.test(p),
  },
  {
    rule: 'debug-console-log',
    title: 'Debug console.log Statement',
    description: 'Leftover console.log calls can leak internal data or add noise in production logs.',
    severity: 'info',
    category: 'maintainability',
    recommendation: 'Use a structured logger with levels or remove debug logs from production paths.',
    regex: /\bconsole\.log\s*\(/,
    fileFilter: (p) => /\.(js|jsx|ts|tsx|mjs|cjs)$/i.test(p) && !/(test|spec|cli|script)/i.test(p),
  },
  {
    rule: 'ts-any-usage',
    title: 'Explicit TypeScript `any` Annotation',
    description: 'Using `any` disables compile-time type safety for the annotated value.',
    severity: 'low',
    category: 'maintainability',
    recommendation: 'Replace `any` with `unknown` plus runtime narrowing or a concrete interface.',
    regex: /:\s*any\b/,
    fileFilter: (p) => /\.(ts|tsx)$/i.test(p),
  },
];

function runPatternRules(
  fileContents: Record<string, string>,
  rules: PatternRule[],
  maxPerRulePerFile = 3,
  maxTotal = 80,
): StaticFinding[] {
  const findings: StaticFinding[] = [];

  for (const [filePath, content] of Object.entries(fileContents)) {
    const lines = content.split(/\r?\n/);

    for (const rule of rules) {
      if (rule.fileFilter && !rule.fileFilter(filePath)) continue;
      let countForRule = 0;

      for (let i = 0; i < lines.length; i += 1) {
        if (findings.length >= maxTotal || countForRule >= maxPerRulePerFile) break;
        const rawLine = lines[i];
        if (!rule.regex.test(rawLine)) continue;

        // Avoid flagging fetch() if AbortSignal / signal is already in the next 5 lines
        if (rule.rule === 'fetch-no-timeout') {
          const nearby = lines.slice(i, i + 6).join(' ');
          if (/signal|AbortController|timeout/i.test(nearby)) continue;
        }

        const snippet = maskSecret(rawLine.trim().slice(0, 180));
        findings.push({
          id: makeFindingId(rule.rule, filePath, i + 1),
          title: rule.title,
          description: rule.description,
          severity: rule.severity,
          file: filePath,
          line: i + 1,
          snippet,
          rule: rule.rule,
          category: rule.category,
          cwe: rule.cwe,
          recommendation: rule.recommendation,
          origin: 'verified',
        });
        countForRule += 1;
      }
    }
  }

  const order: Record<StaticFinding['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };
  return findings.sort((a, b) => order[a.severity] - order[b.severity]);
}

export function scanForBugs(fileContents: Record<string, string>): StaticFinding[] {
  return runPatternRules(fileContents, BUG_RULES, 3, 75);
}

export function scanForSecurity(
  fileContents: Record<string, string>,
  entries: FileEntry[],
): { findings: StaticFinding[]; securityScore: number } {
  const findings = runPatternRules(fileContents, SECURITY_RULES, 3, 60);

  // Tree-level security checks
  for (const entry of entries) {
    const base = (entry.path.split('/').pop() || '').toLowerCase();
    if (base === '.env' || (base.startsWith('.env.') && !base.endsWith('.example') && !base.endsWith('.sample') && !base.endsWith('.template'))) {
      findings.unshift({
        id: makeFindingId('committed-env-file', entry.path, 1),
        title: 'Committed Environment File (.env)',
        description: 'Environment files often store private credentials and should not be tracked in version control.',
        severity: 'high',
        file: entry.path,
        line: 1,
        snippet: entry.path,
        rule: 'committed-env-file',
        category: 'security',
        cwe: 'CWE-538',
        recommendation: 'Add .env to .gitignore, rotate any exposed credentials, and keep only .env.example in Git.',
        origin: 'verified',
      });
    }
  }

  const penalties: Record<StaticFinding['severity'], number> = {
    critical: 24,
    high: 12,
    medium: 6,
    low: 2,
    info: 0,
  };
  const totalPenalty = findings.reduce((sum, f) => sum + penalties[f.severity], 0);
  const securityScore = Math.max(10, Math.min(100, 100 - totalPenalty));

  return { findings, securityScore };
}

function classifyLayer(filePath: string): ArchNode['layer'] {
  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() || '';
  if (/(test|spec|__tests__)/.test(lower)) return 'test';
  if (/^(main|index|app|server|cli|manage|wsgi|asgi)\.[a-z0-9]+$/.test(base) || /\/(main|index|server)\.[a-z0-9]+$/.test(lower)) {
    return 'entry';
  }
  if (/(component|page|view|screen|layout|ui|frontend|web|client)/.test(lower) || /\.(tsx|jsx|vue|svelte)$/.test(lower)) {
    return 'ui';
  }
  if (/(route|router|controller|endpoint|handler|api|graphql|middleware)/.test(lower)) return 'api';
  if (/(service|worker|engine|manager|core|analyzer|provider|agent)/.test(lower)) return 'service';
  if (/(model|schema|db|database|repo|repository|store|entity|migration|prisma)/.test(lower)) return 'data';
  if (/\.(json|toml|yaml|yml|config\.[a-z]+)$/.test(lower) || base.includes('config')) return 'config';
  return 'module';
}

function extractImportTargets(filePath: string, content: string): Array<{ line: number; target: string; raw: string }> {
  const imports: Array<{ line: number; target: string; raw: string }> = [];
  const lines = content.split(/\r?\n/);
  const isPython = filePath.endsWith('.py');

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (isPython) {
      const pyFrom = line.match(/^\s*from\s+([A-Za-z0-9_.]+)\s+import\s+/);
      const pyImp = line.match(/^\s*import\s+([A-Za-z0-9_.]+)/);
      if (pyFrom) imports.push({ line: i + 1, target: pyFrom[1], raw: line.trim().slice(0, 140) });
      else if (pyImp) imports.push({ line: i + 1, target: pyImp[1], raw: line.trim().slice(0, 140) });
    } else {
      const esm = line.match(/^\s*(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/);
      const cjs = line.match(/require\s*\(\s*['"]([^'"]+)['"]\s*\)/);
      if (esm) imports.push({ line: i + 1, target: esm[1], raw: line.trim().slice(0, 140) });
      else if (cjs) imports.push({ line: i + 1, target: cjs[1], raw: line.trim().slice(0, 140) });
    }
  }
  return imports;
}

function resolveImportToFile(fromPath: string, target: string, availablePaths: string[]): string | null {
  if (target.startsWith('.')) {
    const fromParts = fromPath.split('/');
    fromParts.pop();
    const targetParts = target.replace(/^\.\/?/, '').split('/');
    const baseParts = [...fromParts];
    for (const seg of targetParts) {
      if (seg === '.' || !seg) continue;
      if (seg === '..') baseParts.pop();
      else baseParts.push(seg);
    }
    const candidateBase = baseParts.join('/').replace(/\.(js|mjs|cjs)$/, '');
    const match = availablePaths.find(
      (p) =>
        p === candidateBase ||
        p.startsWith(`${candidateBase}.`) ||
        p.startsWith(`${candidateBase}/index.`),
    );
    return match ?? null;
  }

  // Python module resolution heuristic against real repo files
  if (!target.includes('/')) {
    const dotted = target.replace(/\./g, '/');
    const hit = availablePaths.find(
      (p) => p.endsWith(`/${dotted}.py`) || p === `${dotted}.py` || p.endsWith(`/${dotted}/__init__.py`),
    );
    if (hit) return hit;
  }
  return null;
}

function sanitizeMermaidId(str: string): string {
  return 'n_' + str.replace(/[^A-Za-z0-9]/g, '_').slice(0, 40);
}

export function buildArchitectureGraph(
  entries: FileEntry[],
  fileContents: Record<string, string>,
): ArchitectureGraph {
  const allPaths = entries.map((e) => e.path);
  const scannedFiles = Object.keys(fileContents).filter((p) =>
    /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|vue|svelte|rb|php)$/i.test(p),
  );

  const nodeMap = new Map<string, ArchNode>();
  const edges: ArchEdge[] = [];
  const edgeKeys = new Set<string>();

  const ensureNode = (filePath: string) => {
    const existing = nodeMap.get(filePath);
    if (existing) return existing;
    const entry = entries.find((e) => e.path === filePath);
    const label = filePath.split('/').pop() || filePath;
    const node: ArchNode = {
      id: filePath,
      label,
      path: filePath,
      layer: classifyLayer(filePath),
      connections: 0,
      size: entry?.size ?? 0,
      origin: 'verified',
    };
    nodeMap.set(filePath, node);
    return node;
  };

  for (const filePath of scannedFiles) {
    ensureNode(filePath);
    const content = fileContents[filePath];
    const imports = extractImportTargets(filePath, content);
    for (const imp of imports) {
      const resolved = resolveImportToFile(filePath, imp.target, allPaths);
      if (!resolved || resolved === filePath) continue;
      const edgeKey = `${filePath}->${resolved}`;
      if (edgeKeys.has(edgeKey)) continue;
      edgeKeys.add(edgeKey);
      ensureNode(resolved);
      edges.push({
        from: filePath,
        to: resolved,
        importStatement: imp.raw,
        line: imp.line,
        origin: 'verified',
      });
    }
  }

  for (const edge of edges) {
    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);
    if (fromNode) fromNode.connections += 1;
    if (toNode) toNode.connections += 1;
  }

  const nodes = Array.from(nodeMap.values())
    .sort((a, b) => b.connections - a.connections || a.path.localeCompare(b.path))
    .slice(0, 28);
  const validNodeIds = new Set(nodes.map((n) => n.id));
  const filteredEdges = edges.filter((e) => validNodeIds.has(e.from) && validNodeIds.has(e.to)).slice(0, 45);

  const entryPoints: ArchitectureGraph['entryPoints'] = [];
  for (const e of entries) {
    if (entryPoints.length >= 6) break;
    const base = (e.path.split('/').pop() || '').toLowerCase();
    if (
      /^(index|main|app|server|cli|manage|wsgi|asgi)\.(ts|tsx|js|jsx|mjs|py|go|rs|java)$/.test(base) &&
      e.path.split('/').length <= 3
    ) {
      entryPoints.push({
        file: e.path,
        reason: `Standard ${base.split('.')[0]} entry filename at depth ${e.path.split('/').length}`,
      });
    } else if (e.path.toLowerCase() === 'index.html') {
      entryPoints.push({ file: e.path, reason: 'Web application HTML entry point' });
    }
  }

  const layerBuckets = new Map<string, string[]>();
  for (const node of nodes) {
    const list = layerBuckets.get(node.layer) ?? [];
    list.push(node.path);
    layerBuckets.set(node.layer, list);
  }
  const layers = Array.from(layerBuckets.entries())
    .map(([name, files]) => ({ name, count: files.length, files: files.slice(0, 8) }))
    .sort((a, b) => b.count - a.count);

  const mermaidLines = ['graph LR'];
  for (const n of nodes.slice(0, 18)) {
    const safeLabel = n.label.replace(/["\[\]()]/g, '');
    mermaidLines.push(`  ${sanitizeMermaidId(n.id)}["${safeLabel}"]`);
  }
  for (const e of filteredEdges.slice(0, 24)) {
    if (nodes.slice(0, 18).some((n) => n.id === e.from) && nodes.slice(0, 18).some((n) => n.id === e.to)) {
      mermaidLines.push(`  ${sanitizeMermaidId(e.from)} --> ${sanitizeMermaidId(e.to)}`);
    }
  }
  if (filteredEdges.length === 0 && layers.length > 0) {
    mermaidLines.push('  RepoRoot["Repository Modules"]');
    for (const n of nodes.slice(0, 10)) {
      mermaidLines.push(`  RepoRoot --> ${sanitizeMermaidId(n.id)}`);
    }
  }

  return {
    nodes,
    edges: filteredEdges,
    entryPoints,
    layers,
    mermaid: mermaidLines.join('\n'),
    scannedFiles: scannedFiles.length,
  };
}

export function analyzeCodeStructure(filePath: string, content: string): CodeStructure {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const langInfo = EXT_LANGUAGE_MAP[ext]?.name ?? (ext ? ext.toUpperCase() : 'Text');
  const lines = content.split(/\r?\n/);
  const imports = extractImportTargets(filePath, content);
  const exportsList: CodeStructure['exports'] = [];
  const symbols: CodeStructure['symbols'] = [];
  let todoCount = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/\b(TODO|FIXME|HACK|XXX)\b/.test(line)) todoCount += 1;

    // Exports (JS/TS)
    const exp = line.match(/^\s*export\s+(?:default\s+)?(async\s+)?(function|class|const|let|interface|type|enum)\s+([A-Za-z0-9_$]+)/);
    if (exp) {
      exportsList.push({ line: i + 1, name: exp[3], kind: exp[2] });
    }

    // Functions / classes / components / interfaces
    const fnMatch =
      line.match(/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)/) ||
      line.match(/^\s*(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(/) ||
      line.match(/^\s*func\s+(?:\([^)]+\)\s*)?([A-Za-z0-9_]+)\s*\(/) ||
      line.match(/^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z0-9_]+)\s*/);
    if (fnMatch) {
      const name = fnMatch[1];
      const isComponent = /^[A-Z]/.test(name) && /\.(tsx|jsx)$/.test(filePath);
      symbols.push({ line: i + 1, name, kind: isComponent ? 'component' : 'function' });
      continue;
    }

    const clsMatch = line.match(/^\s*(?:export\s+)?(?:default\s+)?class\s+([A-Za-z0-9_$]+)/);
    if (clsMatch) {
      symbols.push({ line: i + 1, name: clsMatch[1], kind: 'class' });
      continue;
    }

    const ifaceMatch = line.match(/^\s*(?:export\s+)?interface\s+([A-Za-z0-9_$]+)/);
    if (ifaceMatch) {
      symbols.push({ line: i + 1, name: ifaceMatch[1], kind: 'interface' });
      continue;
    }

    const routeMatch = line.match(/\b(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/i);
    if (routeMatch) {
      symbols.push({ line: i + 1, name: `${routeMatch[1].toUpperCase()} ${routeMatch[2]}`, kind: 'route' });
    }
  }

  return {
    path: filePath,
    language: langInfo,
    lines: lines.length,
    bytes: Buffer.byteLength(content, 'utf8'),
    imports: imports.slice(0, 40),
    exports: exportsList.slice(0, 40),
    symbols: symbols.slice(0, 60),
    todoCount,
  };
}
