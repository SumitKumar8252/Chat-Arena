import crypto from "crypto";

export const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
export const RESET_COOLDOWN_MS = 60 * 1000;

/**
 * Generates a 32-byte CSPRNG hex token and its SHA-256 hash.
 */
export const createResetTokenPair = () => {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  return { rawToken, tokenHash };
};

/**
 * Hashes a raw reset token using SHA-256 for safe storage and lookup.
 */
export const hashResetToken = (rawToken) =>
  crypto.createHash("sha256").update(rawToken).digest("hex");

/**
 * Builds the password reset URL strictly from trusted CLIENT_URL configuration.
 */
export const buildResetPasswordUrl = (rawToken) => {
  const baseUrl =
    process.env.CLIENT_URL?.trim() ||
    (process.env.NODE_ENV !== "production" ? "http://localhost:5173" : "");

  if (!baseUrl) {
    throw new Error("CLIENT_URL is not configured");
  }

  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return `${normalizedBase}/reset-password#token=${rawToken}`;
};
