import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  AnalysisHistoryItem,
  AnalysisReferenceRecord,
  AnalysisResponse,
  CommitInfo,
} from '../types.js';

const MAX_SNAPSHOT_CHARS = 60_000;

interface RawAnalysisRow {
  id: string;
  repository_id: string;
  full_name: string;
  html_url: string;
  latest_known_sha: string | null;
  commit_id: string | null;
  commit_sha: string | null;
  commit_message: string | null;
  commit_author: string | null;
  committed_at: string | null;
  branch: string;
  analyzed_at: string;
  health_score: number;
  security_score: number;
  bug_count: number;
  security_count: number;
  dependency_count: number;
  total_files: number;
  is_legacy: number;
  payload_json: string;
  context_summary: string;
}

export interface FileSnapshotRecord {
  analysisId: string;
  commitSha: string | null;
  path: string;
  content: string;
  sizeBytes: number;
  truncated: boolean;
}

export class AnalysisDatabase {
  private readonly db: DatabaseSync;
  readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS repositories (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL UNIQUE,
        owner TEXT NOT NULL,
        name TEXT NOT NULL,
        html_url TEXT NOT NULL,
        default_branch TEXT,
        latest_known_sha TEXT,
        latest_checked_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS commits (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        sha TEXT NOT NULL,
        branch TEXT NOT NULL,
        message TEXT,
        author TEXT,
        committed_at TEXT,
        html_url TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        UNIQUE (repository_id, sha)
      );

      CREATE TABLE IF NOT EXISTS analyses (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        commit_id TEXT,
        commit_sha TEXT,
        branch TEXT NOT NULL,
        analyzed_at TEXT NOT NULL,
        health_score INTEGER NOT NULL DEFAULT 0,
        security_score INTEGER NOT NULL DEFAULT 0,
        bug_count INTEGER NOT NULL DEFAULT 0,
        security_count INTEGER NOT NULL DEFAULT 0,
        dependency_count INTEGER NOT NULL DEFAULT 0,
        total_files INTEGER NOT NULL DEFAULT 0,
        is_legacy INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL,
        context_summary TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (commit_id) REFERENCES commits(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS analysis_file_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        analysis_id TEXT NOT NULL,
        commit_sha TEXT,
        path TEXT NOT NULL,
        content TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        truncated INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE,
        UNIQUE (analysis_id, path)
      );

      CREATE TABLE IF NOT EXISTS analysis_references (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        analysis_id TEXT NOT NULL,
        commit_sha TEXT,
        ref_type TEXT NOT NULL,
        file_path TEXT NOT NULL,
        line_number INTEGER,
        label TEXT NOT NULL,
        snippet TEXT NOT NULL DEFAULT '',
        permalink TEXT,
        FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_analyses_repo_time ON analyses(repository_id, analyzed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_analyses_commit_sha ON analyses(commit_sha);
      CREATE INDEX IF NOT EXISTS idx_commits_repo_sha ON commits(repository_id, sha);
      CREATE INDEX IF NOT EXISTS idx_snapshots_analysis_path ON analysis_file_snapshots(analysis_id, path);
      CREATE INDEX IF NOT EXISTS idx_refs_analysis ON analysis_references(analysis_id);
    `);

    const applied = this.db
      .prepare('SELECT 1 FROM schema_migrations WHERE version = ?')
      .get(1);
    if (!applied) {
      this.db
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(1, 'commit_sha_versioning_v1', new Date().toISOString());
    }
  }

  close(): void {
    this.db.close();
  }

  private normalizeRepoId(fullName: string): string {
    return fullName.trim().toLowerCase();
  }

  updateLatestKnownCommit(fullName: string, latestSha: string, checkedAt = new Date().toISOString()): void {
    const repoId = this.normalizeRepoId(fullName);
    this.db
      .prepare(
        `UPDATE repositories
         SET latest_known_sha = ?, latest_checked_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(latestSha.toLowerCase(), checkedAt, checkedAt, repoId);
  }

  saveAnalysis(
    analysis: AnalysisResponse,
    fileContents: Record<string, string>,
    references: Omit<AnalysisReferenceRecord, 'id'>[],
    options?: { isLegacy?: boolean },
  ): void {
    const now = new Date().toISOString();
    const repoId = this.normalizeRepoId(analysis.metadata.fullName);
    const commitSha = analysis.commit?.sha?.toLowerCase() ?? null;
    const commitId = commitSha ? `${repoId}@${commitSha}` : null;
    const isLegacy = options?.isLegacy ? 1 : commitSha ? 0 : 1;

    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare(
          `INSERT INTO repositories (id, full_name, owner, name, html_url, default_branch, latest_known_sha, latest_checked_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             full_name = excluded.full_name,
             html_url = excluded.html_url,
             default_branch = excluded.default_branch,
             latest_known_sha = COALESCE(excluded.latest_known_sha, repositories.latest_known_sha),
             latest_checked_at = COALESCE(excluded.latest_checked_at, repositories.latest_checked_at),
             updated_at = excluded.updated_at`,
        )
        .run(
          repoId,
          analysis.metadata.fullName,
          analysis.metadata.owner,
          analysis.metadata.name,
          analysis.metadata.htmlUrl,
          analysis.metadata.defaultBranch,
          analysis.latestCommitSha ? analysis.latestCommitSha.toLowerCase() : commitSha,
          commitSha ? now : null,
          now,
          now,
        );

      if (analysis.commit && commitId && commitSha) {
        this.db
          .prepare(
            `INSERT INTO commits (id, repository_id, sha, branch, message, author, committed_at, html_url, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(repository_id, sha) DO UPDATE SET
               message = COALESCE(NULLIF(excluded.message, ''), commits.message),
               author = COALESCE(NULLIF(excluded.author, ''), commits.author),
               committed_at = COALESCE(NULLIF(excluded.committed_at, ''), commits.committed_at),
               html_url = COALESCE(NULLIF(excluded.html_url, ''), commits.html_url)`,
          )
          .run(
            commitId,
            repoId,
            commitSha,
            analysis.commit.branch,
            analysis.commit.message,
            analysis.commit.author,
            analysis.commit.committedAt,
            analysis.commit.htmlUrl,
            now,
          );
      }

      this.db
        .prepare(
          `INSERT INTO analyses (
             id, repository_id, commit_id, commit_sha, branch, analyzed_at,
             health_score, security_score, bug_count, security_count,
             dependency_count, total_files, is_legacy, payload_json, context_summary
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          analysis.analysisId,
          repoId,
          commitId,
          commitSha,
          analysis.commit?.branch || analysis.metadata.defaultBranch,
          analysis.analyzedAt,
          analysis.stats.healthScore,
          analysis.securityScore,
          analysis.bugFindings.length,
          analysis.securityFindings.length,
          analysis.dependencies.items.length,
          analysis.stats.analyzedTreeFiles,
          isLegacy,
          JSON.stringify(analysis),
          analysis.repoContextSummary,
        );

      const insertSnapshot = this.db.prepare(
        `INSERT OR REPLACE INTO analysis_file_snapshots
           (analysis_id, commit_sha, path, content, size_bytes, truncated)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const [filePath, rawContent] of Object.entries(fileContents)) {
        const truncated = rawContent.length > MAX_SNAPSHOT_CHARS ? 1 : 0;
        const storedContent = truncated ? rawContent.slice(0, MAX_SNAPSHOT_CHARS) : rawContent;
        insertSnapshot.run(
          analysis.analysisId,
          commitSha,
          filePath,
          storedContent,
          Buffer.byteLength(rawContent, 'utf8'),
          truncated,
        );
      }

      const insertRef = this.db.prepare(
        `INSERT INTO analysis_references
           (analysis_id, commit_sha, ref_type, file_path, line_number, label, snippet, permalink)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const ref of references) {
        insertRef.run(
          analysis.analysisId,
          ref.commitSha,
          ref.refType,
          ref.filePath,
          ref.lineNumber,
          ref.label,
          ref.snippet,
          ref.permalink,
        );
      }

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  getLatestAnalysisForRepoAndSha(fullName: string, commitSha: string): AnalysisResponse | null {
    const repoId = this.normalizeRepoId(fullName);
    const row = this.db
      .prepare(
        `SELECT a.payload_json, r.latest_known_sha
         FROM analyses a
         JOIN repositories r ON r.id = a.repository_id
         WHERE a.repository_id = ? AND a.commit_sha = ?
         ORDER BY a.analyzed_at DESC
         LIMIT 1`,
      )
      .get(repoId, commitSha.toLowerCase()) as { payload_json: string; latest_known_sha: string | null } | undefined;

    if (!row) return null;
    const parsed = JSON.parse(row.payload_json) as AnalysisResponse;
    const latestSha = row.latest_known_sha ?? parsed.latestCommitSha;
    const isOutdated = Boolean(
      parsed.commit?.sha && latestSha && parsed.commit.sha.toLowerCase() !== latestSha.toLowerCase(),
    );
    return {
      ...parsed,
      latestCommitSha: latestSha,
      isOutdated,
      cached: true,
    };
  }

  getAnalysisById(analysisId: string): AnalysisResponse | null {
    const row = this.db
      .prepare(
        `SELECT a.*, r.full_name, r.html_url, r.latest_known_sha,
                c.message AS commit_message, c.author AS commit_author, c.committed_at
         FROM analyses a
         JOIN repositories r ON r.id = a.repository_id
         LEFT JOIN commits c ON c.id = a.commit_id
         WHERE a.id = ?`,
      )
      .get(analysisId) as unknown as RawAnalysisRow | undefined;

    if (!row) return null;

    const latestRow = this.db
      .prepare(
        `SELECT id FROM analyses WHERE repository_id = ? ORDER BY analyzed_at DESC LIMIT 1`,
      )
      .get(row.repository_id) as { id: string } | undefined;

    const parsed = JSON.parse(row.payload_json) as AnalysisResponse;
    const latestSha = row.latest_known_sha ?? parsed.latestCommitSha ?? null;
    const analyzedSha = row.commit_sha ?? parsed.commit?.sha ?? null;
    const isOutdated = Boolean(
      analyzedSha && latestSha && analyzedSha.toLowerCase() !== latestSha.toLowerCase(),
    );
    const isHistorical = latestRow ? latestRow.id !== row.id : false;

    const commit: CommitInfo | null =
      parsed.commit ??
      (row.commit_sha
        ? {
            sha: row.commit_sha,
            shortSha: row.commit_sha.slice(0, 7),
            branch: row.branch,
            message: row.commit_message ?? '',
            author: row.commit_author ?? '',
            committedAt: row.committed_at ?? row.analyzed_at,
            htmlUrl: `${row.html_url}/commit/${row.commit_sha}`,
          }
        : null);

    return {
      ...parsed,
      analysisId: row.id,
      commit,
      latestCommitSha: latestSha,
      isOutdated,
      isHistorical,
      isLegacy: Boolean(row.is_legacy) || !analyzedSha,
      cached: true,
    };
  }

  listAnalyses(repoFullName?: string, limit = 50): AnalysisHistoryItem[] {
    const safeLimit = Math.max(1, Math.min(200, limit));
    let rows: RawAnalysisRow[];

    if (repoFullName) {
      rows = this.db
        .prepare(
          `SELECT a.*, r.full_name, r.html_url, r.latest_known_sha,
                  c.message AS commit_message, c.author AS commit_author, c.committed_at
           FROM analyses a
           JOIN repositories r ON r.id = a.repository_id
           LEFT JOIN commits c ON c.id = a.commit_id
           WHERE a.repository_id = ?
           ORDER BY a.analyzed_at DESC
           LIMIT ?`,
        )
        .all(this.normalizeRepoId(repoFullName), safeLimit) as unknown as RawAnalysisRow[];
    } else {
      rows = this.db
        .prepare(
          `SELECT a.*, r.full_name, r.html_url, r.latest_known_sha,
                  c.message AS commit_message, c.author AS commit_author, c.committed_at
           FROM analyses a
           JOIN repositories r ON r.id = a.repository_id
           LEFT JOIN commits c ON c.id = a.commit_id
           ORDER BY a.analyzed_at DESC
           LIMIT ?`,
        )
        .all(safeLimit) as unknown as RawAnalysisRow[];
    }

    const latestByRepo = new Map<string, string>();
    for (const row of rows) {
      if (!latestByRepo.has(row.repository_id)) {
        const latest = this.db
          .prepare(`SELECT id FROM analyses WHERE repository_id = ? ORDER BY analyzed_at DESC LIMIT 1`)
          .get(row.repository_id) as { id: string } | undefined;
        if (latest) latestByRepo.set(row.repository_id, latest.id);
      }
    }

    return rows.map((row) => {
      const latestSha = row.latest_known_sha ?? null;
      const isOutdated = Boolean(
        row.commit_sha && latestSha && row.commit_sha.toLowerCase() !== latestSha.toLowerCase(),
      );
      return {
        id: row.id,
        repositoryId: row.repository_id,
        fullName: row.full_name,
        htmlUrl: row.html_url,
        commitSha: row.commit_sha,
        shortSha: row.commit_sha ? row.commit_sha.slice(0, 7) : null,
        commitMessage: row.commit_message,
        commitAuthor: row.commit_author,
        committedAt: row.committed_at,
        branch: row.branch,
        analyzedAt: row.analyzed_at,
        healthScore: row.health_score,
        securityScore: row.security_score,
        bugCount: row.bug_count,
        securityCount: row.security_count,
        dependencyCount: row.dependency_count,
        totalFiles: row.total_files,
        isLegacy: Boolean(row.is_legacy) || !row.commit_sha,
        latestCommitSha: latestSha,
        isOutdated,
        isLatestAnalyzed: latestByRepo.get(row.repository_id) === row.id,
      };
    });
  }

  getFileSnapshot(analysisId: string, filePath: string): FileSnapshotRecord | null {
    const row = this.db
      .prepare(
        `SELECT analysis_id, commit_sha, path, content, size_bytes, truncated
         FROM analysis_file_snapshots
         WHERE analysis_id = ? AND path = ?`,
      )
      .get(analysisId, filePath) as
      | {
          analysis_id: string;
          commit_sha: string | null;
          path: string;
          content: string;
          size_bytes: number;
          truncated: number;
        }
      | undefined;

    if (!row) return null;
    return {
      analysisId: row.analysis_id,
      commitSha: row.commit_sha,
      path: row.path,
      content: row.content,
      sizeBytes: row.size_bytes,
      truncated: Boolean(row.truncated),
    };
  }

  getReferences(analysisId: string): AnalysisReferenceRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, analysis_id, commit_sha, ref_type, file_path, line_number, label, snippet, permalink
         FROM analysis_references
         WHERE analysis_id = ?
         ORDER BY id ASC`,
      )
      .all(analysisId) as Array<{
      id: number;
      analysis_id: string;
      commit_sha: string | null;
      ref_type: AnalysisReferenceRecord['refType'];
      file_path: string;
      line_number: number | null;
      label: string;
      snippet: string;
      permalink: string | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      analysisId: r.analysis_id,
      commitSha: r.commit_sha,
      refType: r.ref_type,
      filePath: r.file_path,
      lineNumber: r.line_number,
      label: r.label,
      snippet: r.snippet,
      permalink: r.permalink,
    }));
  }
}
