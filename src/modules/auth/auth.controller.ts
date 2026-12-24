import type { FastifyReply } from "fastify";
import type { ReqHeaders, TypedRequest } from "../../utils/zodHelper";
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  LogoutInput,
  RefreshTokenInput,
  ResendOtpInput,
  ResetPasswordInput,
  SignupInput,
  UpdateProfileInput,
  VerifyOtpInput,
} from "./schema/auth.schema";
import {
  changeUserPassword,
  getUserById,
  issueRefreshToken,
  requestPasswordReset,
  resendSignupOtp,
  resetPassword,
  revokeRefreshToken,
  rotateRefreshToken,
  signupUser,
  updateUserProfile,
  verifySignupOtp,
  verifyUserCredentials,
} from "./services/auth.service";

export async function signupController(
  request: TypedRequest<SignupInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await signupUser(request.body);
  return reply.success(result, 201);
}

export async function verifyOtpController(
  request: TypedRequest<VerifyOtpInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const user = await verifySignupOtp(request.body);
  const token = await reply.jwtSign(user);
  const refreshToken = await issueRefreshToken(user.id);
  return reply.success({ token, refreshToken, user });
}

export async function resendOtpController(
  request: TypedRequest<ResendOtpInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await resendSignupOtp(request.body.email);
  return reply.success(result);
}

export async function loginController(
  request: TypedRequest<LoginInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const user = await verifyUserCredentials(request.body);
  const token = await reply.jwtSign(user);
  const refreshToken = await issueRefreshToken(user.id);
  return reply.success({ token, refreshToken, user });
}

export async function refreshController(
  request: TypedRequest<RefreshTokenInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const { user, refreshToken } = await rotateRefreshToken(
    request.body.refreshToken,
  );
  const token = await reply.jwtSign(user);
  return reply.success({ token, refreshToken, user });
}

export async function logoutController(
  request: TypedRequest<LogoutInput | undefined, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  await revokeRefreshToken(request.body?.refreshToken);
  return reply.success({ loggedOut: true });
}

export async function forgotPasswordController(
  request: TypedRequest<ForgotPasswordInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await requestPasswordReset(request.body);
  return reply.success(result);
}

export async function resetPasswordController(
  request: TypedRequest<ResetPasswordInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await resetPassword(request.body);
  return reply.success(result);
}

export async function meController(
  request: TypedRequest<unknown, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const user = await getUserById(request.user.id);
  return reply.success(user);
}

export async function updateProfileController(
  request: TypedRequest<UpdateProfileInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const user = await updateUserProfile(request.user.id, request.body);
  return reply.success(user);
}

export async function changePasswordController(
  request: TypedRequest<ChangePasswordInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const result = await changeUserPassword(request.user.id, request.body);
  return reply.success(result);
}
