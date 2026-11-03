import jwt from "jsonwebtoken";
import { createHmac, timingSafeEqual } from "node:crypto";
import { VALID_ROLES } from "./utils";

// Wajib: JWT_SECRET harus di-set di environment variables
if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET.trim()) < 32 ||
    process.env.JWT_SECRET === "replace-with-a-long-random-secret") {
  throw new Error(
    "FATAL: JWT_SECRET harus berupa rahasia acak dengan panjang minimal 32 byte."
  );
}
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "8h";

export interface JwtPayload {
  userId: string;
  /**
   * Organisasi pemilik akun. Token tanpa field ini (format sebelum
   * multi-tenant) dianggap tidak valid oleh middleware — pengguna login ulang.
   */
  organizationId: string;
  username: string;
  role: string;
  name: string;
}

export type SessionToken = JwtPayload & { credential: string };

function credentialBinding(passwordHash: string): string {
  return createHmac("sha256", JWT_SECRET)
    .update("inventory-session-credential:")
    .update(passwordHash)
    .digest("hex");
}

export function matchesSessionCredential(token: SessionToken, passwordHash: string): boolean {
  const actual = Buffer.from(token.credential, "hex");
  const expected = Buffer.from(credentialBinding(passwordHash), "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Sign a JWT token with user payload
 */
export function signToken(payload: JwtPayload, passwordHash: string): string {
  return jwt.sign({ ...payload, credential: credentialBinding(passwordHash) }, JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
}

/**
 * Verify and decode a JWT token
 * Returns null if token is invalid or expired
 */
export function verifyToken(token: string): SessionToken | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof decoded !== "object" || decoded === null) return null;
    for (const field of ["userId", "organizationId", "username", "role", "name"] as const) {
      if (typeof decoded[field] !== "string" || !decoded[field].trim() || /[\r\n]/.test(decoded[field])) {
        return null;
      }
    }
    if (!(VALID_ROLES as readonly string[]).includes(decoded.role)) return null;
    if (typeof decoded.exp !== "number" || !Number.isFinite(decoded.exp) ||
        typeof decoded.credential !== "string" || !/^[a-f0-9]{64}$/.test(decoded.credential)) return null;
    return decoded as SessionToken;
  } catch {
    return null;
  }
}
