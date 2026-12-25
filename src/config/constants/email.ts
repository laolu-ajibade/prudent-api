export enum EmailTemplateNames {
  WELCOME_OTP = "otp",
  PASSWORD_RESET = "password_reset",
  WELCOME = "welcome",
  INVESTEE_INVITE = "investee_invite",
  INVESTOR_INVITE = "investor_invite",
}

export const APPNAME = "Prudent Monitoring";

export function getEmailAssetUrls() {
  const frontendUrl = (
    process.env.FRONTEND_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");
  return {
    frontendUrl,
    headerBannerUrl: "",
    logoUrl: "",
  };
}

export const OTP_EXPIRY_MINUTES = 15;
export const PASSWORD_RESET_EXPIRY_MINUTES = 15;
export const REFRESH_TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000;
