import { InputError, pgSafe } from "./services";

/** A user-typed link: only http/https is accepted (no javascript:, data:, file: ...). */
export function cleanUrl(input: string): string {
  const url = pgSafe(input).trim();
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new InputError("Link tidak valid. Tempel alamat lengkap, mis. https://drive.google.com/..."); }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new InputError("Link harus diawali http:// atau https://.");
  if (url.length > 2000) throw new InputError("Link terlalu panjang.");
  return url;
}
