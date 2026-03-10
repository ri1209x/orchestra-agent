const AES_ALGO = "AES-GCM";

function base64ToBytes(input: string): Uint8Array {
  return Uint8Array.from(atob(input), (char) => char.charCodeAt(0));
}

function bytesToBase64(bytes: Uint8Array): string {
  let output = "";
  for (const byte of bytes) {
    output += String.fromCharCode(byte);
  }
  return btoa(output);
}

async function importKey(secret: string): Promise<CryptoKey> {
  const raw = base64ToBytes(secret);
  if (raw.byteLength !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key");
  }
  return crypto.subtle.importKey("raw", raw, AES_ALGO, false, ["encrypt", "decrypt"]);
}

export async function encrypt(secret: string, plaintext: string): Promise<string> {
  const key = await importKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = await crypto.subtle.encrypt({ name: AES_ALGO, iv }, key, encoded);

  const merged = new Uint8Array(iv.byteLength + cipher.byteLength);
  merged.set(iv, 0);
  merged.set(new Uint8Array(cipher), iv.byteLength);

  return bytesToBase64(merged);
}

export async function decrypt(secret: string, ciphertext: string): Promise<string> {
  const key = await importKey(secret);
  const merged = base64ToBytes(ciphertext);
  const iv = merged.slice(0, 12);
  const encrypted = merged.slice(12);
  const plain = await crypto.subtle.decrypt({ name: AES_ALGO, iv }, key, encrypted);
  return new TextDecoder().decode(plain);
}
