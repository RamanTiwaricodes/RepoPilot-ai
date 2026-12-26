# RepoPilot AI v2.0

> Grounded AI Developer Platform for GitHub Repository Intelligence

RepoPilot AI transforms any public GitHub repository into a structured engineering workspace — combining **verified deterministic analysis** (metadata, smart file filtering, import-based architecture graphs, static bug & security scanning, dependency manifest parsing, side-by-side comparison, and exports) with an **optional, secure server-side AI backend** (Groq, Google Gemini, or OpenAI) for grounded explanations, repository chat, triage, and documentation generation.

Originally created for the **IBM Bob Hackathon 2026** (IBM watsonx Code Assistant / Bob IDE) and redesigned as a full-stack React + TypeScript + Express platform.

---

## Core Design Principle: Verified vs. AI Suggestion

Every output in RepoPilot AI carries an explicit provenance badge:

- **Verified** — Deterministic results computed directly from GitHub API responses, parsed package manifests, import statements, and static pattern rules with exact `file:line` references.
- **AI Suggestion** — Optional LLM-generated synthesis grounded strictly in sampled repository files.

If no AI API key is configured on the server, **all static modules still run completely and accurately** with zero fabricated data.

---

## Modules

1. **Repository Analyzer** — GitHub metadata, smart noise filtering (ignores `node_modules`, `dist`, lockfiles, binaries), language breakdown, hygiene checks, and searchable file explorer.
2. **AI Code Explainer** — Live source code preview with line numbers, AST-light structure extraction (imports, exports, functions, classes, routes), and grounded AI explanation.
3. **Architecture Visualizer** — Interactive zoomable SVG dependency graph built from real relative imports, layer coloring, click-to-inspect edges, Mermaid syntax view, and SVG export.
4. **Smart Bug Detector** — Static pattern scanner for empty catch blocks, bare Python `except:`, unbounded `fetch()`, loose equality, `TODO`/`FIXME` markers, and optional AI triage.
5. **Security Insights** — Masked hardcoded secret detection, XSS sinks (`innerHTML`, `dangerouslySetInnerHTML`), `eval`, unsafe shell/deserialization patterns, committed `.env` checks, CWE references, and hygiene score.
6. **Dependency Analyzer** — Real manifest parsers for `package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, and `Gemfile` with unpinned/insecure spec flags and CSV export.
7. **AI Repository Chat** — Multi-turn Q&A grounded in the repository tree, manifests, and sampled source code with explicit file path citations.
8. **Documentation Generator** — Generates verified (or AI-enhanced) `ONBOARDING.md`, `ARCHITECTURE.md`, `SECURITY_REPORT.md`, and `ANALYSIS_REPORT.md`.
9. **Repository Comparison** — Side-by-side benchmark of two real public GitHub repositories across health score, security score, test presence, shared/unique dependencies, and static findings.
10. **Export Center** — Client-side downloads for JSON bundles, CSV tables (dependencies, bugs, security), Mermaid (`.mmd`), SVG diagrams, and Markdown reports.

---

## Git Commit SHA-Based Analysis Versioning

Every repository analysis is pinned to an **exact Git commit SHA** and persisted immutably in a relational SQLite database (`node:sqlite`, stored at `DATABASE_PATH`, default `data/repopilot.sqlite`):

- **Commit SHA Tracking:** Resolves the branch `HEAD` commit SHA (or an explicit `commitSha`) and fetches both the recursive tree and raw files at that exact immutable SHA.
- **Reproducible File References:** Stores sampled file contents in `analysis_file_snapshots` and line-level findings/import edges in `analysis_references` with GitHub blob permalinks (`.../blob/<sha>/<path>#L<line>`). Historical references remain readable even if files are later modified, renamed, or deleted.
- **Analysis History & Change Detection:** Never silently overwrites prior analyses. Every fresh run receives a unique UUID (`analysisId`). Users can inspect past snapshots, check whether branch `HEAD` has moved, and trigger a fresh analysis on the latest commit.
- **Backward Compatibility:** Legacy records lacking commit metadata are stored and displayed cleanly with `isLegacy: true`.

### Database Schema (`server/src/services/database.ts`)

- `schema_migrations` — tracks applied idempotent migrations
- `repositories` — canonical repository metadata and `latest_known_sha`
- `commits` — deduplicated `(repository_id, sha)` commit records
- `analyses` — immutable UUID-keyed analysis records linked to `repositories` and `commits`
- `analysis_file_snapshots` — exact captured source/config content per `(analysis_id, path)`
- `analysis_references` — reproducible line references and commit-pinned GitHub permalinks

### Versioning API Endpoints

- `POST /api/analyze` — accepts optional `commitSha` and `branch`; returns `analysisId`, `commit`, `latestCommitSha`, `isOutdated`, and commit-pinned permalinks
- `GET /api/analyses?repo=owner/repo` — lists stored analysis history (newest first)
- `GET /api/analyses/:id` — retrieves a specific immutable analysis snapshot
- `GET /api/analyses/:id/status` — checks live GitHub branch `HEAD` to detect outdated analyses
- `GET /api/analyses/:id/references` — lists all stored reproducible file/line references
- `POST /api/file/explain` — serves from `analysis_file_snapshots` first when `analysisId` is provided (`source: "snapshot"`), falling back to commit-pinned raw fetch (`source: "commit"`)

---

## Security Architecture

- **Zero client-side API keys**: `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, and `GITHUB_TOKEN` are read **exclusively** on the Express server via `process.env`.
- **Zero keys in `localStorage`**: Browser storage only stores non-sensitive recent public repository history metadata.
- **Strict input validation & SSRF protection**: All API payloads are validated with `zod`, and GitHub fetching is restricted strictly to `github.com` / `api.github.com` / `raw.githubusercontent.com` with path-traversal blocking.
- **Safe Markdown rendering**: Rendered via `react-markdown` + `remark-gfm` (no raw `innerHTML` injection).
- **Rate-limit awareness**: Tracks GitHub `x-ratelimit-*` headers, returns clear reset guidance, and caches analyses in memory for 15 minutes.
- **HTTP hardening**: Express `helmet`, configurable CORS, and API rate limiting (`express-rate-limit`).

---

## Quick Start

### Prerequisites

- **Node.js 20+** (tested on Node 24)
- **npm**

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables (optional)

```bash
cp .env.example .env
```

Inside `.env`:

- `GITHUB_TOKEN` *(optional)* — Read-only PAT to raise GitHub API limits from **60** to **5,000 req/hr**.
- `GROQ_API_KEY` / `GEMINI_API_KEY` / `OPENAI_API_KEY` *(optional)* — Enable grounded AI insights, Code Explainer, Chat, Triage, and AI-enhanced Docs.

> Never commit `.env` to Git. It is already listed in `.gitignore`.

### 3. Run in development

```bash
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend API (Express): `http://localhost:3001` (proxied automatically via `/api`)

### 4. Typecheck, test, and build for production

```bash
npm run typecheck
npm test
npm run build
npm start
```

In production, `npm start` serves both the built React SPA (`dist/`) and the secure `/api/*` backend from a single Node process.

---

## Project Structure

```text
├── server/src/
│   ├── index.ts              # Express 5 API server + security middleware
│   ├── config.ts             # Server-only environment config
│   ├── lib/                  # Validation (Zod/SSRF), TTL cache, errors
│   └── services/
│       ├── github.ts         # GitHub REST client, rate limits, smart sampling
│       ├── analyzers.ts      # Languages, health, imports/arch, bugs, security
│       ├── dependencies.ts   # Multi-ecosystem manifest parser
│       ├── ai.ts             # Grounded multi-provider AI gateway
│       └── docs.ts           # Verified + AI-assisted Markdown generators
├── src/
│   ├── components/           # Design system primitives, landing page, sidebar, topbar
│   ├── modules/              # All 10 platform modules + Dashboard
│   ├── lib/                  # Typed API client, export utils, safe history storage
│   └── types/                # Shared TypeScript interfaces
├── tests/                    # Automated unit & API integration tests (node:test)
├── legacy/index.html         # Preserved original single-file prototype
└── bob_task_*.md             # Preserved original IBM Bob Hackathon session logs
```

---

## Original Attribution & License

- Originally built for the **IBM Bob Hackathon 2026** using IBM watsonx Code Assistant (Bob IDE).
- Original single-file prototype preserved in [`legacy/index.html`](legacy/index.html) and original session logs preserved as `bob_task_*.md`.
- License: MIT License (as declared in the original repository README; add a `LICENSE` file with the copyright holder's name before publishing).
