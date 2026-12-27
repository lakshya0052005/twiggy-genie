import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../.env');
const localEnvPath = path.resolve(process.cwd(), '.env');

dotenv.config({ path: rootEnvPath });
dotenv.config({ path: localEnvPath, override: false });

const envSchema = z.object({
  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required (e.g. mongodb://127.0.0.1:27017/twiggy_genie)'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET is required and must be at least 16 characters long'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-3.5-flash-lite'),
  PORT: z.coerce.number().int().positive().optional().default(4000),
  CLIENT_URL: z.string().optional().default('http://localhost:5173'),
  API_BASE_URL: z.string().optional().default('http://localhost:4000'),
  MCP_BASE_URL: z.string().optional().default('http://localhost:4000/mcp'),
  NODE_ENV: z.enum(['development', 'test', 'production']).optional().default('development'),
  EVAL_TOKEN_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v.toLowerCase() === 'true'),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().positive().optional().default(12000)
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(overrides?: Partial<Record<string, string>>): AppEnv {
  const raw = { ...process.env, ...overrides };
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}

export const env = loadEnv();
