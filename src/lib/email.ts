import path from "node:path";
import pug from "pug";
import { Resend } from "resend";
import {
  APPNAME,
  type EmailTemplateNames,
  getEmailAssetUrls,
} from "../config/constants/email";
import { env } from "../config/env";
import { logger } from "./logger";

const TEMPLATES_DIR = path.resolve(process.cwd(), "assets/templates/emails");

const resendClient = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

export async function sendTemplatedEmail(
  to: string,
  subject: string,
  template: EmailTemplateNames,
  locals: Record<string, string | number>,
): Promise<{ delivered: boolean }> {
  const templatePath = path.join(TEMPLATES_DIR, `${template}.pug`);
  const assets = getEmailAssetUrls();
  const html = pug.renderFile(templatePath, {
    appName: APPNAME,
    ...assets,
    ...locals,
  });

  if (!resendClient || env.NODE_ENV === "test") {
    logger.info({ to, template, mode: "dev_fallback" }, "email_skipped_no_key");
    return { delivered: false };
  }

  try {
    const result = await resendClient.emails.send({
      from: `${APPNAME} <${env.RESEND_FROM_EMAIL}>`,
      to: [to],
      subject,
      html,
    });

    if (result.error) {
      logger.warn(
        { to, template, reason: result.error.message },
        "email_delivery_fallback",
      );
      return { delivered: false };
    }

    logger.info({ to, template, id: result.data?.id }, "email_sent");
    return { delivered: true };
  } catch (err: unknown) {
    logger.warn(
      { to, template, err: err instanceof Error ? err.message : "send_failed" },
      "email_delivery_fallback",
    );
    return { delivered: false };
  }
}
