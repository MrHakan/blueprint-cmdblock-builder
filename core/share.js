// A whole project inside a link: no server, nothing stored anywhere.
const b64 = { to: (b) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), from: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) };
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function pack(project) { return b64.to(await pipe(new TextEncoder().encode(JSON.stringify(project)), new CompressionStream('deflate-raw'))); }
export async function unpack(text) {
  try { const p = JSON.parse(new TextDecoder().decode(await pipe(b64.from(text), new DecompressionStream('deflate-raw')))); if (p && typeof p === 'object') return p; } catch { /* not a project */ }
  throw new Error('This link is incomplete or damaged. Ask for it again.');
}
