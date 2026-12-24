import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_DEFAULT_TIMEZONE: z.string().default("Africa/Lagos"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("1d"),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),
  CORS: z.string().default("http://localhost:3000,http://127.0.0.1:3000"),
  ADMIN_EMAIL: z.string().email().default("prudent@prudent.com"),
  RESEND_API_KEY: z.string().default(""),
  RESEND_FROM_EMAIL: z.string().email().default("prudent@prudent.com"),
  CLOUDFLARE_R2_ACCOUNT_ID: z.string().default(""),
  CLOUDFLARE_R2_ACCESS_KEY: z.string().default(""),
  CLOUDFLARE_R2_SECRET_KEY: z.string().default(""),
  CLOUDFLARE_R2_BUCKET_NAME: z.string().default(""),
  CLOUDFLARE_R2_PUBLIC_URL: z.string().default(""),
  MAX_FILE_SIZE: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 1024 * 1024),
  MAX_VIDEO_SIZE: z.coerce
    .number()
    .int()
    .positive()
    .default(50 * 1024 * 1024),
  COMMODITY_PRICE_API_KEY: z.string().default(""),
  COMMODITY_PRICE_API_URL: z
    .string()
    .url()
    .default("https://api.commoditypriceapi.com/v2/rates/latest"),
  FX_API_URL: z.string().url().default("https://open.er-api.com/v6/latest/USD"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    "Invalid environment configuration:",
    parsed.error.flatten().fieldErrors,
  );
  process.exit(1);
}

export const env = parsed.data;
