export interface PresignedMediaResponseDto {
  uploadUrl: string;
  publicUrl: string;
  key: string;
  signedContentType: string;
  type: "images" | "videos" | "documents";
}
