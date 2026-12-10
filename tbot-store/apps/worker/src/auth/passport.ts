const encoder = new TextEncoder();

async function passportKey(secret: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`tbot:order-passport:v1:${secret}`));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptPassport(value: string, orderId: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(orderId) },
    await passportKey(secret),
    encoder.encode(value),
  ));
  return btoa(String.fromCharCode(...iv, ...ciphertext));
}

export async function decryptPassport(value: string, orderId: string, secret: string): Promise<string> {
  const bytes = Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: encoder.encode(orderId) },
    await passportKey(secret),
    bytes.slice(12),
  );
  return new TextDecoder().decode(plaintext);
}
