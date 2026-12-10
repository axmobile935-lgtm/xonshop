/* eslint-disable @typescript-eslint/no-explicit-any */
// Telegram Serverless runs modules in a bare V8 isolate. These shims fill in the
// Web APIs the store backend relies on, but only when the runtime lacks them.

const g = globalThis as any;

if (typeof g.structuredClone !== 'function') {
  g.structuredClone = (value: unknown) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
}

if (!g.crypto) g.crypto = {};
if (typeof g.crypto.getRandomValues !== 'function') {
  // Fallback only. Used for ids and AES-GCM nonces (uniqueness, not secrecy).
  g.crypto.getRandomValues = <T extends ArrayBufferView>(array: T): T => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return array;
  };
}
if (typeof g.crypto.randomUUID !== 'function') {
  g.crypto.randomUUID = () => {
    const b = g.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b as Uint8Array, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
}

if (typeof g.TextEncoder !== 'function') {
  g.TextEncoder = class {
    encoding = 'utf-8';
    encode(input = ''): Uint8Array {
      const out: number[] = [];
      for (const ch of input) {
        let cp = ch.codePointAt(0)!;
        if (cp < 0x80) out.push(cp);
        else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
        else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
        else { cp -= 0; out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)); }
      }
      return new Uint8Array(out);
    }
  };
}
if (typeof g.TextDecoder !== 'function') {
  g.TextDecoder = class {
    encoding = 'utf-8';
    decode(input?: ArrayBuffer | ArrayBufferView): string {
      if (!input) return '';
      const b = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      let s = '';
      for (let i = 0; i < b.length;) {
        const c = b[i++]!;
        let cp: number;
        if (c < 0x80) cp = c;
        else if (c < 0xe0) cp = ((c & 31) << 6) | (b[i++]! & 63);
        else if (c < 0xf0) cp = ((c & 15) << 12) | ((b[i++]! & 63) << 6) | (b[i++]! & 63);
        else cp = ((c & 7) << 18) | ((b[i++]! & 63) << 12) | ((b[i++]! & 63) << 6) | (b[i++]! & 63);
        s += String.fromCodePoint(cp);
      }
      return s;
    }
  };
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
if (typeof g.btoa !== 'function') {
  g.btoa = (bin: string) => {
    let out = '';
    for (let i = 0; i < bin.length; i += 3) {
      const a = bin.charCodeAt(i), b = bin.charCodeAt(i + 1), c = bin.charCodeAt(i + 2);
      const n = (a << 16) | ((b || 0) << 8) | (c || 0);
      out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < bin.length ? B64[(n >> 6) & 63]! : '=') + (i + 2 < bin.length ? B64[n & 63]! : '=');
    }
    return out;
  };
}
if (typeof g.atob !== 'function') {
  g.atob = (input: string) => {
    const clean = input.replace(/[^A-Za-z0-9+/]/g, '');
    let out = '';
    for (let i = 0; i < clean.length; i += 4) {
      const n = (B64.indexOf(clean[i]!) << 18) | (B64.indexOf(clean[i + 1]!) << 12)
        | ((B64.indexOf(clean[i + 2] ?? 'A') & 63) << 6) | (B64.indexOf(clean[i + 3] ?? 'A') & 63);
      out += String.fromCharCode((n >> 16) & 255);
      if (clean[i + 2]) out += String.fromCharCode((n >> 8) & 255);
      if (clean[i + 3]) out += String.fromCharCode(n & 255);
    }
    return out;
  };
}

if (typeof g.AbortSignal === 'undefined') {
  g.AbortSignal = class { aborted = false; static timeout() { return new g.AbortSignal(); } addEventListener() {} removeEventListener() {} };
} else if (typeof g.AbortSignal.timeout !== 'function') {
  g.AbortSignal.timeout = () => undefined;
}

// --- Minimal URL / Headers / Request / Response (enough for Hono) -------------

if (typeof g.URL !== 'function') {
  class MiniURL {
    protocol = ''; host = ''; hostname = ''; port = ''; pathname = '/'; search = ''; hash = ''; username = ''; password = '';
    constructor(input: string, base?: string | MiniURL) {
      const raw = String(input);
      const abs = /^[a-z][a-z0-9+.-]*:\/\//i.exec(raw);
      if (!abs) {
        if (base === undefined) throw new TypeError(`Invalid URL: ${raw}`);
        const b = new MiniURL(String(base));
        const path = raw.startsWith('/') ? raw : b.pathname.replace(/[^/]*$/, '') + raw;
        return new MiniURL(`${b.protocol}//${b.host}${path}`);
      }
      const m = /^([a-z][a-z0-9+.-]*:)\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(raw);
      if (!m) throw new TypeError(`Invalid URL: ${raw}`);
      this.protocol = m[1]!.toLowerCase();
      this.host = m[2]!.replace(/^.*@/, '').toLowerCase();
      [this.hostname, this.port = ''] = this.host.split(':') as [string, string?];
      this.pathname = m[3] || '/';
      this.search = m[4] && m[4] !== '?' ? m[4] : '';
      this.hash = m[5] && m[5] !== '#' ? m[5] : '';
    }
    get origin() { return `${this.protocol}//${this.host}`; }
    get href() { return `${this.origin}${this.pathname}${this.search}${this.hash}`; }
    get searchParams() {
      const params = new Map<string, string>();
      for (const part of this.search.slice(1).split('&').filter(Boolean)) {
        const [k, v = ''] = part.split('=');
        params.set(decodeURIComponent(k!.replace(/\+/g, ' ')), decodeURIComponent(v.replace(/\+/g, ' ')));
      }
      return { get: (k: string) => params.get(k) ?? null, has: (k: string) => params.has(k) };
    }
    toString() { return this.href; }
    toJSON() { return this.href; }
    static canParse(input: string, base?: string) {
      try { new MiniURL(input, base); return true; } catch { return false; }
    }
  }
  g.URL = MiniURL;
} else if (typeof g.URL.canParse !== 'function') {
  g.URL.canParse = (input: string, base?: string) => { try { new g.URL(input, base); return true; } catch { return false; } };
}

if (typeof g.Headers !== 'function') {
  g.Headers = class MiniHeaders {
    private map = new Map<string, string>();
    constructor(init?: any) {
      if (!init) return;
      const entries = init instanceof MiniHeaders ? init.entries() : Array.isArray(init) ? init : Object.entries(init);
      for (const [k, v] of entries) this.append(k, v);
    }
    get(k: string) { return this.map.get(k.toLowerCase()) ?? null; }
    set(k: string, v: string) { this.map.set(k.toLowerCase(), String(v)); }
    append(k: string, v: string) { const key = k.toLowerCase(); const prev = this.map.get(key); this.map.set(key, prev ? `${prev}, ${v}` : String(v)); }
    has(k: string) { return this.map.has(k.toLowerCase()); }
    delete(k: string) { this.map.delete(k.toLowerCase()); }
    forEach(cb: (v: string, k: string) => void) { this.map.forEach((v, k) => cb(v, k)); }
    entries() { return this.map.entries(); }
    keys() { return this.map.keys(); }
    values() { return this.map.values(); }
    getSetCookie() { return []; }
    [Symbol.iterator]() { return this.map.entries(); }
  };
}

function toBytes(body: unknown): Uint8Array {
  if (body == null) return new Uint8Array(0);
  if (typeof body === 'string') return new g.TextEncoder().encode(body);
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  return new g.TextEncoder().encode(String(body));
}

class MiniBody {
  protected bytes: Uint8Array;
  bodyUsed = false;
  constructor(body: unknown) { this.bytes = toBytes(body); }
  get body() { return this.bytes.length ? this.bytes : null; }
  async arrayBuffer() { this.bodyUsed = true; return this.bytes.slice().buffer; }
  async text() { this.bodyUsed = true; return new g.TextDecoder().decode(this.bytes); }
  async json() { return JSON.parse(await this.text()); }
  async blob() { return { size: this.bytes.length, arrayBuffer: async () => this.bytes.slice().buffer }; }
  async formData(): Promise<never> { throw new TypeError('FormData is not supported in this runtime'); }
}

if (typeof g.Request !== 'function') {
  g.Request = class MiniRequest extends MiniBody {
    url: string; method: string; headers: any; signal = undefined;
    constructor(input: any, init: any = {}) {
      super(init.body ?? (typeof input === 'object' ? input.bytes : undefined));
      this.url = typeof input === 'string' ? input : input.url;
      this.method = (init.method ?? input.method ?? 'GET').toUpperCase();
      this.headers = new g.Headers(init.headers ?? input.headers);
    }
    clone() { return new g.Request(this.url, { method: this.method, headers: this.headers, body: this.bytes }); }
  };
}

if (typeof g.Response !== 'function') {
  g.Response = class MiniResponse extends MiniBody {
    status: number; statusText: string; headers: any; ok: boolean; redirected = false; type = 'default'; url = '';
    constructor(body?: unknown, init: any = {}) {
      super(body);
      this.status = init.status ?? 200;
      this.statusText = init.statusText ?? '';
      this.ok = this.status >= 200 && this.status < 300;
      this.headers = new g.Headers(init.headers);
    }
    static json(data: unknown, init: any = {}) {
      const headers = new g.Headers(init.headers);
      if (!headers.has('content-type')) headers.set('content-type', 'application/json');
      return new g.Response(JSON.stringify(data), { ...init, headers });
    }
    clone() { return new g.Response(this.bytes, { status: this.status, statusText: this.statusText, headers: this.headers }); }
  };
}

export const RUNTIME_SHIMS = true;
