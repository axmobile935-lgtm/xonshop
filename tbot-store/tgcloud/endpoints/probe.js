// Diagnostics: which Web APIs the runtime provides natively. Safe to delete.
export default async function () {
  const g = globalThis;
  const has = (name) => typeof g[name] !== 'undefined';
  return {
    Request: has('Request'), Response: has('Response'), Headers: has('Headers'), URL: has('URL'),
    FormData: has('FormData'), File: has('File'), TextEncoder: has('TextEncoder'), TextDecoder: has('TextDecoder'),
    structuredClone: has('structuredClone'), atob: has('atob'), btoa: has('btoa'), AbortSignal: has('AbortSignal'),
    crypto: has('crypto'), randomUUID: typeof g.crypto?.randomUUID === 'function',
    getRandomValues: typeof g.crypto?.getRandomValues === 'function', subtle: typeof g.crypto?.subtle?.encrypt === 'function',
  };
}
