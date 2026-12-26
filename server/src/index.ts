import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { loadConfig } from './config.js';
import { HttpError } from './lib/httpError.js';
import {
  aiReviewSchema,
  analysisIdParamSchema,
  analyzeRequestSchema,
  buildGitHubBlobPermalink,
  chatRequestSchema,
  compareRequestSchema,
  explainFileSchema,
  generateDocSchema,
  parseGitHubRepoUrl,
  validateCommitSha,
  validateSafeRepoPath,
} from './lib/validation.js';
import { GitHubService } from './services/github.js';
import { AIService } from './services/ai.js';
import { AnalysisDatabase } from './services/database.js';
import { parseDependencies } from './services/dependencies.js';
import {
  analyzeCodeStructure,
  buildArchitectureGraph,
  computeHealthChecks,
  computeLanguageStats,
  scanForBugs,
  scanForSecurity,
} from './services/analyzers.js';
import { generateDocument } from './services/docs.js';
import {
  AnalysisReferenceRecord,
  AnalysisResponse,
  AnalysisStatusCheck,
  CompareResponse,
  FileDetailResponse,
} from './types.js';

const config = loadConfig();

export interface AppDependencies {
  githubService?: GitHubService;
  aiService?: AIService;
  database?: AnalysisDatabase;
}

function buildContextSummary(
  analysis: Omit<AnalysisResponse, 'aiInsights' | 'repoContextSummary'>,
  fileContents: Record<string, string>,
): string {
  const topFiles = analysis.fileTree.slice(0, 120).map((f) => f.path).join('\n');
  const depsList = analysis.dependencies.items
    .slice(0, 40)
    .map((d) => `${d.name}@${d.version} (${d.scope}, ${d.manifest})`)
    .join('\n');
  const sampledExcerpts = Object.entries(fileContents)
    .slice(0, 12)
    .map(([file, content]) => `--- FILE: ${file} ---\n${content.slice(0, 1400)}`)
    .join('\n\n');

  return [
    `Repository: ${analysis.metadata.fullName}`,
    analysis.commit ? `Commit SHA: ${analysis.commit.sha} (branch: ${analysis.commit.branch})` : `Branch: ${analysis.metadata.defaultBranch}`,
    `Description: ${analysis.metadata.description || 'None'}`,
    `Primary Language: ${analysis.metadata.language}`,
    `Stars: ${analysis.metadata.stars} | Forks: ${analysis.metadata.forks} | Open Issues: ${analysis.metadata.openIssues}`,
    `License: ${analysis.metadata.license || 'None'}`,
    `Default Branch: ${analysis.metadata.defaultBranch}`,
    `Total Tree Files: ${analysis.stats.totalFilesInTree} (Filtered Active: ${analysis.stats.analyzedTreeFiles})`,
    `Health Score: ${analysis.stats.healthScore}/100`,
    `Security Score: ${analysis.securityScore}/100`,
    `Entry Points: ${analysis.architecture.entryPoints.map((e) => e.file).join(', ') || 'None detected'}`,
    `Static Bug Signals: ${analysis.bugFindings.length} | Security Findings: ${analysis.securityFindings.length}`,
    '\n=== FILE TREE (filtered, first 120) ===',
    topFiles,
    depsList ? `\n=== PARSED DEPENDENCIES ===\n${depsList}` : '',
    '\n=== SAMPLED FILE EXCERPTS ===',
    sampledExcerpts,
  ]
    .filter(Boolean)
    .join('\n');
}

export function createApp(deps?: AppDependencies) {
  const githubService = deps?.githubService ?? new GitHubService(config);
  const aiService = deps?.aiService ?? new AIService(config);
  const database = deps?.database ?? new AnalysisDatabase(config.databasePath);

  async function analyzeRepository(
    rawUrl: string,
    options: {
      maxFilesToScan?: number;
      includeAI?: boolean;
      forceRefresh?: boolean;
      commitSha?: string;
      branch?: string;
    } = {},
  ): Promise<AnalysisResponse> {
    const parsed = parseGitHubRepoUrl(rawUrl);
    const maxFiles = options.maxFilesToScan ?? 24;
    const pinnedSha = options.commitSha ? validateCommitSha(options.commitSha) : undefined;

    // If a specific historical commit SHA is requested and not forcing refresh, return stored snapshot
    if (pinnedSha && !options.forceRefresh) {
      const existing = database.getLatestAnalysisForRepoAndSha(
        `${parsed.owner}/${parsed.repo}`,
        pinnedSha,
      );
      if (existing) {
        return { ...existing, rateLimit: githubService.getRateLimit() };
      }
    }

    const bundle = await githubService.fetchRepositoryBundle(parsed.owner, parsed.repo, maxFiles, {
      commitSha: pinnedSha,
      branch: options.branch,
    });

    const analyzedSha = bundle.commit?.sha ?? null;

    // When analyzing latest HEAD without forceRefresh, reuse the exact same commit analysis if already stored
    if (!options.forceRefresh && analyzedSha) {
      const existing = database.getLatestAnalysisForRepoAndSha(bundle.metadata.fullName, analyzedSha);
      if (existing) {
        if (bundle.latestCommitSha) {
          database.updateLatestKnownCommit(bundle.metadata.fullName, bundle.latestCommitSha);
        }
        const isOutdated = Boolean(
          bundle.latestCommitSha && bundle.latestCommitSha.toLowerCase() !== analyzedSha.toLowerCase(),
        );
        return {
          ...existing,
          latestCommitSha: bundle.latestCommitSha ?? existing.latestCommitSha,
          isOutdated,
          isHistorical: false,
          rateLimit: bundle.rateLimit,
          cached: true,
        };
      }
    }

    const analysisId = crypto.randomUUID();
    const languages = computeLanguageStats(bundle.allEntries);
    const { healthScore, healthChecks } = computeHealthChecks(bundle.allEntries, bundle.metadata);
    const rawArch = buildArchitectureGraph(bundle.allEntries, bundle.fileContents);
    const dependencies = parseDependencies(bundle.fileContents);
    const rawBugFindings = scanForBugs(bundle.fileContents);
    const { findings: rawSecurityFindings, securityScore } = scanForSecurity(
      bundle.fileContents,
      bundle.allEntries,
    );

    // Attach immutable commit SHA & reproducible GitHub permalinks to every finding and edge
    const bugFindings = rawBugFindings.map((f) => ({
      ...f,
      commitSha: analyzedSha,
      permalink: buildGitHubBlobPermalink(bundle.metadata.owner, bundle.metadata.name, analyzedSha, f.file, f.line),
    }));
    const securityFindings = rawSecurityFindings.map((f) => ({
      ...f,
      commitSha: analyzedSha,
      permalink: buildGitHubBlobPermalink(bundle.metadata.owner, bundle.metadata.name, analyzedSha, f.file, f.line),
    }));
    const architecture = {
      ...rawArch,
      edges: rawArch.edges.map((e) => ({
        ...e,
        commitSha: analyzedSha,
        permalink: buildGitHubBlobPermalink(bundle.metadata.owner, bundle.metadata.name, analyzedSha, e.from, e.line),
      })),
      entryPoints: rawArch.entryPoints.map((ep) => ({
        ...ep,
        permalink: buildGitHubBlobPermalink(bundle.metadata.owner, bundle.metadata.name, analyzedSha, ep.file, 1),
      })),
    };

    const stats = {
      totalFilesInTree: bundle.allEntries.length + bundle.filteredOutCount,
      analyzedTreeFiles: bundle.allEntries.length,
      filteredOutFiles: bundle.filteredOutCount,
      sampledSourceFiles: bundle.sampledSourceFiles.length,
      treeTruncated: bundle.treeTruncated,
      sourceFiles: bundle.allEntries.filter((e) => e.category === 'source').length,
      testFiles: bundle.allEntries.filter((e) => e.category === 'test').length,
      configFiles: bundle.allEntries.filter((e) => e.category === 'config').length,
      docsFiles: bundle.allEntries.filter((e) => e.category === 'docs').length,
      healthScore,
      healthChecks,
    };

    const isOutdated = Boolean(
      analyzedSha && bundle.latestCommitSha && analyzedSha.toLowerCase() !== bundle.latestCommitSha.toLowerCase(),
    );

    const base: Omit<AnalysisResponse, 'aiInsights' | 'repoContextSummary'> = {
      analysisId,
      commit: bundle.commit,
      latestCommitSha: bundle.latestCommitSha ?? analyzedSha,
      isOutdated,
      isHistorical: Boolean(pinnedSha && isOutdated),
      isLegacy: !analyzedSha,
      metadata: bundle.metadata,
      stats,
      languages,
      fileTree: bundle.allEntries.slice(0, 600),
      sampleFiles: bundle.sampledSourceFiles,
      architecture,
      dependencies,
      bugFindings,
      securityFindings,
      securityScore,
      aiStatus: aiService.getStatus(),
      rateLimit: bundle.rateLimit,
      analyzedAt: new Date().toISOString(),
      cached: false,
    };

    const repoContextSummary = buildContextSummary(base, bundle.fileContents);

    let aiInsights = null;
    if (options.includeAI !== false && aiService.isConfigured()) {
      try {
        aiInsights = await aiService.generateRepoInsights(repoContextSummary);
      } catch {
        aiInsights = null;
      }
    }

    const fullResponse: AnalysisResponse = {
      ...base,
      aiInsights,
      repoContextSummary,
    };

    // Build reproducible references index
    const references: Omit<AnalysisReferenceRecord, 'id'>[] = [
      ...bugFindings.map((f) => ({
        analysisId,
        commitSha: analyzedSha,
        refType: 'bug' as const,
        filePath: f.file,
        lineNumber: f.line,
        label: f.title,
        snippet: f.snippet,
        permalink: f.permalink ?? null,
      })),
      ...securityFindings.map((f) => ({
        analysisId,
        commitSha: analyzedSha,
        refType: 'security' as const,
        filePath: f.file,
        lineNumber: f.line,
        label: f.title,
        snippet: f.snippet,
        permalink: f.permalink ?? null,
      })),
      ...architecture.edges.map((e) => ({
        analysisId,
        commitSha: analyzedSha,
        refType: 'arch-edge' as const,
        filePath: e.from,
        lineNumber: e.line,
        label: `${e.from} -> ${e.to}`,
        snippet: e.importStatement,
        permalink: e.permalink ?? null,
      })),
      ...architecture.entryPoints.map((ep) => ({
        analysisId,
        commitSha: analyzedSha,
        refType: 'entry-point' as const,
        filePath: ep.file,
        lineNumber: 1,
        label: ep.reason,
        snippet: ep.file,
        permalink: ep.permalink ?? null,
      })),
    ];

    // Never overwrite previous analyses — always persist as a distinct versioned record
    database.saveAnalysis(fullResponse, bundle.fileContents, references);
    return fullResponse;
  }

  async function resolveAnalysisForRequest(
    rawUrl: string,
    analysisId?: string,
  ): Promise<AnalysisResponse> {
    if (analysisId) {
      const stored = database.getAnalysisById(analysisId);
      if (!stored) {
        throw new HttpError(404, `Analysis "${analysisId}" was not found.`, 'ANALYSIS_NOT_FOUND');
      }
      return stored;
    }
    return analyzeRepository(rawUrl, { includeAI: false });
  }

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: config.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com'],
              imgSrc: ["'self'", 'data:', 'https://avatars.githubusercontent.com'],
              connectSrc: ["'self'"],
            },
          }
        : false,
    }),
  );

  app.use(
    cors({
      origin: config.isProduction ? config.corsOrigins : true,
      credentials: false,
    }),
  );

  app.use(express.json({ limit: '256kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a minute before trying again.', code: 'RATE_LIMITED' },
  });
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'RepoPilot AI API',
      version: '2.1.0',
      ai: aiService.getStatus(),
      github: githubService.getRateLimit(),
      database: { engine: 'sqlite', ready: true },
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/analyze', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = analyzeRequestSchema.parse(req.body);
      const data = await analyzeRepository(body.url, {
        maxFilesToScan: body.maxFilesToScan,
        includeAI: body.includeAI,
        forceRefresh: body.forceRefresh,
        commitSha: body.commitSha,
        branch: body.branch,
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  // Analysis History list
  app.get('/api/analyses', (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawRepo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
      const limitParam = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
      const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(200, Math.floor(limitParam))) : 50;

      let repoFullName: string | undefined;
      if (rawRepo) {
        const parsed = parseGitHubRepoUrl(rawRepo);
        repoFullName = `${parsed.owner}/${parsed.repo}`;
      }

      const items = database.listAnalyses(repoFullName, limit);
      res.json({ items, total: items.length });
    } catch (err) {
      next(err);
    }
  });

  // Fetch specific immutable historical analysis
  app.get('/api/analyses/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = analysisIdParamSchema.parse(req.params);
      const analysis = database.getAnalysisById(id);
      if (!analysis) {
        throw new HttpError(404, `Analysis "${id}" was not found.`, 'ANALYSIS_NOT_FOUND');
      }
      res.json({ ...analysis, rateLimit: githubService.getRateLimit() });
    } catch (err) {
      next(err);
    }
  });

  // Detect whether repository HEAD has moved since an analysis
  app.get('/api/analyses/:id/status', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = analysisIdParamSchema.parse(req.params);
      const analysis = database.getAnalysisById(id);
      if (!analysis) {
        throw new HttpError(404, `Analysis "${id}" was not found.`, 'ANALYSIS_NOT_FOUND');
      }
      const branch = analysis.commit?.branch || analysis.metadata.defaultBranch;
      const latestCommit = await githubService.resolveCommit(
        analysis.metadata.owner,
        analysis.metadata.name,
        branch,
        branch,
      );
      const checkedAt = new Date().toISOString();
      database.updateLatestKnownCommit(analysis.metadata.fullName, latestCommit.sha, checkedAt);

      const analyzedSha = analysis.commit?.sha ?? null;
      const isOutdated = Boolean(
        analyzedSha && analyzedSha.toLowerCase() !== latestCommit.sha.toLowerCase(),
      );

      const status: AnalysisStatusCheck = {
        analysisId: analysis.analysisId,
        fullName: analysis.metadata.fullName,
        branch,
        analyzedSha,
        analyzedShortSha: analyzedSha ? analyzedSha.slice(0, 7) : null,
        latestSha: latestCommit.sha,
        latestShortSha: latestCommit.shortSha,
        latestCommit,
        isOutdated,
        isLegacy: analysis.isLegacy,
        checkedAt,
        rateLimit: githubService.getRateLimit(),
      };
      res.json(status);
    } catch (err) {
      next(err);
    }
  });

  // Fetch reproducible commit-pinned references for an analysis
  app.get('/api/analyses/:id/references', (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = analysisIdParamSchema.parse(req.params);
      const analysis = database.getAnalysisById(id);
      if (!analysis) {
        throw new HttpError(404, `Analysis "${id}" was not found.`, 'ANALYSIS_NOT_FOUND');
      }
      const references = database.getReferences(id);
      res.json({ analysisId: id, commitSha: analysis.commit?.sha ?? null, references });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/file/explain', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = explainFileSchema.parse(req.body);
      const parsed = parseGitHubRepoUrl(body.url);
      const safePath = validateSafeRepoPath(body.path);

      let branch = body.branch;
      let commitSha = body.commitSha ? validateCommitSha(body.commitSha) : null;
      let content: string | null = null;
      let truncated = false;
      let source: FileDetailResponse['source'] = 'branch';

      // 1. Prefer immutable snapshot stored for this analysisId so deleted/modified files remain reproducible
      if (body.analysisId) {
        const storedAnalysis = database.getAnalysisById(body.analysisId);
        if (!storedAnalysis) {
          throw new HttpError(404, `Analysis "${body.analysisId}" was not found.`, 'ANALYSIS_NOT_FOUND');
        }
        branch = storedAnalysis.commit?.branch || storedAnalysis.metadata.defaultBranch;
        commitSha = commitSha ?? storedAnalysis.commit?.sha ?? null;

        const snap = database.getFileSnapshot(body.analysisId, safePath);
        if (snap) {
          content = snap.content;
          truncated = snap.truncated;
          commitSha = snap.commitSha ?? commitSha;
          source = 'snapshot';
        }
      }

      // 2. Otherwise fetch from exact commit SHA (never silently fall back to latest branch HEAD when pinned!)
      if (content === null) {
        if (!branch && !commitSha) {
          const repoData = await analyzeRepository(body.url, { includeAI: false });
          branch = repoData.metadata.defaultBranch;
          commitSha = repoData.commit?.sha ?? null;
        }
        const fetchRef = commitSha || branch || 'main';
        const fetched = await githubService.fetchRawFile(
          parsed.owner,
          parsed.repo,
          fetchRef,
          safePath,
          40000,
        );
        if (!fetched) {
          const refLabel = commitSha ? `commit ${commitSha.slice(0, 7)}` : `branch ${fetchRef}`;
          throw new HttpError(
            404,
            `File "${safePath}" could not be found at ${parsed.owner}/${parsed.repo}@${refLabel}. It may have been deleted, renamed, or did not exist in that version.`,
            commitSha ? 'FILE_NOT_FOUND_AT_COMMIT' : 'FILE_NOT_FOUND',
          );
        }
        content = fetched.content;
        truncated = fetched.truncated;
        source = commitSha ? 'commit' : 'branch';
      }

      const structure = analyzeCodeStructure(safePath, content);
      let explanation: FileDetailResponse['explanation'] = null;
      if (body.includeAI && aiService.isConfigured()) {
        explanation = await aiService.explainFile(`${parsed.owner}/${parsed.repo}`, safePath, content);
      }

      const payload: FileDetailResponse = {
        path: safePath,
        fullName: `${parsed.owner}/${parsed.repo}`,
        branch: branch || 'main',
        commitSha,
        source,
        permalink: buildGitHubBlobPermalink(parsed.owner, parsed.repo, commitSha, safePath, 1),
        content,
        truncated,
        structure,
        explanation,
        rateLimit: githubService.getRateLimit(),
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/chat', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = chatRequestSchema.parse(req.body);
      if (!aiService.isConfigured()) {
        throw new HttpError(
          503,
          'AI Repository Chat requires a server-side AI API key (GROQ_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY in .env). All static analysis modules work without a key.',
          'AI_NOT_CONFIGURED',
        );
      }
      const analysis = await resolveAnalysisForRequest(body.url, body.analysisId);
      const answer = await aiService.chatAboutRepo(
        analysis.metadata.fullName,
        analysis.repoContextSummary,
        body.history,
        body.message,
      );
      res.json(answer);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/review', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = aiReviewSchema.parse(req.body);
      if (!aiService.isConfigured()) {
        throw new HttpError(
          503,
          'AI triage requires a server-side AI API key (GROQ_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY in .env). Verified static findings are already shown above.',
          'AI_NOT_CONFIGURED',
        );
      }
      const analysis = await resolveAnalysisForRequest(body.url, body.analysisId);
      const review = await aiService.reviewFindings(analysis, body.scope);
      res.json(review);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/docs/generate', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = generateDocSchema.parse(req.body);
      const analysis = await resolveAnalysisForRequest(body.url, body.analysisId);
      const doc = await generateDocument(analysis, body.type, body.useAI, aiService);
      res.json(doc);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/compare', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = compareRequestSchema.parse(req.body);
      const leftParsed = parseGitHubRepoUrl(body.leftUrl);
      const rightParsed = parseGitHubRepoUrl(body.rightUrl);
      if (
        leftParsed.owner.toLowerCase() === rightParsed.owner.toLowerCase() &&
        leftParsed.repo.toLowerCase() === rightParsed.repo.toLowerCase()
      ) {
        throw new HttpError(400, 'Please choose two different repositories to compare.', 'SAME_REPO');
      }

      const [leftFull, rightFull] = await Promise.all([
        analyzeRepository(body.leftUrl, { includeAI: false, maxFilesToScan: 18 }),
        analyzeRepository(body.rightUrl, { includeAI: false, maxFilesToScan: 18 }),
      ]);

      const leftDeps = new Set(leftFull.dependencies.items.map((d) => d.name.toLowerCase()));
      const rightDeps = new Set(rightFull.dependencies.items.map((d) => d.name.toLowerCase()));
      const sharedDependencies = Array.from(leftDeps).filter((d) => rightDeps.has(d)).sort();
      const onlyLeftDependencies = Array.from(leftDeps).filter((d) => !rightDeps.has(d)).sort().slice(0, 30);
      const onlyRightDependencies = Array.from(rightDeps).filter((d) => !leftDeps.has(d)).sort().slice(0, 30);

      const leftLangs = new Set(leftFull.languages.map((l) => l.language));
      const sharedLanguages = rightFull.languages
        .map((l) => l.language)
        .filter((l) => leftLangs.has(l));

      const winnerOf = (a: number, b: number, lowerIsBetter = false): 'left' | 'right' | 'tie' => {
        if (a === b) return 'tie';
        if (lowerIsBetter) return a < b ? 'left' : 'right';
        return a > b ? 'left' : 'right';
      };

      const metrics: CompareResponse['comparison']['metrics'] = [
        { metric: 'GitHub Stars', leftValue: leftFull.metadata.stars, rightValue: rightFull.metadata.stars, winner: winnerOf(leftFull.metadata.stars, rightFull.metadata.stars) },
        { metric: 'Forks', leftValue: leftFull.metadata.forks, rightValue: rightFull.metadata.forks, winner: winnerOf(leftFull.metadata.forks, rightFull.metadata.forks) },
        { metric: 'Active Files', leftValue: leftFull.stats.analyzedTreeFiles, rightValue: rightFull.stats.analyzedTreeFiles, winner: 'tie' },
        { metric: 'Test Files', leftValue: leftFull.stats.testFiles, rightValue: rightFull.stats.testFiles, winner: winnerOf(leftFull.stats.testFiles, rightFull.stats.testFiles) },
        { metric: 'Health Score (/100)', leftValue: leftFull.stats.healthScore, rightValue: rightFull.stats.healthScore, winner: winnerOf(leftFull.stats.healthScore, rightFull.stats.healthScore) },
        { metric: 'Static Security Score (/100)', leftValue: leftFull.securityScore, rightValue: rightFull.securityScore, winner: winnerOf(leftFull.securityScore, rightFull.securityScore) },
        { metric: 'Parsed Dependencies', leftValue: leftFull.dependencies.items.length, rightValue: rightFull.dependencies.items.length, winner: 'tie' },
        { metric: 'Bug Signals (sampled)', leftValue: leftFull.bugFindings.length, rightValue: rightFull.bugFindings.length, winner: winnerOf(leftFull.bugFindings.length, rightFull.bugFindings.length, true) },
        { metric: 'Security Findings (sampled)', leftValue: leftFull.securityFindings.length, rightValue: rightFull.securityFindings.length, winner: winnerOf(leftFull.securityFindings.length, rightFull.securityFindings.length, true) },
      ];

      let aiSummary: CompareResponse['aiSummary'] = null;
      if (body.includeAI && aiService.isConfigured()) {
        try {
          const metricsSummary = [
            `LEFT: ${leftFull.metadata.fullName} — ${leftFull.metadata.description || 'No description'}`,
            `RIGHT: ${rightFull.metadata.fullName} — ${rightFull.metadata.description || 'No description'}`,
            ...metrics.map((m) => `${m.metric}: ${leftFull.metadata.name}=${m.leftValue}, ${rightFull.metadata.name}=${m.rightValue}`),
            `Shared languages: ${sharedLanguages.join(', ') || 'None'}`,
            `Shared dependencies (${sharedDependencies.length}): ${sharedDependencies.slice(0, 20).join(', ') || 'None'}`,
          ].join('\n');
          aiSummary = await aiService.compareRepositories(
            leftFull.metadata.fullName,
            rightFull.metadata.fullName,
            metricsSummary,
          );
        } catch {
          aiSummary = null;
        }
      }

      const { aiInsights: _li, repoContextSummary: _lc, ...left } = leftFull;
      const { aiInsights: _ri, repoContextSummary: _rc, ...right } = rightFull;

      const payload: CompareResponse = {
        left,
        right,
        comparison: {
          sharedDependencies,
          onlyLeftDependencies,
          onlyRightDependencies,
          sharedLanguages,
          metrics,
        },
        aiSummary,
        comparedAt: new Date().toISOString(),
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  // Serve production Vite build when available (handles both dist-server/ and tsx server/src/)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidateDistDirs = [
    path.resolve(__dirname, '../dist'),
    path.resolve(__dirname, '../../dist'),
  ];
  const distDir = candidateDistDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));
  if (distDir) {
    app.use(express.static(distDir, { maxAge: '1y', immutable: true, index: false }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Invalid request parameters.',
        code: 'VALIDATION_ERROR',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      });
      return;
    }
    console.error('[RepoPilot API Error]', err);
    res.status(500).json({
      error: 'An unexpected server error occurred.',
      code: 'INTERNAL_ERROR',
    });
  });

  return app;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const aiSvc = new AIService(config);
  const app = createApp({ aiService: aiSvc });
  const host =
    process.env.HOST ||
    (config.isProduction || process.env.RAILWAY_ENVIRONMENT || process.env.PORT ? '0.0.0.0' : '127.0.0.1');
  app.listen(config.port, host, () => {
    const ai = aiSvc.getStatus();
    console.log(`RepoPilot AI API running at http://${host}:${config.port}`);
    console.log(`AI Provider: ${ai.configured ? `${ai.provider} (${ai.model})` : 'not configured (static analysis mode)'}`);
    console.log(`GitHub Token: ${config.githubToken ? 'configured (5,000 req/hr)' : 'not configured (60 req/hr)'}`);
    console.log(`Database: SQLite (${config.databasePath})`);
  });
}
