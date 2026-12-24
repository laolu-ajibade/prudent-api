import { buildApp } from "./app";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { prisma } from "./lib/prisma";

async function start(): Promise<void> {
  const app = await buildApp();

  try {
    await prisma.$connect();
    await app.listen({ port: env.PORT, host: "0.0.0.0" });
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "server_started");
  } catch (err: unknown) {
    logger.error(
      { err: err instanceof Error ? err.message : "startup_failed" },
      "server_error",
    );
    process.exit(1);
  }
}

void start();
