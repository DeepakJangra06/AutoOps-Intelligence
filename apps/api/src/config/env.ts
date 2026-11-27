import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load apps/api/.env first, then repo root .env as fallback
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  ML_SERVICE_URL: z.string().url().default("http://localhost:8000"),
  AI_SERVICE_URL: z.string().url().default("http://localhost:8001"),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
  AI_SERVICE_INTERNAL_TOKEN: z.string().default(""),
  AGENTIC_HEALING_INTERNAL_TOKEN: z.string().default(""),
  AGENTIC_HEALING_SIMULATION_MODE: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  AGENTIC_HEALING_MAX_REPLICAS: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine((v) => v.startsWith("postgresql://") || v.startsWith("postgres://"), {
      message: "DATABASE_URL must be a PostgreSQL connection string",
    }),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  GITHUB_TOKEN: z.string().optional().default(""),
  DEPLOYMENT_MODE: z.enum(["local", "production"]).default("local"),
  RISK_LOW_MAX: z.coerce.number().int().min(0).max(99).default(30),
  RISK_MEDIUM_MAX: z.coerce.number().int().min(1).max(100).default(70),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("[api] Invalid environment configuration:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
