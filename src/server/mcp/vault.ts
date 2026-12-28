import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function key(): Buffer | null {
  const bytes = Buffer.from(process.env.CONNECTIONS_KEY ?? "", "base64");
  return bytes.length === 32 ? bytes : null;
}

/** Without a key, sign-in tokens can't be kept safely, so nothing can be connected. */
export const canConnect = () => key() !== null;

/** `owner` ties the text to one connection, so it can't be moved to another. */
export function seal(value: unknown, owner: string): string {
  const secret = key();
  if (!secret) throw new Error("CONNECTIONS_KEY is not set");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, iv).setAAD(Buffer.from(owner));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function unseal<T>(sealed: string, owner: string): T | null {
  const secret = key();
  if (!secret) return null;
  try {
    const bytes = Buffer.from(sealed, "base64");
    const decipher = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, 12), { authTagLength: 16 })
      .setAAD(Buffer.from(owner))
      .setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
  } catch {
    return null; // changed key or damaged text: the person signs in again
  }
}
