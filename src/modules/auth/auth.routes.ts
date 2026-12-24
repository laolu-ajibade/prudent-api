import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate } from "../../middlewares/auth";
import {
  changePasswordController,
  forgotPasswordController,
  loginController,
  logoutController,
  meController,
  refreshController,
  resendOtpController,
  resetPasswordController,
  signupController,
  updateProfileController,
  verifyOtpController,
} from "./auth.controller";
import {
  changePasswordRouteSchema,
  forgotPasswordRouteSchema,
  loginRouteSchema,
  logoutRouteSchema,
  meRouteSchema,
  refreshRouteSchema,
  resendOtpRouteSchema,
  resetPasswordRouteSchema,
  signupRouteSchema,
  updateProfileRouteSchema,
  verifyOtpRouteSchema,
} from "./schema/auth.schema";

const AUTH_RATE_LIMIT = {
  max: 15,
  timeWindow: "1 minute",
};

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    "/signup",
    { schema: signupRouteSchema, config: { rateLimit: AUTH_RATE_LIMIT } },
    signupController,
  );
  typedApp.post(
    "/verify-otp",
    { schema: verifyOtpRouteSchema, config: { rateLimit: AUTH_RATE_LIMIT } },
    verifyOtpController,
  );
  typedApp.post(
    "/resend-otp",
    { schema: resendOtpRouteSchema, config: { rateLimit: AUTH_RATE_LIMIT } },
    resendOtpController,
  );
  typedApp.post(
    "/login",
    { schema: loginRouteSchema, config: { rateLimit: AUTH_RATE_LIMIT } },
    loginController,
  );
  typedApp.post(
    "/refresh",
    { schema: refreshRouteSchema, config: { rateLimit: AUTH_RATE_LIMIT } },
    refreshController,
  );
  typedApp.post("/logout", { schema: logoutRouteSchema }, logoutController);
  typedApp.post(
    "/forgot-password",
    {
      schema: forgotPasswordRouteSchema,
      config: { rateLimit: AUTH_RATE_LIMIT },
    },
    forgotPasswordController,
  );
  typedApp.post(
    "/reset-password",
    {
      schema: resetPasswordRouteSchema,
      config: { rateLimit: AUTH_RATE_LIMIT },
    },
    resetPasswordController,
  );

  typedApp.register(async (authedApp) => {
    authedApp.addHook("preHandler", authenticate);
    authedApp.get("/me", { schema: meRouteSchema }, meController);
    authedApp.patch(
      "/profile",
      { schema: updateProfileRouteSchema },
      updateProfileController,
    );
    authedApp.post(
      "/change-password",
      { schema: changePasswordRouteSchema },
      changePasswordController,
    );
  });
}
