import crypto from "crypto";
import { config } from "../config";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 16;
const AUTH_TAG_BYTES = 16;

function getKey(): Buffer {
  const keyHex = config.faceEmbedding.encryptionKey;
  const key = Buffer.from(keyHex, "hex");
  if (key.length !== KEY_BYTES) {
    throw new Error("FACE_EMBEDDING_ENCRYPTION_KEY must be a 64-char hex string (32 bytes)");
  }
  return key;
}

export function encryptEmbedding(embedding: number[]): { ciphertext: Buffer; iv: Buffer } {
  const key = getKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv) as crypto.CipherGCM;
  const plaintext = Buffer.from(JSON.stringify(embedding));
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // Prepend auth tag to ciphertext for storage
  const ciphertext = Buffer.concat([authTag, encrypted]);
  return { ciphertext, iv };
}

export function decryptEmbedding(ciphertext: Buffer, iv: Buffer): number[] {
  const key = getKey();
  const authTag = ciphertext.subarray(0, AUTH_TAG_BYTES);
  const encrypted = ciphertext.subarray(AUTH_TAG_BYTES);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv) as crypto.DecipherGCM;
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(decrypted.toString("utf-8")) as number[];
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new Error("Embedding length mismatch");
  // Bound the dimension to a maximum known safe value to prevent unbounded iteration
  const MAX_DIM = 512;
  const dim = Math.min(a.length, MAX_DIM);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < dim; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
