import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load backend/.env before other ESM imports read process.env; existing env vars take precedence
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const REQUIRED_ENV_VARS = [
  "MONGODB_URI",
  "JWT_SECRET",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

const PRODUCTION_EMAIL_ENV_VARS = ["EMAIL_FROM", "CLIENT_URL"];

/**
 * Validates required environment variables at startup and exits non-zero if any are missing.
 */
export const validateEnv = () => {
  const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key]?.trim());

  if (process.env.NODE_ENV === "production") {
    for (const key of PRODUCTION_EMAIL_ENV_VARS) {
      if (!process.env[key]?.trim()) missing.push(key);
    }
    if (!process.env.RESEND_API_KEY?.trim() && !process.env.RESEND_API?.trim()) {
      missing.push("RESEND_API_KEY");
    }
  }

  if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(", ")}`);
    process.exit(1);
  }
};
