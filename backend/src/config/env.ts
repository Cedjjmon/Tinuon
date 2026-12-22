import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  DB_HOST: z.string().min(1).default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().min(1).default("tinuon"),
  DB_USER: z.string().min(1).default("tinuon_app"),
  DB_PASSWORD: z.string().default("tinuon_dev_pass"),
  JWT_SECRET: z
    .string()
    .min(16)
    .default("tinuon_dev_jwt_secret_key_change_in_prod_123456"),
  JWT_EXPIRES_IN: z.string().min(2).default("7d"),
  AUTH_COOKIE_NAME: z.string().min(1).default("tinuon_session"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
