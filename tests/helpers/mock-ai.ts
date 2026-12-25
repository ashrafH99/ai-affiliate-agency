import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** A stand-in for an AI server, for tests only. It answers each request in the shape its schema asks for. */
export async function startMockAi(port = 0, override?: (operation: string, prompt: string) => unknown) {
  const prompts: { shape: string; system: string; prompt: string }[] = [];
  let n = 0;
  const reply = (keys: string[], prompt: string): unknown => {
    const has = (k: string) => keys.includes(k);
    if (has("scenes")) {
      const facts = [...prompt.matchAll(/^- (.+)$/gm)].map((m) => m[1]!).filter((f) => !/^(Nama produk|Kategori|Harga|Penilaian|Unit)/.test(f));
      const name = prompt.match(/Nama produk: (.+)/)?.[1]?.split(" ").slice(0, 3).join(" ") ?? "Produk";
      const openers = ["Dapur korang sempit sangat ke?", "Pagi kelam kabut lagi hari ini?", "Korang pun selalu lupa bawa bekal?", "Meja kerja dah macam pasar malam?"];
      const opener = openers[n++ % openers.length]!;
      const closers = ["Simpan dulu video ni untuk rujukan nanti.", "Hantar pada geng rumah yang tengah mencari.", "Fikir dulu sama ada sesuai dengan rutin harian.", "Bandingkan dengan barang yang ada di rumah."];
      const k = n % 2, contexts = [`Kalau ya, jom kenal ${name} ini dengan lebih dekat sebelum korang buat keputusan nak beli atau tak.`, `Hari ini kita semak satu barang kecil, namanya ${name}, dan tengok apa sebenarnya yang ditawarkan.`];
      const after = [["Senang nak faham dan senang nak guna di rumah.", "Jadi korang boleh nilai sendiri sama ada sesuai."], ["Itu antara benda pertama yang patut disemak dulu.", "Bayangkan macam mana ia masuk dalam rutin korang."]][k]!;
      const v = (role: string, voiceover: string, on_screen: string, visual = "text") => ({ role, voiceover, on_screen, visual, footage_query: "" });
      return {
        hooks: [opener, `Kenal tak ${name} ini?`, "Benda kecil, senang simpan.", "Cuba tengok sampai habis.", "Ini yang ramai tanya."], selected_hook: 0,
        scenes: [v("hook", opener, opener.split(" ").slice(0, 5).join(" ")), v("context", contexts[k]!, "Jom kenal dulu"),
          v("product", `Pertama sekali, ${facts[k]}. ${after[0]}`, "Ciri pertama", "product"), v("point", `Kemudian, ${facts[2 - k]}. ${after[1]}`, "Ciri kedua"),
          v("point", closers[n % closers.length]!, "Fikir dulu"), v("cta", "Tekan beg kuning untuk tengok harga dan butiran penuh.", "Tekan beg kuning")],
        captions: [`Jom tengok ${name}`, "Sesuai untuk rumah kecil?", "Simpan video ini dulu"], ctas: ["Tekan beg kuning", "Semak butiran di pautan", "Simpan untuk nanti"], hashtags: ["tiktokshopmalaysia", "barangdapur", "tipsrumah", "racuntiktok", "rumahkemas"], audience: "Orang bekerja yang tinggal di rumah kecil",
      };
    }
    if (has("concepts")) return { concepts: Array.from({ length: Number(prompt.match(/(?:Propose|exactly) (\d+)/)?.[1] ?? 3) }, (_, i) => ({ title: `Konsep ${i + 1}`, format: ["relatable", "problem_solution", "educational", "curiosity"][i % 4], hook_style: ["question", "situation", "curiosity_gap"][i % 3], angle: `Sudut ${i + 1}`, audience: "Penyewa bilik", storyline: "Masalah, produk, ajakan." })) };
    if (has("comments")) return { comments: [{ concept: 0, comment: "The opening is too general. Name a real moment." }], overall: "The second idea is the strongest." };
    if (has("ranking")) return { ranking: [{ concept: 1, score: 88, reason: "Clear everyday problem." }, { concept: 0, score: 74, reason: "Relatable." }, { concept: 2, score: 60, reason: "Slower opening." }], summary: "We will produce the problem-solution idea first." };
    if (has("creative_score")) return { violations: [], improvements: ["Show the size against a hand"], creative_score: 81 };
    if (has("speakers")) return /round 1|Open the discussion/.test(prompt) ? { opening: "Let us look at what is on file.", research_brief: /trending/i.test(prompt) ? "Kitchen products under RM50" : "", speakers: [{ employee: "analyst", task: "Which product has the best evidence?" }, { employee: "creative", task: "Which angle would work?" }] } : { opening: "", research_brief: "", speakers: [] };
    if (has("decision")) {
      const id = prompt.match(/Product ([0-9a-f-]{36})/)?.[1] ?? "";
      return { summary: "The team compared the products on file.", decision: "Focus on the blender.", recommendation: "Make three videos for it.", actions: [
        { employee: "operations", description: "Produce videos for the blender", action: "produce_product", target_id: id, detail: "" },
        { employee: "producer", description: "Revise a video that does not exist", action: "revise_video", target_id: "00000000-0000-4000-8000-000000000000", detail: "Faster opening" }] };
    }
    if (has("recommendations")) return { narrative: "Short problem-solution videos earned the most clicks.", recommendations: ["Open with the problem"] };
    if (has("report")) return { report: "The week went to plan." };
    if (has("why_promote")) return { target_audience: "Penyewa bilik", advantages: ["Compact"], objections: ["Size"], competitor_view: "NOT AVAILABLE", content_opportunities: ["Morning routine"], why_promote: "Strong recorded demand.", confidence: "medium" };
    if (has("actions")) return { message: "Based on the file, the blender has the strongest evidence.", actions: [] };
    return { message: "The blender has the best recorded sales, but the photos are missing." };
  };
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.method === "GET") return res.end('{"data":[]}');
      const b = JSON.parse(body), keys = Object.keys(b.response_format.json_schema.schema.properties), prompt = b.messages[1].content as string;
      prompts.push({ shape: keys.join(","), system: b.messages[0].content, prompt });
      const out = override?.(keys.join(","), prompt) ?? reply(keys, prompt);
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }));
    });
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, prompts, close: () => new Promise((r) => server.close(r)) };
}
