export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const DATA_URI_REGEX = /^data:([a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+);base64,([A-Za-z0-9+/=]+)$/;
const STRICT_BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

const hasValidImageSignature = (mimeType, buffer) => {
  switch (mimeType) {
    case "image/jpeg":
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "image/png":
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case "image/gif": {
      if (buffer.length < 6) return false;
      const header = buffer.subarray(0, 6).toString("ascii");
      return header === "GIF87a" || header === "GIF89a";
    }
    case "image/webp":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    default:
      return false;
  }
};

/**
 * Validates a base64 image data URI against MIME allowlist, strict base64 decoding,
 * decoded byte size (<= 5 MB), and file magic-byte signatures.
 */
export const validateBase64Image = (dataUri) => {
  if (typeof dataUri !== "string") {
    return { valid: false, message: "Image must be a valid base64 data URI" };
  }

  const match = DATA_URI_REGEX.exec(dataUri);
  if (!match) {
    return { valid: false, message: "Invalid image data URI format" };
  }

  const mimeType = match[1].toLowerCase();
  const base64Payload = match[2];

  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      message: "Unsupported image format. Allowed formats: JPEG, PNG, WebP, GIF",
    };
  }

  if (base64Payload.length % 4 !== 0 || !STRICT_BASE64_REGEX.test(base64Payload)) {
    return { valid: false, message: "Invalid base64 image encoding" };
  }

  const buffer = Buffer.from(base64Payload, "base64");
  if (buffer.length === 0 || buffer.toString("base64") !== base64Payload) {
    return { valid: false, message: "Invalid base64 image encoding" };
  }

  if (buffer.length > MAX_IMAGE_SIZE_BYTES) {
    return { valid: false, message: "Image size must be less than 5MB" };
  }

  if (!hasValidImageSignature(mimeType, buffer)) {
    return { valid: false, message: "Image file content does not match declared image type" };
  }

  return { valid: true, mimeType, size: buffer.length };
};
