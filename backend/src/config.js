// Central config: loads backend/.env and exposes all limits in one place.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.join(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env'), quiet: true });

export const config = {
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqTokensPerMinute: Number(process.env.GROQ_TPM) || 8000,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || '',
  // LOW works on Gemini 3.x Flash (MINIMAL is rejected by some). Empty = model default.
  geminiThinkingLevel: process.env.GEMINI_THINKING_LEVEL ?? 'LOW',
  // Fallback order: first provider that isn't rate-limited answers.
  llmChain: (process.env.LLM_CHAIN || `groq:openai/gpt-oss-120b,groq:qwen/qwen3.8-27b,gemini:${process.env.GEMINI_MODEL || ''}`)
    .split(',').map((s) => s.trim()).filter((s) => s && !s.endsWith(':')),
  mongoUri: process.env.MONGODB_URI || '',
  port: Number(process.env.PORT) || 4000,
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, ''), // e.g. https://bughunter-api.onrender.com
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  isProd: process.env.NODE_ENV === 'production',
  headless: process.env.HEADLESS !== 'false',
  testAppsDir: path.join(BACKEND_ROOT, 'test-apps'),
  screenshotsDir: path.join(BACKEND_ROOT, 'screenshots'),
  limits: {
    maxStepsPerRequirement: 20, // product limit
    maxStepsEval: 8,            // eval runs (keeps Gemini calls low)
    maxRequirements: 6,
    scanTimeoutMs: 240_000,
    maxScansPerDay: 25,
    scansPerIpPerHour: 5,         // global demo cap (protects the free LLM quota)
    maxPromptTokens: 1500,
    llmRetries: 2,              // extra attempts when JSON fails Zod validation
  },
};

export function requireLlm() {
  if (!config.groqApiKey && !config.geminiApiKey) throw new Error('No LLM key. Copy backend/.env.example to backend/.env and add GROQ_API_KEY (and optionally GEMINI_API_KEY).');
}
