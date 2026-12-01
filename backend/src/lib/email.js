import { Resend } from "resend";

const PERMANENT_RESEND_ERROR_NAMES = new Set([
  "missing_api_key",
  "invalid_api_key",
  "restricted_api_key",
  "invalid_from_address",
  "validation_error",
  "invalid_parameter",
  "missing_required_field",
]);

const getResendConfig = () => {
  const apiKey = process.env.RESEND_API_KEY?.trim() || process.env.RESEND_API?.trim();
  if (!apiKey) {
    throw new Error("Resend API key is not configured");
  }

  const from =
    process.env.EMAIL_FROM?.trim() ||
    (process.env.NODE_ENV !== "production" ? "Chat Arena <onboarding@resend.dev>" : "");
  if (!from) {
    throw new Error("EMAIL_FROM is not configured");
  }

  return { apiKey, from };
};

/**
 * Sends a password-reset 6-digit OTP email via Resend without logging OTPs or API keys.
 */
export const sendPasswordResetOtpEmail = async ({ to, otp, idempotencyKey }) => {
  const { apiKey, from } = getResendConfig();
  const resend = new Resend(apiKey);

  const payload = {
    from,
    to,
    subject: "Chat Arena — Password Reset Verification Code",
    text: `Your Chat Arena password reset OTP is: ${otp}\n\nThis code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #1f2937;">
        <h2 style="margin: 0 0 12px; font-size: 20px;">Reset your Chat Arena password</h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5;">
          Use the verification code below to reset your password. This code expires in <strong>15 minutes</strong>.
        </p>
        <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; padding: 14px 20px; background: #f3f4f6; border-radius: 8px; text-align: center; margin: 16px 0;">
          ${otp}
        </div>
        <p style="margin: 16px 0 0; font-size: 12px; color: #6b7280;">
          If you did not request a password reset, you can safely ignore this email.
        </p>
      </div>
    `,
  };

  let lastError;
  // Retry once on transient network/5xx errors using the same idempotencyKey
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error } = await resend.emails.send(payload, { idempotencyKey });
      if (!error) return;

      const err = new Error(error.message || "Resend email delivery failed");
      err.code = error.name;
      if (PERMANENT_RESEND_ERROR_NAMES.has(error.name)) {
        throw err;
      }
      lastError = err;
    } catch (err) {
      if (PERMANENT_RESEND_ERROR_NAMES.has(err.code)) {
        throw err;
      }
      lastError = err;
    }
  }

  throw lastError || new Error("Resend email delivery failed");
};
