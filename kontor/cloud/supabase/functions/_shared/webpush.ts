// Verschlüsselte Mitteilung an einen Push-Dienst (RFC 8291, 8188 und 8292), nur mit WebCrypto.
const enc = new TextEncoder();
export const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const join = (...p: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const r = new Uint8Array(p.reduce((a, x) => a + x.length, 0));
  let i = 0;
  for (const x of p) { r.set(x, i); i += x.length; }
  return r;
};
const hkdf = async (salt: Uint8Array<ArrayBuffer>, key: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, n: number) =>
  new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", key, "HKDF", false, ["deriveBits"]), n * 8));

export interface Sub { endpoint: string; p256dh: string; auth: string }
const EC = { name: "ECDH", namedCurve: "P-256" };

/** Nur das angemeldete Gerät kann den Inhalt lesen, der Push-Dienst dazwischen nicht. */
export async function seal(s: Sub, text: string, salt = crypto.getRandomValues(new Uint8Array(16)), pair?: CryptoKeyPair): Promise<Uint8Array<ArrayBuffer>> {
  const k = pair ?? await crypto.subtle.generateKey(EC, true, ["deriveBits"]) as CryptoKeyPair;
  const mine = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey)), theirs = unb64(s.p256dh);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, EC, false, []) }, k.privateKey, 256));
  const ikm = await hkdf(unb64(s.auth), shared, join(enc.encode("WebPush: info\0"), theirs, mine), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]), join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}

export const publicKey = (jwk: JsonWebKey): string => b64(join(new Uint8Array([4]), unb64(jwk.x!), unb64(jwk.y!)));
export async function vapid(jwk: JsonWebKey, endpoint: string, sub: string): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." + b64(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub })));
  return `vapid t=${head}.${b64(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head))))}, k=${publicKey(jwk)}`;
}
