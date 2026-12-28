// A real place on Earth: heights from the open AWS Terrain Tiles, colours from Sentinel-2 satellite pictures (contains modified Copernicus Sentinel data).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fromUrl } from "geotiff";
import proj4 from "proj4";
import sharp from "sharp";

const HEIGHTS = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium", SENTINEL = "https://sentinel-cogs.s3.us-west-2.amazonaws.com", RAD = Math.PI / 180;
const get = async (url, as = "arrayBuffer") => { for (let n = 0; ; n++) try { const r = await fetch(url, { signal: AbortSignal.timeout(40_000) }); if (r.status === 404) return null; if (!r.ok) throw new Error(`${r.status}`); return await r[as](); } catch (e) { if (n > 2) throw new Error(`${new URL(url).host} did not answer: ${e.message}`); await new Promise((ok) => setTimeout(ok, 800 * (n + 1))); } };
const pool = async (all, n, f) => { const out = Array(all.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, all.length) }, async () => { while (i < all.length) { const k = i++; out[k] = await f(all[k], k); } })); return out; };

/** Heights in metres on a square grid around a point, first row north. */
async function heights(lat, lon, km, n) {
  const res = (km * 1000) / n, z = Math.max(1, Math.min(13, Math.round(Math.log2((156543 * Math.cos(lat * RAD)) / res)))), size = 256 * 2 ** z;
  const px = (la, lo) => [((lo + 180) / 360) * size, ((1 - Math.asinh(Math.tan(la * RAD)) / Math.PI) / 2) * size], at = (i, j) => [lat + ((0.5 - j / (n - 1)) * km) / 110.57, lon + ((i / (n - 1) - 0.5) * km) / (111.32 * Math.cos(lat * RAD))];
  const [x0, y0] = px(...at(0, 0)), [x1, y1] = px(...at(n - 1, n - 1)), want = []; for (let y = Math.floor(y0 / 256); y <= Math.floor((y1 + 1) / 256); y++) for (let x = Math.floor(x0 / 256); x <= Math.floor((x1 + 1) / 256); x++) want.push([x, y]);
  const tiles = new Map(await pool(want, 12, async ([x, y]) => { const b = await get(`${HEIGHTS}/${z}/${((x % 2 ** z) + 2 ** z) % 2 ** z}/${y}.png`); return [`${x},${y}`, b && (await sharp(Buffer.from(b)).removeAlpha().raw().toBuffer())]; }));
  const read = (x, y) => { const t = tiles.get(`${Math.floor(x / 256)},${Math.floor(y / 256)}`); if (!t) return 0; const k = ((y % 256) * 256 + (((x % 256) + 256) % 256)) * 3; return t[k] * 256 + t[k + 1] + t[k + 2] / 256 - 32768; }, out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const [x, y] = px(...at(i, j)), a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b; out[j * n + i] = (read(a, b) * (1 - u) + read(a + 1, b) * u) * (1 - v) + (read(a, b + 1) * (1 - u) + read(a + 1, b + 1) * u) * v; }
  return out;
}

/** The clearest satellite pictures of one map square, best first. */
async function pictures(square, months) {
  const zone = Number(square.slice(0, -3)), band = square.at(-3), sq = square.slice(-2), base = `sentinel-s2-l2a-cogs/${zone}/${band}/${sq}`, now = new Date(), when = [];
  for (let y = now.getUTCFullYear(); y >= now.getUTCFullYear() - 3 && y >= 2017; y--) for (const m of months) if (new Date(Date.UTC(y, m, 1)) < now) when.push([y, m]);
  const names = (await pool(when, 12, async ([y, m]) => { const x = await get(`${SENTINEL}/?list-type=2&delimiter=/&prefix=${base}/${y}/${m}/`, "text"); return [...(x ?? "").matchAll(/<Prefix>([^<]+_L2A)\/<\/Prefix>/g)].map((r) => r[1]); })).flat().slice(0, 90);
  const all = await pool(names, 16, async (p) => { try { const j = JSON.parse((await get(`${SENTINEL}/${p}/${p.split("/").at(-1)}.json`, "text")) ?? "{}").properties; return { p, date: j.datetime?.slice(0, 10), bad: j["eo:cloud_cover"] + 1.5 * (j["s2:nodata_pixel_percentage"] ?? j["sentinel:data_coverage"] ? (j["s2:nodata_pixel_percentage"] ?? 100 - j["sentinel:data_coverage"]) : 0) }; } catch { return null; } });
  return all.filter((x) => x && Number.isFinite(x.bad)).sort((a, b) => a.bad - b.bad);
}
/** Sunlight sent back by the ground, exposed like film, so snow keeps its detail and forest is not black. */
const FILM = Uint8Array.from({ length: 20001 }, (_, x) => 255 * (1 - Math.exp(-2.5 * (x / 10000))) ** 0.62), film = (x) => FILM[Math.min(20000, Math.max(0, Math.round(x)))];
const projection = (zone, south) => proj4(`+proj=utm +zone=${zone} ${south ? "+south " : ""}+datum=WGS84 +units=m`);
/** The name of the map square a point falls in, for any zone, because squares near a border are often filed under the zone next door. */
const squareOf = (zone, lat, e, n) => { const col = ["STUVWXYZ", "ABCDEFGH", "JKLMNPQR"][zone % 3][Math.floor(e / 1e5) - 1]; return col && `${zone}${"CDEFGHJKLMNPQRSTUVWXX"[Math.floor((lat + 80) / 8)]}${col}${"ABCDEFGHJKLMNPQRSTUV"[(Math.floor(n / 1e5) + (zone % 2 ? 0 : 5)) % 20]}`; };
/** Colours for the same square, as RGB. */
async function colours(lat, lon, km, n, season) {
  const south = lat < 0, months = { summer: south ? [12, 1, 2] : [6, 7, 8, 9], winter: south ? [6, 7, 8] : [1, 2, 3, 12], any: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }[season] ?? [5, 6, 7, 8, 9, 10], dLat = km / 2 / 110.57, dLon = km / 2 / (111.32 * Math.cos(lat * RAD)), out = Buffer.alloc(n * n * 3), done = new Uint8Array(n * n), dates = [];
  const squares = new Map(), own = Math.floor((lon + 180) / 6) + 1; for (const [zone, k] of [[own, 1], [own - 1, 0.01], [own + 1, 0.01]]) { if (k < 1 && Math.abs(lon - (zone * 6 - 183)) > 6) continue; const u = projection(zone, south); for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { const la = lat - (j / 4 - 1) * dLat, s = squareOf(zone, la, ...u.forward([lon + (i / 4 - 1) * dLon, la])); if (s) squares.set(s, (squares.get(s) ?? 0) + k); } }
  for (const [square] of [...squares].sort((a, b) => b[1] - a[1]).slice(0, 9)) {
    if (done.every(Boolean)) break; const all = await pictures(square, months);
    // Clouds are counted over this very place, not over the whole 110 km square.
    const best = await pool(all.slice(0, 14), 7, async (pic) => { try { const t = await fromUrl(`${SENTINEL}/${pic.p}/SCL.tif`), im = await t.getImage(0), [x0, y0] = im.getOrigin(), size = im.getWidth() * im.getResolution()[0], u = projection(Number(square.slice(0, -3)), south), [e, no] = u.forward([lon, lat]), r = km * 500, bb = [Math.max(x0, e - r), Math.max(y0 - size, no - r), Math.min(x0 + size, e + r), Math.min(y0, no + r)]; if (bb[2] <= bb[0] || bb[3] <= bb[1]) return null; const d = await t.readRasters({ bbox: bb, width: 160, height: 160, interleave: true, resampleMethod: "nearest" }); let bad = 0; for (const c of d) bad += c === 0 ? 1.2 : c === 3 ? 0.7 : c === 8 || c === 9 ? 1 : c === 10 ? 0.6 : 0; return { ...pic, local: bad / d.length }; } catch { return null; } });
    const ranked = best.filter(Boolean).sort((x, y) => x.local - y.local);
    for (const pic of ranked.slice(0, 3)) {
      const bands = await Promise.all(["B04", "B03", "B02"].map((x) => fromUrl(`${SENTINEL}/${pic.p}/${x}.tif`))), full = await bands[0].getImage(0), [ox, oy] = full.getOrigin(), [rx] = full.getResolution(), W = full.getWidth(), zone = Number(square.slice(0, -3)), utm = projection(zone, south);
      const uv = (i, j) => { const [e, no] = utm.forward([lon + (i / (n - 1) - 0.5) * 2 * dLon, lat + (0.5 - j / (n - 1)) * 2 * dLat]); return [(e - ox) / rx, (oy - no) / rx]; }, corner = [uv(0, 0), uv(n - 1, 0), uv(0, n - 1), uv(n - 1, n - 1), uv(n / 2, 0), uv(n / 2, n - 1)], box = [Math.max(0, Math.floor(Math.min(...corner.map((c) => c[0])) - 4)), Math.max(0, Math.floor(Math.min(...corner.map((c) => c[1])) - 4)), Math.min(W, Math.ceil(Math.max(...corner.map((c) => c[0])) + 4)), Math.min(W, Math.ceil(Math.max(...corner.map((c) => c[1])) + 4))];
      if (box[2] - box[0] < 8 || box[3] - box[1] < 8) break; const step = Math.max(1, (km * 100) / n), w = Math.round((box[2] - box[0]) / step), h = Math.round((box[3] - box[1]) / step), d = await Promise.all(bands.map((t) => t.readRasters({ bbox: [ox + box[0] * rx, oy - box[3] * rx, ox + box[2] * rx, oy - box[1] * rx], width: w, height: h, interleave: true, resampleMethod: "bilinear" })));
      let took = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (done[k]) continue; const [u, v] = uv(i, j), x = Math.round(((u - box[0]) / (box[2] - box[0])) * w), y = Math.round(((v - box[1]) / (box[3] - box[1])) * h); if (x < 0 || y < 0 || x >= w || y >= h) continue; const q = y * w + x; if (!d[0][q] && !d[1][q] && !d[2][q]) continue; for (let c = 0; c < 3; c++) out[k * 3 + c] = film(d[c][q]); done[k] = 1; took++; }
      if (took) dates.push(pic.date); if (took > n * n * 0.02 && pic.local < 0.08) break;
    }
  }
  return { rgb: out, cover: done.reduce((a, b) => a + b, 0) / (n * n), dates: [...new Set(dates)] };
}
/** Fetches a place once and keeps it: a height map, a colour picture and what they mean. */
export async function place({ lat, lon, km = 24, season = "" }, dir, { grid = 768, side = 3072 } = {}) {
  km = Math.max(4, Math.min(400, km)); const id = `place-${lat.toFixed(3)}-${lon.toFixed(3)}-${km}${season && `-${season}`}`.replaceAll(".", "_"), to = `${dir}/${id}`; mkdirSync(dir, { recursive: true }); if (existsSync(`${to}.json`)) { const had = JSON.parse(readFileSync(`${to}.json`)); if (had.land) return had; }
  const [h, c] = await Promise.all([heights(lat, lon, km, grid), km > 220 ? { cover: 0, dates: [] } : colours(lat, lon, km, side, season)]); let lo = Infinity, hi = -Infinity; for (const x of h) { if (x < lo) lo = x; if (x > hi) hi = x; } lo = Math.max(lo, -200);
  const b = Buffer.alloc(grid * grid * 3); h.forEach((x, k) => { const v = Math.round(((Math.max(lo, x) - lo) / Math.max(1, hi - lo)) * 65535); b[k * 3] = v >> 8; b[k * 3 + 1] = v & 255; }); await sharp(b, { raw: { width: grid, height: grid, channels: 3 } }).png().toFile(`${to}-h.png`);
  if (c.cover > 0.5) await sharp(c.rgb, { raw: { width: side, height: side, channels: 3 } }).jpeg({ quality: 92 }).toFile(`${to}-c.jpg`);
  const land = Array.from({ length: 10 }, (_, j) => Array.from({ length: 10 }, (_, i) => { let m = 0; for (let y = Math.floor((j * grid) / 10); y < ((j + 1) * grid) / 10; y += 3) for (let x = Math.floor((i * grid) / 10); x < ((i + 1) * grid) / 10; x += 3) m = Math.max(m, h[y * grid + x]); return Math.round(m); })), meta = { id, lat, lon, km, grid, lo, hi, land, height: `${id}-h.png`, colour: c.cover > 0.5 ? `${id}-c.jpg` : "", cover: c.cover, dates: c.dates }; writeFileSync(`${to}.json`, JSON.stringify(meta)); return meta;
}
if (process.argv[1]?.endsWith("geo.mjs") && process.argv[2]) console.log(await place({ lat: +process.argv[2], lon: +process.argv[3], km: +(process.argv[4] ?? 24), season: process.argv[5] ?? "" }, process.argv[6] ?? "data"));
