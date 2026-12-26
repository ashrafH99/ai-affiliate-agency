import { describe, expect, it } from "vitest";
import { basicScript } from "@/lib/ai/basic-writer";
import { allText, factSheet, normalizeScript, structureProblems } from "@/lib/ai/script";
import { checkScript, findCounterfeit, findProhibited, similarity } from "@/lib/compliance";
import { parseCount, parseNumber } from "@/lib/csv";
import { HOOK_STYLE_IDS } from "@/lib/labels";
import { groupStats, type VideoResult } from "@/lib/performance";
import { scoreProduct, screenProduct, type ScoreInput } from "@/lib/scoring";
import { plannedSlots } from "@/lib/team/operations";
import { gradeVideo } from "@/lib/team/production";
import { statedInNotes } from "@/lib/team/research";
import { nextWeekStart, weekStartOf } from "@/lib/time";
import { fetchPublic, parseTikTokUrl } from "@/lib/urls";
import { subtitleGroups } from "@/lib/video/render";
import { numberInMalay, speakable } from "@/lib/video/voice";

const weights = { demand: 25, momentum: 20, commission: 20, competition: 15, content: 10, pricing: 10 };
const empty: ScoreInput = { price_myr: null, commission_rate: null, units_sold_7d: null, units_sold_30d: null, units_sold_total: null, growth_pct_7d: null, previous_units_sold_30d: null, creator_count: null, video_count: null, rating: null, review_count: null, verified_fact_count: 0, has_authorized_media: false };

describe("scoring", () => {
  it("gives a product with no evidence no points and says why", () => {
    const r = scoreProduct(empty, weights);
    expect(r.total).toBe(0);
    expect(r.breakdown.demand).toMatchObject({ score: null, points: 0 });
    expect(r.breakdown.demand.why).toContain("NOT AVAILABLE");
  });
  it("uses the CEO's weights and adds up to the total", () => {
    const r = scoreProduct({ ...empty, price_myr: 50, commission_rate: 20, units_sold_30d: 10_000, growth_pct_7d: 100, creator_count: 0, verified_fact_count: 4, has_authorized_media: true, rating: 5, review_count: 100 }, weights);
    expect(r.total).toBe(100);
    expect(Object.fromEntries(Object.entries(r.breakdown).map(([k, b]) => [k, b.weight]))).toEqual(weights);
  });
  it("never lets one more known fact lower the total", () => {
    expect(scoreProduct({ ...empty, commission_rate: 10 }, weights).total).toBeGreaterThan(scoreProduct(empty, weights).total);
  });
  it("rejects prohibited and counterfeit goods whatever they score", () => {
    expect(screenProduct({ prohibited: findProhibited("Pod vape murah"), counterfeit: null, facts: 5, rating: 5, reviews: 100, total: 99, minScore: 30 }).rejected).toBe(true);
    expect(findCounterfeit("Kasut Nike copy ori")).toBe("copy ori");
    expect(findProhibited("Mini pengisar mudah alih")).toBeNull();
  });
});

describe("claims in scripts", () => {
  const facts = ["Kapasiti 380ml", "Harga semasa disemak: RM29.90"];
  it("accepts figures that are on the fact sheet", () => expect(checkScript("Kapasiti 380ml, harga RM29.90", facts).passed).toBe(true));
  it.each([["an invented figure", "Tahan 12 jam"], ["a made-up experience", "Saya dah guna seminggu"], ["a medical claim", "Boleh menyembuhkan ekzema"], ["a guarantee", "Dijamin berkesan"], ["false urgency", "Stok tinggal sikit"], ["an English made-up experience", "I've tried it for a week"], ["an English medical claim", "Clinically proven to help"], ["English urgency", "Only 3 left, today only"]])("refuses %s", (_, text) => expect(checkScript(text, facts).passed).toBe(false));
  it("notices a near copy", () => {
    const a = "Dapur sempit tapi nak masak setiap hari? Jom tengok rak ini";
    expect(similarity(a, a)).toBe(1);
    expect(similarity(a, "Lampu meja yang sesuai untuk belajar waktu malam di bilik")).toBe(0);
  });
  it("the basic writer always produces a complete, compliant package", () => {
    const p = { id: "x", name: "Mini Pengisar Mudah Alih USB 380ml", category: "Dapur", price_myr: 29.9, facts: ["Kapasiti 380ml", "Dicas semula menggunakan kabel USB-C", "Mempunyai 6 bilah keluli tahan karat"], rating: 4.7, review_count: 1200, units_sold_total: null };
    let good = 0;
    for (const hook_style of HOOK_STYLE_IDS) for (let seed = 0; seed < 6; seed++) {
      const s = normalizeScript(basicScript(p, { hook_style, audience: "Pelajar" }, seed, seed % 2 === 0));
      expect(checkScript(allText(s), factSheet(p)).violations).toEqual([]);
      if (!structureProblems(s).length) good++;
    }
    expect(good).toBeGreaterThanOrEqual(25); // the script task tries further variations when one does not fit
  });
});

describe("research evidence", () => {
  it("keeps a figure only when the notes state it", () => {
    expect(statedInNotes(4200, "around 4.2k sold")).toBe(4200);
    expect(statedInNotes(29.9, "RM29.90 each")).toBe(29.9);
    expect(statedInNotes(1234, "1,234 reviews")).toBe(1234);
    expect(statedInNotes(15, "commission not stated")).toBeNull();
  });
  it("reads marketplace number formats", () => {
    expect(parseNumber("RM1,299.50")).toBe(1299.5);
    expect(parseCount("4.2K")).toBe(4200);
    expect(parseCount("N/A")).toBeNull();
  });
});

describe("time and planning", () => {
  const zone = "Asia/Kuala_Lumpur";
  it("uses Malaysian weeks", () => {
    expect(weekStartOf(new Date("2026-01-04T17:00:00Z"), zone)).toBe("2026-01-05"); // already Monday in Kuala Lumpur
    expect(nextWeekStart(new Date("2026-01-04T10:00:00Z"), zone)).toBe("2026-01-05");
  });
  it("plans 21 videos as 3 a day, and spreads other targets over the week", () => {
    const slots = plannedSlots("2026-01-05", 21, ["08:00", "14:00", "20:00"], zone);
    expect(slots[0]!.at.toISOString()).toBe("2026-01-05T00:00:00.000Z");
    expect(new Set(slots.map((s) => s.at.getTime())).size).toBe(21);
    expect(new Set(plannedSlots("2026-01-05", 7, ["08:00", "14:00", "20:00"], zone).map((s) => s.at.toISOString().slice(0, 10))).size).toBe(7);
    expect(plannedSlots("2026-01-05", 30, ["08:00"], zone)).toHaveLength(30);
  });
});

describe("links", () => {
  it("accepts only real TikTok addresses", () => {
    expect(parseTikTokUrl("https://www.tiktok.com/@a/video/1")).not.toBeNull();
    for (const bad of ["http://www.tiktok.com/", "https://tiktok.com.evil.example/", "https://eviltiktok.com", "javascript:alert(1)"]) expect(parseTikTokUrl(bad)).toBeNull();
  });
  it.each(["https://127.0.0.1/a", "https://[::1]/a", "https://[::ffff:10.0.0.1]/a", "https://169.254.169.254/latest", "https://localhost/a"])("refuses to download from %s", async (u) => { await expect(fetchPublic(u, 1000)).rejects.toThrow("not public"); });
  it("refuses plain http", async () => { await expect(fetchPublic("http://example.com", 1000)).rejects.toThrow("https"); });
});

describe("voice and subtitles", () => {
  it("speaks numbers in Malay", () => {
    expect(numberInMalay(11)).toBe("sebelas");
    expect(numberInMalay(125)).toBe("seratus dua puluh lima");
    expect(speakable("RM29.90")).toContain("ringgit");
  });
  it("keeps every word in the subtitles", () => {
    const t = "Kalau ya, jom kenal pengisar mudah alih ini dengan lebih dekat.";
    expect(subtitleGroups(t).join(" ")).toBe(t);
  });
});

describe("quality and results", () => {
  it("marks an unreviewed video with a test voice down, and says so", () => {
    const g = gradeVideo({ creative: null, robotic: true, hasProductMedia: false, visualKinds: 1, textShare: 1, meanVolumeDb: -17 });
    expect(g.score).toBe(34);
    expect(g.report.creative).toBeNull();
    expect(g.report.checks.filter((c) => !c.ok)).toHaveLength(3);
  });
  it("pools rates, keeps missing data missing and flags small samples", () => {
    const v = (o: Partial<VideoResult>): VideoResult => ({ id: "1", title: "", product: "A", product_id: "a", format: "relatable", hook_style: "question", hook: null, posted_at: null, views: null, likes: null, comments: null, shares: null, product_clicks: null, orders: null, estimated_commission_myr: null, confirmed_commission_myr: null, cost_myr: 0, ...o });
    const [g] = groupStats([v({ views: 10_000, product_clicks: 100 }), v({ views: 10, product_clicks: 10 })], (r) => r.product);
    expect(g!.clickRate).toBeCloseTo(110 / 10_010);
    expect(g).toMatchObject({ videos: 2, enough: false, conversion: null, commissionPerVideo: null });
  });
});
