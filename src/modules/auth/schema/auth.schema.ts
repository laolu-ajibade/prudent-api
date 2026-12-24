import { UserRole } from "@prisma/client";
import { z } from "zod";
import { ReqHeaderSchema } from "../../../utils/zodHelper";

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const signupSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  role: z.enum([UserRole.INVESTOR, UserRole.INVESTEE]),
  organizationName: z.string().min(2).max(120),
  sector: z.string().min(2).max(80).optional(),
});

export const verifyOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().regex(/^\d{6}$/, "OTP must be a 6-digit code"),
});

export const resendOtpSchema = z.object({
  email: z.string().email(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20).optional(),
    email: z.string().email().optional(),
    code: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    newPassword: z.string().min(8).max(128),
  })
  .refine(
    (data) =>
      Boolean(data.token) || (Boolean(data.email) && Boolean(data.code)),
    "Provide either a reset token or email with 6-digit code",
  );

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type ResendOtpInput = z.infer<typeof resendOtpSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  organizationName: z.string().trim().min(2).max(120).optional(),
  sector: z.string().trim().min(2).max(80).optional(),
  contactName: z.string().trim().min(2).max(100).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(8).max(128),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const signupRouteSchema = {
  headers: ReqHeaderSchema,
  body: signupSchema,
};
export const verifyOtpRouteSchema = {
  headers: ReqHeaderSchema,
  body: verifyOtpSchema,
};
export const resendOtpRouteSchema = {
  headers: ReqHeaderSchema,
  body: resendOtpSchema,
};
export const loginRouteSchema = { headers: ReqHeaderSchema, body: loginSchema };
export const refreshRouteSchema = {
  headers: ReqHeaderSchema,
  body: refreshTokenSchema,
};
export const logoutRouteSchema = {
  headers: ReqHeaderSchema,
  body: logoutSchema.optional(),
};
export const forgotPasswordRouteSchema = {
  headers: ReqHeaderSchema,
  body: forgotPasswordSchema,
};
export const resetPasswordRouteSchema = {
  headers: ReqHeaderSchema,
  body: resetPasswordSchema,
};
export const meRouteSchema = { headers: ReqHeaderSchema };
export const updateProfileRouteSchema = {
  headers: ReqHeaderSchema,
  body: updateProfileSchema,
};
export const changePasswordRouteSchema = {
  headers: ReqHeaderSchema,
  body: changePasswordSchema,
};
