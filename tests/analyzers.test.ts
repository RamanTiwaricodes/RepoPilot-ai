import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCodeStructure,
  buildArchitectureGraph,
  computeHealthChecks,
  computeLanguageStats,
  scanForBugs,
  scanForSecurity,
} from '../server/src/services/analyzers.js';
import { FileEntry, RepoMetadata } from '../server/src/types.js';

const mockMetadata: RepoMetadata = {
  name: 'demo',
  fullName: 'acme/demo',
  owner: 'acme',
  description: 'Demo repository',
  htmlUrl: 'https://github.com/acme/demo',
  homepage: '',
  language: 'TypeScript',
  stars: 10,
  forks: 2,
  watchers: 5,
  openIssues: 1,
  sizeKb: 120,
  defaultBranch: 'main',
  topics: [],
  license: 'MIT',
  isFork: false,
  isArchived: false,
  createdAt: '2025-01-01T00:00:00Z',
  updatedAt: '2025-01-02T00:00:00Z',
  pushedAt: '2025-01-02T00:00:00Z',
};

const mockEntries: FileEntry[] = [
  { path: 'README.md', size: 1000, category: 'docs', extension: 'md' },
  { path: '.gitignore', size: 100, category: 'config', extension: '' },
  { path: 'tsconfig.json', size: 300, category: 'config', extension: 'json' },
  { path: '.github/workflows/ci.yml', size: 400, category: 'config', extension: 'yml' },
  { path: 'src/index.ts', size: 900, category: 'source', extension: 'ts' },
  { path: 'src/service.ts', size: 600, category: 'source', extension: 'ts' },
  { path: 'tests/service.test.ts', size: 500, category: 'test', extension: 'ts' },
];

describe('analyzers', () => {
  it('computes language breakdown accurately', () => {
    const langs = computeLanguageStats(mockEntries);
    assert.equal(langs[0].language, 'TypeScript');
    assert.equal(langs[0].files, 3);
    assert.equal(langs[0].percentage, 100);
  });

  it('computes health score and flags committed .env', () => {
    const clean = computeHealthChecks(mockEntries, mockMetadata);
    assert.ok(clean.healthScore >= 70);
    const withEnv = computeHealthChecks(
      [...mockEntries, { path: '.env', size: 50, category: 'config', extension: 'env' }],
      mockMetadata,
    );
    const envCheck = withEnv.healthChecks.find((c) => c.id === 'no-committed-env');
    assert.equal(envCheck?.passed, false);
    assert.ok(withEnv.healthScore < clean.healthScore);
  });

  it('builds verified architecture import graph', () => {
    const graph = buildArchitectureGraph(mockEntries, {
      'src/index.ts': `import { run } from './service.js';\nrun();\n`,
      'src/service.ts': `export function run() { return 42; }\n`,
    });
    assert.equal(graph.edges.length, 1);
    assert.equal(graph.edges[0].from, 'src/index.ts');
    assert.equal(graph.edges[0].to, 'src/service.ts');
    assert.equal(graph.edges[0].origin, 'verified');
    assert.ok(graph.mermaid.includes('graph LR'));
  });

  it('detects static bug signals with exact line numbers', () => {
    const bugs = scanForBugs({
      'src/app.ts': 'try {\n  doWork();\n} catch {}\n// TODO: handle error\n',
    });
    assert.ok(bugs.some((b) => b.rule === 'empty-catch-block' && b.line === 3));
    assert.ok(bugs.some((b) => b.rule === 'todo-fixme-marker' && b.line === 4));
  });

  it('detects and masks hardcoded secrets and XSS sinks', () => {
    const fakeToken = 'gsk_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3';
    const sec = scanForSecurity(
      {
        'src/client.js': `const key = "${fakeToken}";\nel.innerHTML = userInput;\n`,
      },
      [...mockEntries, { path: '.env', size: 40, category: 'config', extension: 'env' }],
    );
    const secretFinding = sec.findings.find((f) => f.rule === 'hardcoded-api-key');
    assert.ok(secretFinding);
    assert.ok(!secretFinding.snippet.includes(fakeToken), 'Secret must be masked in snippet');
    assert.ok(sec.findings.some((f) => f.rule === 'xss-innerhtml'));
    assert.ok(sec.findings.some((f) => f.rule === 'committed-env-file'));
    assert.ok(sec.securityScore < 60);
  });

  it('extracts code structure symbols, imports, and exports', () => {
    const structure = analyzeCodeStructure(
      'src/service.ts',
      `import path from 'node:path';\nexport interface Config { port: number }\nexport function startServer() {\n  return path.resolve('.');\n}\n`,
    );
    assert.equal(structure.language, 'TypeScript');
    assert.equal(structure.imports.length, 1);
    assert.ok(structure.exports.some((e) => e.name === 'startServer'));
    assert.ok(structure.symbols.some((s) => s.name === 'Config' && s.kind === 'interface'));
  });
});
