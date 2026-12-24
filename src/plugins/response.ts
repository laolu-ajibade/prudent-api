import type { FastifyInstance, FastifyReply } from "fastify";
import fp from "fastify-plugin";
import type { ApiPaginationMeta } from "../types";

declare module "fastify" {
  interface FastifyReply {
    success: <T>(
      data: T,
      statusCode?: number,
      meta?: ApiPaginationMeta,
    ) => FastifyReply;
  }
}

export const registerResponseHelpers = fp(async (app: FastifyInstance) => {
  app.decorateReply("success", function <
    T,
  >(this: FastifyReply, data: T, statusCode = 200, meta?: ApiPaginationMeta) {
    this.header(
      "Cache-Control",
      "private, no-cache, no-store, must-revalidate",
    );
    return this.status(statusCode).send(meta ? { data, meta } : { data });
  });
});
