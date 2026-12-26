import { AIProviderName, ServerConfig } from '../config.js';
import { HttpError } from '../lib/httpError.js';
import { AIInsightBundle, AnalysisResponse } from '../types.js';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const STRICT_GROUNDING_RULES = `CRITICAL GROUNDING RULES:
1. Only reference file paths, dependencies, symbols, bugs, and architecture relationships that EXPLICITLY appear in the provided repository context.
2. NEVER invent, guess, or fabricate file names, function names, dependencies, CVEs, or vulnerabilities.
3. If the provided context does not contain enough evidence to answer something, explicitly state: "Not verified in the sampled repository files."
4. Cite exact file paths in backticks (e.g., \`src/index.ts\`) whenever describing behavior or recommendations.
5. Clearly distinguish verified facts from AI-generated suggestions.`;

export class AIService {
  private readonly config: ServerConfig;

  constructor(config: ServerConfig) {
    this.config = config;
  }

  getStatus(): { configured: boolean; provider: AIProviderName | null; model: string | null; note?: string } {
    const provider = this.config.aiProvider;
    if (!provider) {
      return {
        configured: false,
        provider: null,
        model: null,
        note: 'No server-side AI key configured. Set GROQ_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY in .env to enable AI features. All static analysis modules work fully without a key.',
      };
    }
    return {
      configured: true,
      provider,
      model: this.getActiveModel(provider),
    };
  }

  private getActiveModel(provider: AIProviderName): string {
    if (provider === 'groq') return this.config.groqModel;
    if (provider === 'gemini') return this.config.geminiModel;
    return this.config.openaiModel;
  }

  isConfigured(): boolean {
    return this.config.aiProvider !== null;
  }

  async complete(messages: ChatMessage[], maxTokens = 2048): Promise<{
    text: string;
    provider: AIProviderName;
    model: string;
  }> {
    const provider = this.config.aiProvider;
    if (!provider) {
      throw new HttpError(
        503,
        'AI provider is not configured on the server. Add GROQ_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY to your server .env file and restart.',
        'AI_NOT_CONFIGURED',
      );
    }

    const model = this.getActiveModel(provider);

    if (provider === 'groq' && this.config.groqApiKey) {
      const text = await this.callOpenAICompatible(
        'https://api.groq.com/openai/v1/chat/completions',
        this.config.groqApiKey,
        model,
        messages,
        maxTokens,
      );
      return { text, provider, model };
    }

    if (provider === 'openai' && this.config.openaiApiKey) {
      const text = await this.callOpenAICompatible(
        'https://api.openai.com/v1/chat/completions',
        this.config.openaiApiKey,
        model,
        messages,
        maxTokens,
      );
      return { text, provider, model };
    }

    if (provider === 'gemini' && this.config.geminiApiKey) {
      const text = await this.callGemini(this.config.geminiApiKey, model, messages, maxTokens);
      return { text, provider, model };
    }

    throw new HttpError(503, 'Selected AI provider key is missing.', 'AI_NOT_CONFIGURED');
  }

  private async callOpenAICompatible(
    endpoint: string,
    apiKey: string,
    model: string,
    messages: ChatMessage[],
    maxTokens: number,
  ): Promise<string> {
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: maxTokens,
          temperature: 0.2,
        }),
        signal: AbortSignal.timeout(45000),
      });
    } catch {
      throw new HttpError(502, 'AI provider request failed or timed out.', 'AI_UPSTREAM_ERROR');
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new HttpError(
        res.status === 429 ? 429 : 502,
        body.error?.message || `AI provider returned status ${res.status}.`,
        'AI_UPSTREAM_ERROR',
      );
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new HttpError(502, 'AI provider returned an empty response.', 'AI_EMPTY_RESPONSE');
    }
    return text;
  }

  private async callGemini(
    apiKey: string,
    model: string,
    messages: ChatMessage[],
    maxTokens: number,
  ): Promise<string> {
    const systemText = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(systemText ? { system_instruction: { parts: [{ text: systemText }] } } : {}),
          contents,
          generationConfig: {
            maxOutputTokens: maxTokens,
            temperature: 0.2,
          },
        }),
        signal: AbortSignal.timeout(45000),
      });
    } catch {
      throw new HttpError(502, 'Gemini API request failed or timed out.', 'AI_UPSTREAM_ERROR');
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new HttpError(
        res.status === 429 ? 429 : 502,
        body.error?.message || `Gemini API returned status ${res.status}.`,
        'AI_UPSTREAM_ERROR',
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
    if (!text) {
      throw new HttpError(502, 'Gemini API returned an empty response.', 'AI_EMPTY_RESPONSE');
    }
    return text;
  }

  private safeParseJson<T>(raw: string): T | null {
    const cleaned = raw.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (!match) return null;
      try {
        return JSON.parse(match[0]) as T;
      } catch {
        return null;
      }
    }
  }

  async generateRepoInsights(contextSummary: string): Promise<AIInsightBundle | null> {
    if (!this.isConfigured()) return null;

    const systemPrompt = `You are RepoPilot AI, a senior software architect analyzing a GitHub repository.
${STRICT_GROUNDING_RULES}

Return ONLY valid JSON (no markdown fences) matching this exact structure:
{
  "summary": "2-3 grounded sentences describing the repo based strictly on the provided context",
  "architecturePattern": "Short label such as Layered Monolith, CLI Tool, Frontend SPA, API Service, Library, or Unclear from sampled files",
  "architectureNotes": ["Specific verified observations citing file paths"],
  "keyStrengths": ["Concrete strengths observed in the tree/config/code"],
  "suggestedNextSteps": [{"title": "Short title", "detail": "Actionable suggestion", "files": ["existing/path"]}],
  "onboardingPath": [{"step": 1, "title": "Step title", "description": "What to read/run", "files": ["existing/path"]}],
  "caveats": ["Limitations or gaps observed in the sampled files"]
}`;

    const result = await this.complete(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Repository context:\n\n${contextSummary.slice(0, 14000)}` },
      ],
      2048,
    );

    const parsed = this.safeParseJson<Partial<AIInsightBundle>>(result.text);
    if (!parsed || typeof parsed.summary !== 'string') {
      return null;
    }

    return {
      provider: result.provider,
      model: result.model,
      generatedAt: new Date().toISOString(),
      summary: parsed.summary,
      architecturePattern: parsed.architecturePattern || 'Not determined',
      architectureNotes: Array.isArray(parsed.architectureNotes) ? parsed.architectureNotes.slice(0, 8) : [],
      keyStrengths: Array.isArray(parsed.keyStrengths) ? parsed.keyStrengths.slice(0, 6) : [],
      suggestedNextSteps: Array.isArray(parsed.suggestedNextSteps) ? parsed.suggestedNextSteps.slice(0, 6) : [],
      onboardingPath: Array.isArray(parsed.onboardingPath) ? parsed.onboardingPath.slice(0, 8) : [],
      caveats: Array.isArray(parsed.caveats) ? parsed.caveats.slice(0, 6) : [],
      origin: 'ai-suggestion',
    };
  }

  async explainFile(
    fullName: string,
    filePath: string,
    content: string,
  ): Promise<{ text: string; provider: string; model: string; origin: 'ai-suggestion' } | null> {
    if (!this.isConfigured()) return null;

    const result = await this.complete(
      [
        {
          role: 'system',
          content: `You are RepoPilot AI explaining a single source file from \`${fullName}\`.
${STRICT_GROUNDING_RULES}

Structure your explanation with concise Markdown sections:
### Purpose
### Key Components & Flow
### Dependencies & Collaborators
### Notable Risks or Edge Cases
Cite line numbers or exact symbol names from the provided code.`,
        },
        {
          role: 'user',
          content: `File: ${filePath}\n\n\`\`\`\n${content.slice(0, 14000)}\n\`\`\``,
        },
      ],
      1800,
    );

    return {
      text: result.text,
      provider: result.provider,
      model: result.model,
      origin: 'ai-suggestion',
    };
  }

  async chatAboutRepo(
    fullName: string,
    contextSummary: string,
    history: Array<{ role: 'user' | 'assistant'; content: string }>,
    question: string,
  ): Promise<{ text: string; provider: string; model: string; origin: 'ai-suggestion' }> {
    const result = await this.complete(
      [
        {
          role: 'system',
          content: `You are RepoPilot AI, an engineering assistant grounded strictly in the GitHub repository \`${fullName}\`.
${STRICT_GROUNDING_RULES}

When citing code, include the exact file path and line context available below. Be concise, practical, and technically accurate.

REPOSITORY CONTEXT:
${contextSummary.slice(0, 14000)}`,
        },
        ...history.slice(-10),
        { role: 'user', content: question },
      ],
      2048,
    );

    return {
      text: result.text,
      provider: result.provider,
      model: result.model,
      origin: 'ai-suggestion',
    };
  }

  async reviewFindings(
    analysis: AnalysisResponse,
    scope: 'bugs' | 'security',
  ): Promise<{ text: string; provider: string; model: string; origin: 'ai-suggestion' }> {
    const items = (scope === 'bugs' ? analysis.bugFindings : analysis.securityFindings).slice(0, 20);
    const listText = items.length
      ? items
          .map(
            (f, i) =>
              `${i + 1}. [${f.severity.toUpperCase()}] ${f.title} — \`${f.file}:${f.line}\` — \`${f.snippet}\``,
          )
          .join('\n')
      : 'No static findings triggered in the sampled files.';

    const result = await this.complete(
      [
        {
          role: 'system',
          content: `You are RepoPilot AI reviewing static ${scope} scan results for \`${analysis.metadata.fullName}\`.
${STRICT_GROUNDING_RULES}

Do NOT invent new vulnerabilities or bugs outside the verified findings and sampled files. Triage the real findings above:
1. Prioritized Action Plan (which findings matter most and why, flagging likely false positives honestly)
2. Concrete Remediation Guidance referencing exact \`file:line\`
3. Gaps to Inspect Manually (things static regex scanning cannot verify)`,
        },
        {
          role: 'user',
          content: `Verified static ${scope} findings (${items.length} shown of ${scope === 'bugs' ? analysis.bugFindings.length : analysis.securityFindings.length}):\n\n${listText}\n\nRepo Summary:\n${analysis.repoContextSummary.slice(0, 5000)}`,
        },
      ],
      1800,
    );

    return {
      text: result.text,
      provider: result.provider,
      model: result.model,
      origin: 'ai-suggestion',
    };
  }

  async compareRepositories(
    leftName: string,
    rightName: string,
    metricsSummary: string,
  ): Promise<{ text: string; provider: string; model: string; origin: 'ai-suggestion' } | null> {
    if (!this.isConfigured()) return null;

    const result = await this.complete(
      [
        {
          role: 'system',
          content: `You are RepoPilot AI comparing two real GitHub repositories: \`${leftName}\` and \`${rightName}\`.
${STRICT_GROUNDING_RULES}
Base every claim strictly on the supplied verified metrics. Provide a concise Markdown comparison covering: Architectural & Ecosystem Fit, Maintenance & Quality Signals, Dependency & Security Posture, and When to Choose Each.`,
        },
        { role: 'user', content: metricsSummary },
      ],
      1400,
    );

    return {
      text: result.text,
      provider: result.provider,
      model: result.model,
      origin: 'ai-suggestion',
    };
  }
}
