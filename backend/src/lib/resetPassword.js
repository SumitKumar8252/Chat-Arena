import crypto from "crypto";

export const RESET_OTP_TTL_MS = 15 * 60 * 1000;
export const RESET_COOLDOWN_MS = 60 * 1000;
export const MAX_RESET_OTP_ATTEMPTS = 5;

/**
 * Hashes a normalized email + 6-digit OTP using SHA-256 so stored hashes are account-bound.
 */
export const hashResetOtp = (normalizedEmail, otp) =>
  crypto.createHash("sha256").update(`${normalizedEmail}:${otp}`).digest("hex");

/**
 * Generates a cryptographically secure 6-digit numeric OTP and its SHA-256 hash.
 */
export const createResetOtpPair = (normalizedEmail) => {
  const otp = crypto.randomInt(100000, 1000000).toString();
  const otpHash = hashResetOtp(normalizedEmail, otp);
  return { otp, otpHash };
};
