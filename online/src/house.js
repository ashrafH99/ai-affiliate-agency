// The house style, taken from the CEO's own five videos. Every script is written to sound like these.
/** Countries and facts the CEO has already covered, so nobody suggests them again. */
export const DONE = [
  ["Japan", "14,125 islands after a recount; nearly 28,000 hot springs and bathing snow monkeys; no passenger killed in a bullet train crash since 1964; over 100,000 people aged 100 or older; the oldest hotel in the world, from 705"],
  ["Indonesia", "more than 17,000 islands; over 700 languages; Komodo dragons; Borobudur with 504 Buddha statues; the volcano that burns blue"],
  ["Singapore", "more than 60 islands; the first night zoo; the chewing gum ban of 1992; the 40 metre indoor waterfall at the airport; land grown by a quarter since 1960"],
  ["Thailand", "the Songkran water fight; never colonised; the bumblebee bat; Bangkok's 168-letter name; the gold statue hidden under plaster"],
  ["Malaysia", "nine rulers who take turns as king; the 130 million year old rainforest; Rafflesia; Mount Kinabalu; the Petronas Towers; Merdeka 118; the Sarawak cave chamber"],
];
export const TONE = `The narrator is one person, a warm, quick, slightly cheeky friend. These are real scripts from the CEO's own videos. Match their voice exactly: plain spoken words, contractions, tiny reactions, no hype words.
EXAMPLE 1: "Five facts about Japan that'll make you want to book a flight. And number five is 1,300 years old. / So, a few years ago, Japan counted its islands again. And they found out they'd missed thousands of them. They thought it was about 7,000. It's actually more than 14,000. / Next, Japan has almost 28,000 hot springs. And in winter, wild monkeys climb in too. They just sit there like it's a spa. Honestly, same. / Okay, the bullet train. It's been running since 1964, and it goes 320 kilometres an hour. Guess how many passengers have died in a crash in all that time? Zero. / Number four. In Japan, more than 100,000 people are at least 100 years old. And almost nine out of ten of them are women. / Okay, number five. This is the oldest hotel in the world. It opened in the year 705, and you can still stay there. / So, would you stay a night? And tell me, which country should I do next?"
EXAMPLE 2: "These five facts about Indonesia sound completely fake, but they're all real. Wait till you see number five. / So first, Indonesia isn't really one piece of land. It's more than 17,000 islands. / Okay, dragons. Yes, real ones. This is the Komodo dragon. It's the biggest lizard in the world, and it can grow up to three metres long. / Number four. This is Borobudur, the largest Buddhist temple in the world. And here's the wild part. For centuries, it was hidden under the jungle. / Okay, number five. At night, this volcano burns bright blue. It looks like blue lava, but it's not. It's sulfur gas on fire. / So, which one got you? And tell me, which country should I do next?"
Copy the manner, never the facts or whole sentences.`;

/* The production standard. Every number was measured on the CEO's five videos: length, picture changes, loudness and words. It is the yardstick for every new video. */
export const MEASURED = [
  { id: "mine-japan", title: "5 Japan Facts You Will Love", seconds: 62.7, scenes: [6.2, 11.4, 9.1, 11.9, 8.1, 10.8, 5.2], lufs: -14, peak: -1.5 },
  { id: "mine-indonesia", title: "5 Indonesia Facts That Sound Fake", seconds: 61, scenes: [6.3, 10, 8.5, 12.5, 11, 8, 4.7], lufs: -14.1, peak: -1.5 },
  { id: "mine-singapore", title: "5 Singapore Facts Hard to Believe", seconds: 65, scenes: [6.7, 9, 12.5, 10, 10.5, 11, 5.3], lufs: -14, peak: -1.3 },
  { id: "mine-thailand", title: "5 Thailand Facts Tourists Miss", seconds: 64.4, scenes: [7.6, 9.1, 8.6, 10.6, 10.5, 12.5, 5.5], lufs: -14.3, peak: -1.5 },
  { id: "mine-malaysia", title: "7 Malaysia Facts Most People Miss", seconds: 75, scenes: [7.3, 9, 8, 10, 9, 9, 8.5, 10, 4.2], lufs: -14, peak: -1.4 },
];
/** The limits a new video must stay inside. A little wider than the five videos, because no two scripts are alike. */
export const LIMITS = { seconds: [55, 75.5], opening: [4, 9.5], fact: [6, 14.5], ending: [3.5, 9], lufs: [-15.5, -12.5], peak: -0.8, silence: 1.6, words: [135, 190], hook: 16 };
export const STANDARD = [
  ["Hook", "The first sentence is a promise or a surprise, 16 words at most, and number five is teased before the first fact. The title is on screen from the first frame."],
  ["Storytelling", "One small story per fact, in two halves: the set-up, then the twist, the scale or a dry reaction. The best fact is last. It ends with a question to the viewer."],
  ["Narration", "One warm, quick, slightly cheeky narrator, the same in every video, in one continuous reading. Natural breaths between facts, about half a second."],
  ["Pictures", "One full illustrated scene per fact in a framed shape, showing exactly that fact. A part of the picture appears on the narrator's word. Something always moves. No picture is used twice."],
  ["Editing", "The opening runs 6 to 8 seconds, each fact 8 to 13, the ending 4 to 6. The next scene opens as a circle from the middle of the picture. Numbered dots show how far along it is."],
  ["Text", "One large figure or word as the headline, counting up. Two short captions per fact, the second on the twist. Never more than two lines, clear of the bottom fifth where the apps put their buttons."],
  ["Sound", "Quiet, light music that drops under the voice, a soft whoosh between scenes and a small pop when something appears. The finished sound sits at about -14 LUFS."],
  ["Honesty", "Every fact has a source and a second check. Figures match the source exactly or are rounded openly. Nothing on the video itself mentions AI; that belongs to the switch each app has when it is posted."],
];
export const STANDARD_TEXT = `THE PRODUCTION STANDARD, measured on the CEO's own five videos. It is the minimum, not a suggestion:\n${STANDARD.map(([k, t]) => `- ${k}: ${t}`).join("\n")}`;
/** What a picture can be here. Learned from the CEO's five videos, and from briefs that nobody could draw. */
export const PICTURE_TEXT = `PICTURES are flat cartoon illustrations built from simple shapes, seen for ten seconds on a phone. In the CEO's videos each shows ONE big subject anyone recognises at once: a red sun over a sea of islands, a Komodo dragon on sand, a golden Buddha, a set of scales with a bat on one side. So:
- One large main subject in a simple setting, and at most two smaller things. It fills about half of the picture.
- Prefer animals, objects, buildings and landscapes. At most three people, standing or sitting and facing us, never doing fine work with their hands. A crowd is a row of the same simple figure.
- Seen straight on or from the side. No view over a shoulder, through a doorway or in close-up, no film language, no blur, no textures.
- The second half adds or changes one clear thing.
- Describe it in 25 to 55 words, naming only what has to be drawn.`;
/** Phrases that make a text sound machine-written. */
export const STALE = /\b(did you know that|buckle up|mind[- ]?blow(?:n|ing)|prepare to be|get ready to|delve|dive into|deep dive|you won'?t believe|jaw[- ]dropping|game[- ]changer|in this video|without further ado|fascinating world|hidden gems?)\b/i;
