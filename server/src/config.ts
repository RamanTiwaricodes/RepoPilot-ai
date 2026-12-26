import dotenv from 'dotenv';

dotenv.config();

export type AIProviderName = 'groq' | 'gemini' | 'openai';

export interface ServerConfig {
  port: number;
  corsOrigins: string[];
  githubToken: string | undefined;
  aiProvider: AIProviderName | null;
  groqApiKey: string | undefined;
  groqModel: string;
  geminiApiKey: string | undefined;
  geminiModel: string;
  openaiApiKey: string | undefined;
  openaiModel: string;
  databasePath: string;
  isProduction: boolean;
}

function cleanEnv(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.startsWith('YOUR_') || trimmed.startsWith('PASTE_')) {
    return undefined;
  }
  return trimmed;
}

export function loadConfig(): ServerConfig {
  const groqApiKey = cleanEnv(process.env.GROQ_API_KEY);
  const geminiApiKey = cleanEnv(process.env.GEMINI_API_KEY);
  const openaiApiKey = cleanEnv(process.env.OPENAI_API_KEY);
  const requested = cleanEnv(process.env.AI_PROVIDER)?.toLowerCase() as AIProviderName | undefined;

  let aiProvider: AIProviderName | null = null;
  if (requested === 'groq' && groqApiKey) aiProvider = 'groq';
  else if (requested === 'gemini' && geminiApiKey) aiProvider = 'gemini';
  else if (requested === 'openai' && openaiApiKey) aiProvider = 'openai';
  else if (groqApiKey) aiProvider = 'groq';
  else if (geminiApiKey) aiProvider = 'gemini';
  else if (openaiApiKey) aiProvider = 'openai';

  const corsRaw = cleanEnv(process.env.CORS_ORIGIN) ?? 'http://localhost:5173,http://127.0.0.1:5173';
  const corsOrigins = corsRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    port: Number(process.env.PORT) || 3001,
    corsOrigins,
    githubToken: cleanEnv(process.env.GITHUB_TOKEN),
    aiProvider,
    groqApiKey,
    groqModel: cleanEnv(process.env.GROQ_MODEL) || 'openai/gpt-oss-120b',
    geminiApiKey,
    geminiModel: cleanEnv(process.env.GEMINI_MODEL) || 'gemini-2.5-flash',
    openaiApiKey,
    openaiModel: cleanEnv(process.env.OPENAI_MODEL) || 'gpt-4o-mini',
    databasePath: cleanEnv(process.env.DATABASE_PATH) || 'data/repopilot.sqlite',
    isProduction: process.env.NODE_ENV === 'production',
  };
}
