import { APP_SLUG } from "../../../config/constants";
import { env } from "../../../config/env";
import { ValidationError } from "../../../lib/errors";
import { storageService } from "../../../lib/storageService";
import type { R2UploadResult } from "../../../types";
import type { PresignedMediaResponseDto } from "../dto/media.dto";
import type { PresignedUrlInput } from "../schema/media.schema";

export function resolveMediaFolderType(
  mimetype: string,
  explicitType?: "images" | "videos" | "documents",
): "images" | "videos" | "documents" {
  if (explicitType) return explicitType;
  if (mimetype.startsWith("image/")) return "images";
  if (mimetype.startsWith("video/")) return "videos";
  return "documents";
}

export function enforceMediaSizeLimit(mimetype: string, size?: number): void {
  if (size === undefined) return;
  const maxBytes = mimetype.startsWith("video/")
    ? env.MAX_VIDEO_SIZE
    : env.MAX_FILE_SIZE;
  if (size > maxBytes) {
    throw new ValidationError(
      `File size exceeds limit (${Math.round(maxBytes / (1024 * 1024))}MB max)`,
    );
  }
}

export async function createPresignedUpload(
  userId: string,
  input: PresignedUrlInput,
): Promise<PresignedMediaResponseDto> {
  enforceMediaSizeLimit(input.mimetype, input.size);
  const folderType = resolveMediaFolderType(input.mimetype, input.type);
  const folder = `${APP_SLUG}/${userId}/${folderType}`;

  const result = await storageService.getPresignedUploadUrl({
    folder,
    filename: input.filename,
    mimetype: input.mimetype,
  });

  return {
    ...result,
    type: folderType,
  };
}

export async function createPresignedUploadsBatch(
  userId: string,
  files: PresignedUrlInput[],
): Promise<PresignedMediaResponseDto[]> {
  return Promise.all(files.map((file) => createPresignedUpload(userId, file)));
}

export async function uploadSingleBuffer(
  userId: string,
  buffer: Buffer,
  filename: string,
  mimetype: string,
): Promise<R2UploadResult> {
  enforceMediaSizeLimit(mimetype, buffer.byteLength);
  const folderType = resolveMediaFolderType(mimetype);
  const folder = `${APP_SLUG}/${userId}/${folderType}`;
  return storageService.upload(buffer, { folder, filename, mimetype });
}

export async function deleteMediaObject(publicId: string): Promise<void> {
  await storageService.deleteFromR2(publicId);
}
