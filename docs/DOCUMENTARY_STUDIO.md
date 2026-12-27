# 7 World Facts: documentary studio

## What was already there and is kept
- The dashboard "Daily Facts Studio": group chat and private chats, ideas, calendar, video library, settings, files.
- Six staff: Aina (research), Mei Ling (strategy), Sofea (writing), Danial (direction), Kavin (production), Farah (chief, quality, the only one who may delete).
- Research with sources and a second check, one house narrator, the storyboard rule, meetings after a rejection, your final approval.
- A stored database, one worker at a time, recovery after a stop, and an hourly wake-up when nobody has the studio open.

## What was missing
- Videos were flat cartoons drawn in the browser. A browser window cannot render a 3D documentary.
- No shots, camera, 3D scenes, sound design, version history, production page or 10-score review.

## What was added
| Part | Where |
|---|---|
| Rendering engine: Remotion, React, Three.js, FFmpeg | `film/` |
| Real landscapes from elevation data and satellite pictures, the Earth from space, built sets, a library of free 3D models | `film/src`, `film/geo.mjs`, `film/models.mjs` |
| The documentary pipeline from research to approval | `online/src/doc.js` |
| Generated music, ambience and sound effects | `online/src/score.js` |
| Rules of craft for directing and building shots | `online/src/stagecraft.js` |
| Render computer connected to the team | `online/cloud/shift.mjs` |
| Video states, Production page, versions, shots, scores | `online/src/app.js` |

## How a film is made
1. Aina researches topics. The team discusses them and proposes the best ones.
2. You approve or reject. Nothing is produced before that.
3. Facts are checked twice, then Sofea writes the narration (150 to 205 words).
4. Danial plans 9 to 14 shots. A plan that repeats places or subjects is refused.
5. Voice 1 records everything in one take. The shots are timed to the spoken words.
6. Kavin builds every shot. Danial judges real test pictures of it, up to four tries.
7. Farah checks the storyboard. Only then is the film rendered.
8. The finished file is measured (size, length, black or frozen stretches, loudness, silence, speech recognition) and Farah gives ten scores from its frames. Everything must reach 8.
9. If not, the team meets, corrects only what is weak, and renders again.
10. The approved film waits for your decision in the studio.

## Limits
- Pictures are made with code, real maps and free models. They are not filmed footage and not AI video.
- A render needs a computer. The hourly background worker does it, so work starts within an hour of an approval.
- The staff think with your Claude plan, so films use part of its weekly limit.
- Remotion is free for individuals and companies of up to three people. A larger company needs a licence.
- Some 3D models and maps need a credit. The studio adds it to the posting text. Keep it there.
