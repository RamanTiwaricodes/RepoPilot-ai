import {
  AIReviewResponse,
  AnalysisHistoryItem,
  AnalysisResponse,
  AnalysisStatusCheck,
  CompareResponse,
  DocGenerationResponse,
  FileDetailResponse,
  HealthStatusResponse,
} from '../types/repo';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      0,
      'Cannot connect to RepoPilot AI backend API. Make sure the server is running on port 3001.',
      'NETWORK_ERROR',
    );
  }

  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const message =
      (json && typeof json.error === 'string' && json.error) ||
      `Request failed with status ${res.status}.`;
    const code = (json && typeof json.code === 'string' && json.code) || 'API_ERROR';
    throw new ApiError(res.status, message, code);
  }

  return json as T;
}

export const api = {
  health(): Promise<HealthStatusResponse> {
    return apiRequest<HealthStatusResponse>('/api/health');
  },

  analyze(
    url: string,
    options?: {
      maxFilesToScan?: number;
      includeAI?: boolean;
      forceRefresh?: boolean;
      commitSha?: string;
      branch?: string;
    },
  ): Promise<AnalysisResponse> {
    return apiRequest<AnalysisResponse>('/api/analyze', {
      method: 'POST',
      body: JSON.stringify({
        url,
        maxFilesToScan: options?.maxFilesToScan ?? 24,
        includeAI: options?.includeAI ?? true,
        forceRefresh: options?.forceRefresh ?? false,
        ...(options?.commitSha ? { commitSha: options.commitSha } : {}),
        ...(options?.branch ? { branch: options.branch } : {}),
      }),
    });
  },

  listAnalyses(repo?: string, limit = 50): Promise<{ items: AnalysisHistoryItem[]; total: number }> {
    const params = new URLSearchParams();
    if (repo) params.set('repo', repo);
    params.set('limit', String(limit));
    return apiRequest<{ items: AnalysisHistoryItem[]; total: number }>(`/api/analyses?${params.toString()}`);
  },

  getAnalysis(id: string): Promise<AnalysisResponse> {
    return apiRequest<AnalysisResponse>(`/api/analyses/${encodeURIComponent(id)}`);
  },

  checkAnalysisStatus(id: string): Promise<AnalysisStatusCheck> {
    return apiRequest<AnalysisStatusCheck>(`/api/analyses/${encodeURIComponent(id)}/status`);
  },

  explainFile(
    url: string,
    path: string,
    options?: {
      branch?: string;
      commitSha?: string | null;
      analysisId?: string;
      includeAI?: boolean;
    },
  ): Promise<FileDetailResponse> {
    return apiRequest<FileDetailResponse>('/api/file/explain', {
      method: 'POST',
      body: JSON.stringify({
        url,
        path,
        branch: options?.branch,
        ...(options?.commitSha ? { commitSha: options.commitSha } : {}),
        ...(options?.analysisId ? { analysisId: options.analysisId } : {}),
        includeAI: options?.includeAI ?? true,
      }),
    });
  },

  chat(
    url: string,
    message: string,
    history: Array<{ role: 'user' | 'assistant'; content: string }>,
    analysisId?: string,
  ): Promise<AIReviewResponse> {
    return apiRequest<AIReviewResponse>('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ url, message, history, ...(analysisId ? { analysisId } : {}) }),
    });
  },

  review(url: string, scope: 'bugs' | 'security', analysisId?: string): Promise<AIReviewResponse> {
    return apiRequest<AIReviewResponse>('/api/review', {
      method: 'POST',
      body: JSON.stringify({ url, scope, ...(analysisId ? { analysisId } : {}) }),
    });
  },

  generateDoc(
    url: string,
    type: DocGenerationResponse['type'],
    useAI = true,
    analysisId?: string,
  ): Promise<DocGenerationResponse> {
    return apiRequest<DocGenerationResponse>('/api/docs/generate', {
      method: 'POST',
      body: JSON.stringify({ url, type, useAI, ...(analysisId ? { analysisId } : {}) }),
    });
  },

  compare(leftUrl: string, rightUrl: string, includeAI = true): Promise<CompareResponse> {
    return apiRequest<CompareResponse>('/api/compare', {
      method: 'POST',
      body: JSON.stringify({ leftUrl, rightUrl, includeAI }),
    });
  },
};
