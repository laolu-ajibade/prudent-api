import { z } from "zod";
import { MAX_BATCH_MEDIA_FILES } from "../../../config/constants";
import { ReqHeaderSchema } from "../../../utils/zodHelper";

export const mediaFolderTypeSchema = z.enum(["images", "videos", "documents"]);

export const presignedUrlSchema = z.object({
  filename: z.string().min(1).max(255),
  mimetype: z.string().min(1).max(150),
  size: z.number().int().positive().optional(),
  type: mediaFolderTypeSchema.optional(),
});

export const presignedUrlsSchema = z.object({
  files: z.array(presignedUrlSchema).min(1).max(MAX_BATCH_MEDIA_FILES),
});

export const deleteMediaSchema = z.object({
  publicId: z.string().min(1),
  type: mediaFolderTypeSchema.optional(),
});

export type PresignedUrlInput = z.infer<typeof presignedUrlSchema>;
export type PresignedUrlsInput = z.infer<typeof presignedUrlsSchema>;
export type DeleteMediaInput = z.infer<typeof deleteMediaSchema>;

export const presignedUrlRouteSchema = {
  headers: ReqHeaderSchema,
  body: presignedUrlSchema,
};

export const presignedUrlsRouteSchema = {
  headers: ReqHeaderSchema,
  body: presignedUrlsSchema,
};

export const deleteMediaRouteSchema = {
  headers: ReqHeaderSchema,
  body: deleteMediaSchema,
};

export const uploadMediaRouteSchema = {
  headers: ReqHeaderSchema,
};
