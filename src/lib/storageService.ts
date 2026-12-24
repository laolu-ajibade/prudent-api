import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  PRESIGNED_DOWNLOAD_TTL_SECONDS,
  PRESIGNED_UPLOAD_TTL_SECONDS,
} from "../config/constants";
import { env } from "../config/env";
import type {
  MediaResourceType,
  R2PresignedUploadInput,
  R2PresignedUploadResult,
  R2UploadResult,
} from "../types";
import { TechnicalError } from "./errors";

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "text/csv": "csv",
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
};

function getS3Client(): S3Client {
  if (
    !env.CLOUDFLARE_R2_ACCOUNT_ID ||
    !env.CLOUDFLARE_R2_ACCESS_KEY ||
    !env.CLOUDFLARE_R2_SECRET_KEY ||
    !env.CLOUDFLARE_R2_BUCKET_NAME ||
    !env.CLOUDFLARE_R2_PUBLIC_URL
  ) {
    throw new TechnicalError("Cloudflare R2 storage is not configured");
  }

  return new S3Client({
    region: "auto",
    endpoint: `https://${env.CLOUDFLARE_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.CLOUDFLARE_R2_ACCESS_KEY,
      secretAccessKey: env.CLOUDFLARE_R2_SECRET_KEY,
    },
  });
}

function buildKey(
  folder: string | undefined,
  ext: string,
  publicId?: string,
): string {
  const cleanFolder = (folder ?? "").replace(/^\/+|\/+$/g, "");
  const envPrefix = env.NODE_ENV !== "production" ? "test/" : "";
  const folderPrefix = cleanFolder ? `${cleanFolder}/` : "";
  const filename =
    publicId ??
    `${crypto.randomBytes(16).toString("hex")}${ext ? `.${ext}` : ""}`;
  return `${envPrefix}${folderPrefix}${filename}`;
}

function inferExtension(filename?: string, mimetype?: string): string {
  if (mimetype && MIME_TO_EXT[mimetype]) {
    return MIME_TO_EXT[mimetype];
  }
  if (filename) {
    const ext = path.extname(filename).replace(".", "").toLowerCase();
    if (ext) return ext;
  }
  return "bin";
}

function inferMimeType(filename?: string, mimetype?: string): string {
  if (mimetype) return mimetype;
  if (filename) {
    const ext = path.extname(filename).replace(".", "").toLowerCase();
    if (ext && EXT_TO_MIME[ext]) return EXT_TO_MIME[ext];
  }
  return "application/octet-stream";
}

function inferResourceType(mimetype: string): MediaResourceType {
  if (mimetype.startsWith("image/")) return "image";
  if (mimetype.startsWith("video/")) return "video";
  return "raw";
}

function buildPublicUrl(key: string): string {
  return `${env.CLOUDFLARE_R2_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
}

async function resolveBody(
  input: Buffer | string,
): Promise<{ body: Buffer; detectedMime?: string }> {
  if (Buffer.isBuffer(input)) {
    return { body: input };
  }
  if (input.startsWith("data:")) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(input);
    if (!match) {
      throw new TechnicalError("Invalid base64 data URI");
    }
    return {
      body: Buffer.from(match[2], "base64"),
      detectedMime: match[1],
    };
  }
  const body = await fs.readFile(input);
  return { body };
}

export async function uploadToR2(
  input: Buffer | string,
  options: {
    folder?: string;
    filename?: string;
    mimetype?: string;
    publicId?: string;
  } = {},
): Promise<R2UploadResult> {
  const client = getS3Client();
  const { body, detectedMime } = await resolveBody(input);
  const contentType = inferMimeType(
    options.filename,
    options.mimetype ?? detectedMime,
  );
  const ext = inferExtension(options.filename, contentType);
  const key = buildKey(options.folder, ext, options.publicId);

  await client.send(
    new PutObjectCommand({
      Bucket: env.CLOUDFLARE_R2_BUCKET_NAME,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );

  return {
    url: buildPublicUrl(key),
    public_id: key,
    resource_type: inferResourceType(contentType),
    format: ext,
    bytes: body.byteLength,
  };
}

export async function getPresignedUploadUrl(
  input: R2PresignedUploadInput,
): Promise<R2PresignedUploadResult> {
  const client = getS3Client();
  const signedContentType = input.mimetype || "application/octet-stream";
  const ext = inferExtension(input.filename, signedContentType);
  const key = buildKey(input.folder, ext);

  const command = new PutObjectCommand({
    Bucket: env.CLOUDFLARE_R2_BUCKET_NAME,
    Key: key,
    ContentType: signedContentType,
  });

  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: input.expiresInSeconds ?? PRESIGNED_UPLOAD_TTL_SECONDS,
  });

  return {
    uploadUrl,
    publicUrl: buildPublicUrl(key),
    key,
    signedContentType,
  };
}

export async function getPresignedDownloadUrl(
  key: string,
  expiresInSeconds = PRESIGNED_DOWNLOAD_TTL_SECONDS,
  dispositionFilename?: string,
): Promise<string> {
  const client = getS3Client();
  const command = new GetObjectCommand({
    Bucket: env.CLOUDFLARE_R2_BUCKET_NAME,
    Key: key,
    ResponseContentDisposition: dispositionFilename
      ? `attachment; filename="${dispositionFilename.replace(/"/g, "")}"`
      : undefined,
  });

  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}

export async function deleteFromR2(key: string): Promise<void> {
  const client = getS3Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: env.CLOUDFLARE_R2_BUCKET_NAME,
      Key: key,
    }),
  );
}

export const storageService = {
  upload: uploadToR2,
  uploadToR2,
  uploadMultiple: (
    files: Array<{
      input: Buffer | string;
      filename?: string;
      mimetype?: string;
    }>,
    folder?: string,
  ) =>
    Promise.all(
      files.map((item) =>
        uploadToR2(item.input, {
          folder,
          filename: item.filename,
          mimetype: item.mimetype,
        }),
      ),
    ),
  uploadImage: (input: Buffer | string, folder?: string, filename?: string) =>
    uploadToR2(input, { folder, filename, mimetype: "image/jpeg" }),
  uploadVideo: (input: Buffer | string, folder?: string, filename?: string) =>
    uploadToR2(input, { folder, filename, mimetype: "video/mp4" }),
  uploadDocument: (
    input: Buffer | string,
    folder?: string,
    filename?: string,
  ) => uploadToR2(input, { folder, filename, mimetype: "application/pdf" }),
  getPresignedUploadUrl,
  getPresignedDownloadUrl,
  deleteFromR2,
};
