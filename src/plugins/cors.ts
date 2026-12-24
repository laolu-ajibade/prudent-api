import cors from "@fastify/cors";
import type { FastifyInstance } from "fastify";
import { env } from "../config/env";

export async function registerCors(app: FastifyInstance): Promise<void> {
  const allowedOrigins = env.CORS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error("CORS origin denied"), false);
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  });
}
