/** Large files are stored compressed, because the page may only hold 256 MB. Files that are not compressed come back as they are. */
export async function fetchBytes(url, name) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${name}: ${r.status}`); const b = new Uint8Array(await r.arrayBuffer());
  return b[0] === 0x1f && b[1] === 0x8b ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) : b;
}
