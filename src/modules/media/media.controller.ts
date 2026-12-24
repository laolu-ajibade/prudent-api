import type { FastifyReply } from "fastify";
import { MAX_BATCH_MEDIA_FILES } from "../../config/constants";
import { ValidationError } from "../../lib/errors";
import { storageService } from "../../lib/storageService";
import type { ReqHeaders, TypedRequest } from "../../utils/zodHelper";
import type {
  DeleteMediaInput,
  PresignedUrlInput,
  PresignedUrlsInput,
} from "./schema/media.schema";
import {
  createPresignedUpload,
  createPresignedUploadsBatch,
  deleteMediaObject,
  uploadSingleBuffer,
} from "./services/media.service";

export async function presignedUrlController(
  request: TypedRequest<PresignedUrlInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await createPresignedUpload(request.user.id, request.body);
  return reply.success(result);
}

export async function presignedUrlsController(
  request: TypedRequest<PresignedUrlsInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const results = await createPresignedUploadsBatch(
    request.user.id,
    request.body.files,
  );
  return reply.success(results);
}

export async function uploadMediaController(
  request: TypedRequest<unknown, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const part = await request.file();
  if (!part) {
    throw new ValidationError("No file uploaded");
  }
  const buffer = await part.toBuffer();
  const result = await uploadSingleBuffer(
    request.user.id,
    buffer,
    part.filename,
    part.mimetype,
  );
  return reply.success(result, 201);
}

export async function uploadMultiMediaController(
  request: TypedRequest<unknown, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const parts = request.files();
  const bufferedFiles: Array<{
    buffer: Buffer;
    filename: string;
    mimetype: string;
  }> = [];

  for await (const part of parts) {
    if (bufferedFiles.length >= MAX_BATCH_MEDIA_FILES) {
      await part.toBuffer();
      throw new ValidationError(
        `Maximum ${MAX_BATCH_MEDIA_FILES} files allowed per batch`,
      );
    }
    const buffer = await part.toBuffer();
    bufferedFiles.push({
      buffer,
      filename: part.filename,
      mimetype: part.mimetype,
    });
  }

  if (bufferedFiles.length === 0) {
    throw new ValidationError("No files uploaded");
  }

  const uploadedKeys: string[] = [];
  const tasks = bufferedFiles.map(async (file) => {
    const res = await uploadSingleBuffer(
      request.user.id,
      file.buffer,
      file.filename,
      file.mimetype,
    );
    uploadedKeys.push(res.public_id);
    return res;
  });

  try {
    const results = await Promise.all(tasks);
    return reply.success(results, 201);
  } catch (err: unknown) {
    await Promise.allSettled(tasks);
    if (uploadedKeys.length > 0) {
      await Promise.allSettled(
        uploadedKeys.map((key) => storageService.deleteFromR2(key)),
      );
    }
    throw err;
  }
}

export async function deleteMediaController(
  request: TypedRequest<DeleteMediaInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  await deleteMediaObject(request.body.publicId);
  return reply.success({ deleted: true, publicId: request.body.publicId });
}
