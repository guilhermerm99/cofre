/** Ticket curto e assinado (HMAC-SHA256) para abrir o WebSocket da sala, já que o navegador não manda
 * header Authorization em WebSocket. Formato: base64url(json).base64url(assinatura). */
export type TicketClaims = { uid: string; name: string; avatar: string | null; room: string; exp: number };

export const TICKET_TTL_MS = 60_000;
const LABEL = 'cofre-room-ticket-v1';
const enc = new TextEncoder();

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Deriva a chave do ticket a partir de um segredo existente (HMAC do segredo com um rótulo fixo). */
export async function deriveTicketKey(secret: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const derived = await crypto.subtle.sign('HMAC', base, enc.encode(LABEL));
  return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signTicket(key: CryptoKey, claims: TicketClaims): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify(claims)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

export async function verifyTicket(key: CryptoKey, ticket: string, room: string, now: number): Promise<TicketClaims | null> {
  const parts = ticket.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const sig = fromB64url(parts[1]);
  if (!sig) return null;
  const ok = await crypto.subtle.verify('HMAC', key, sig, enc.encode(parts[0])).catch(() => false);
  if (!ok) return null;
  const raw = fromB64url(parts[0]);
  if (!raw) return null;
  try {
    const c = JSON.parse(new TextDecoder().decode(raw)) as TicketClaims;
    if (typeof c.uid !== 'string' || typeof c.exp !== 'number' || c.room !== room || now > c.exp) return null;
    return c;
  } catch {
    return null;
  }
}
