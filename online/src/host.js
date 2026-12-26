// The presenter of every video: black bob, pearl earrings, a big wave. Only the mouth, eyes, hand and shirt colour change.
const SKIN = "#d99e6c", SHADE = "#bd8357", HAIR = "#28181a", DARK = "#1d1113";
const fill = (ctx, colour, draw) => { ctx.fillStyle = colour; ctx.beginPath(); draw(); ctx.fill(); };
const line = (ctx, colour, w, draw) => { ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.beginPath(); draw(); ctx.stroke(); };
const darker = (hex) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.78).toString(16).padStart(2, "0")).join("")}`;
/** Draws the presenter with the middle of the face at 0,0. `talk` is how loud the voice is, 0 to 1. */
export function host(ctx, t, talk, { shirt = "#d94768", wave = false } = {}) {
  const tilt = Math.sin(t * 1.25) * 0.045, bob = Math.sin(t * 2.3) * 3 + talk * 4, blink = t % 3.9 < 0.13 || (t + 1.7) % 8.3 < 0.12, edge = darker(shirt);
  ctx.save(); ctx.lineCap = ctx.lineJoin = "round";
  // Hair behind the neck
  ctx.save(); ctx.translate(0, bob); ctx.rotate(tilt); fill(ctx, HAIR, () => { ctx.moveTo(-142, 0); ctx.bezierCurveTo(-150, -110, -96, -150, 0, -150); ctx.bezierCurveTo(96, -150, 152, -110, 146, 0); ctx.lineTo(144, 92); ctx.bezierCurveTo(140, 140, 96, 158, 44, 156); ctx.lineTo(-44, 156); ctx.bezierCurveTo(-96, 158, -140, 140, -142, 92); }); ctx.restore();
  // Body, neck and collar
  if (wave) { const sway = Math.sin(t * 6.2) * 0.2; line(ctx, shirt, 76, () => { ctx.moveTo(-124, 226); ctx.lineTo(-232, 66); }); line(ctx, SKIN, 58, () => { ctx.moveTo(-236, 60); ctx.lineTo(-252, 34); });
    ctx.save(); ctx.translate(-262, 18); ctx.rotate(-0.16 + sway); fill(ctx, SKIN, () => ctx.ellipse(-12, -36, 40, 44, 0, 0, 7)); for (const [a, l] of [[-0.82, 58], [-0.48, 72], [-0.14, 76], [0.2, 66]]) line(ctx, SKIN, 23, () => { ctx.moveTo(-14 + Math.sin(a) * 26, -44 - Math.cos(a) * 22); ctx.lineTo(-14 + Math.sin(a) * l * 1.08, -44 - Math.cos(a) * l); }); line(ctx, SKIN, 25, () => { ctx.moveTo(12, -26); ctx.lineTo(44, -62); }); ctx.restore(); }
  fill(ctx, shirt, () => { ctx.moveTo(-198, 330); ctx.bezierCurveTo(-198, 190, -150, 162, -84, 150); ctx.lineTo(84, 150); ctx.bezierCurveTo(150, 162, 198, 190, 198, 330); });
  fill(ctx, SHADE, () => { ctx.moveTo(-42, 84); ctx.lineTo(42, 84); ctx.lineTo(42, 142); ctx.quadraticCurveTo(66, 150, 80, 152); ctx.lineTo(0, 208); ctx.lineTo(-80, 152); ctx.quadraticCurveTo(-66, 150, -42, 142); });
  line(ctx, edge, 17, () => { ctx.moveTo(-82, 150); ctx.lineTo(0, 210); ctx.lineTo(82, 150); });
  // Face
  ctx.translate(0, bob); ctx.rotate(tilt);
  for (const s of [-1, 1]) { fill(ctx, SKIN, () => ctx.ellipse(116 * s, 10, 22, 26, 0, 0, 7)); fill(ctx, "#fff7ea", () => ctx.arc(114 * s, 42, 10, 0, 7)); }
  fill(ctx, SKIN, () => { ctx.moveTo(-112, -30); ctx.bezierCurveTo(-116, -110, 116, -110, 112, -30); ctx.bezierCurveTo(116, 72, 62, 126, 0, 126); ctx.bezierCurveTo(-62, 126, -116, 72, -112, -30); });
  fill(ctx, HAIR, () => { ctx.moveTo(-124, 0); ctx.bezierCurveTo(-140, -160, 140, -162, 126, 0); ctx.bezierCurveTo(116, -50, 84, -84, 20, -92); ctx.bezierCurveTo(-18, -66, -66, -50, -100, -38); ctx.bezierCurveTo(-110, -28, -118, -16, -124, 0); });
  for (const x of [-74, 74]) fill(ctx, "rgba(222,120,92,.42)", () => ctx.arc(x, 44, 17, 0, 7));
  const look = Math.sin(t * 0.8) * 2.5, lift = talk * 6;
  for (const x of [-45, 45]) {
    if (blink) line(ctx, DARK, 7, () => { ctx.moveTo(x - 15, 6); ctx.quadraticCurveTo(x, 15, x + 15, 6); });
    else { fill(ctx, DARK, () => ctx.ellipse(x + look, 5, 16, 21, 0, 0, 7)); fill(ctx, "#fff", () => ctx.arc(x + look + 5, -4, 6, 0, 7)); }
    line(ctx, HAIR, 8, () => { ctx.moveTo(x - 25, -38 - lift); ctx.quadraticCurveTo(x, -56 - lift, x + 25, -38 - lift); });
  }
  line(ctx, "rgba(189,131,87,.9)", 6, () => { ctx.moveTo(-7, 38); ctx.quadraticCurveTo(0, 44, 7, 38); });
  if (talk < 0.1) line(ctx, "#5e1a1c", 7, () => { ctx.moveTo(-23, 68); ctx.quadraticCurveTo(0, 85, 23, 68); });
  else { const o = 10 + talk * 24, w = 25 - talk * 3; const mouth = () => { ctx.moveTo(-w, 63); ctx.quadraticCurveTo(0, 57, w, 63); ctx.quadraticCurveTo(w, 63 + o, 0, 63 + o * 1.1); ctx.quadraticCurveTo(-w, 63 + o, -w, 63); };
    fill(ctx, "#6b191e", mouth); ctx.save(); ctx.beginPath(); mouth(); ctx.clip(); fill(ctx, "#fff", () => ctx.rect(-w, 54, w * 2, 6 + o * 0.28)); fill(ctx, "#e2645c", () => ctx.ellipse(0, 66 + o, 15, o * 0.42, 0, 0, 7)); ctx.restore(); }
  ctx.restore();
}
/** The small round picture of the presenter, beside every fact. The ring glows with the voice. */
export function badge(ctx, x, y, k, t, talk, shirt, back) {
  if (k <= 0) return; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); fill(ctx, "rgba(255,255,255,.28)", () => ctx.arc(0, 0, 113 + talk * 11, 0, 7)); fill(ctx, "#fff1dc", () => ctx.arc(0, 0, 110, 0, 7)); fill(ctx, back, () => ctx.arc(0, 0, 100, 0, 7));
  ctx.beginPath(); ctx.arc(0, 0, 100, 0, 7); ctx.clip(); ctx.translate(0, 2); ctx.scale(0.5, 0.5); host(ctx, t, talk, { shirt }); ctx.restore();
}
