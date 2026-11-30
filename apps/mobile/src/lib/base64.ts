/** Base64 без Buffer и btoa — для демо-подписи бюллетеней в Hermes. */
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64FromText(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    result += CHARS[(triple >> 18) & 63];
    result += CHARS[(triple >> 12) & 63];
    result += i + 1 < bytes.length ? CHARS[(triple >> 6) & 63] : '=';
    result += i + 2 < bytes.length ? CHARS[triple & 63] : '=';
  }
  return result;
}

/** Демо-подпись: та же идея, что в веб-кабинете (MockBallotSignatureVerifier). */
export function mockBallotSignature(ballotHash: string, fullName?: string) {
  return {
    signature: base64FromText(
      JSON.stringify({ ballotHash, signerName: fullName ?? null, signerSnils: null }),
    ),
    certificate: 'MOCK-CERT',
  };
}
