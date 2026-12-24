import { UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate, requireRole } from "../../middlewares/auth";
import {
  deleteMediaController,
  presignedUrlController,
  presignedUrlsController,
  uploadMediaController,
  uploadMultiMediaController,
} from "./media.controller";
import {
  deleteMediaRouteSchema,
  presignedUrlRouteSchema,
  presignedUrlsRouteSchema,
  uploadMediaRouteSchema,
} from "./schema/media.schema";

const MEDIA_RATE_LIMIT = {
  max: 40,
  timeWindow: "1 minute",
};

export async function mediaRoutes(app: FastifyInstance): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  typedApp.addHook("preHandler", authenticate);
  typedApp.addHook("preHandler", requireRole(UserRole.PRUDENT_ADMIN));

  typedApp.post(
    "/presigned-url",
    {
      schema: presignedUrlRouteSchema,
      config: { rateLimit: MEDIA_RATE_LIMIT },
    },
    presignedUrlController,
  );
  typedApp.post(
    "/presigned-urls",
    {
      schema: presignedUrlsRouteSchema,
      config: { rateLimit: MEDIA_RATE_LIMIT },
    },
    presignedUrlsController,
  );
  typedApp.post(
    "/upload",
    { schema: uploadMediaRouteSchema, config: { rateLimit: MEDIA_RATE_LIMIT } },
    uploadMediaController,
  );
  typedApp.post(
    "/upload-multi",
    { schema: uploadMediaRouteSchema, config: { rateLimit: MEDIA_RATE_LIMIT } },
    uploadMultiMediaController,
  );
  typedApp.delete(
    "/delete",
    { schema: deleteMediaRouteSchema, config: { rateLimit: MEDIA_RATE_LIMIT } },
    deleteMediaController,
  );
}
