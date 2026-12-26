# Daily Facts Studio

An AI team that makes one short facts video a day, in the style of the owner's own country videos: "5 Japan Facts You Will Love". Six staff share the work: Aina researches five ideas, Mei Ling judges them and recommends one, Sofea writes, Danial directs, Kavin records and makes the video, and Farah checks it. The team waits for approval, checks five facts against sources, writes the script, draws animated illustrations, records one narration and edits a finished vertical MP4. You download it and publish it yourself. It never posts anywhere and never asks for a TikTok login.

## The studio (`online/`)

It runs entirely as a claude.ai artifact. The team thinks with the viewer's own Claude plan. Pictures, voice and video are made in the browser, so there are no API keys, no server and no paid services.

Build it into `online/dist`. The first build downloads the voice model and the speech recogniser, about 180 MB:
```bash
npm run online:build
```

| File in `online/src` | What it does |
|---|---|
| `ideas.js` | Five researched ideas, their review, approval and requested changes |
| `facts.js` | The production of an approved video, and the corrections Farah asks for |
| `quality.js` | Farah's check of the finished file against the owner's five videos |
| `house.js` | The production standard measured on those five videos, the tone of voice, and the countries already covered |
| `eyes.js`, `ear.js` | Watching a video for real: frames, scene changes, loudness and speech recognition, all in the browser |
| `desk.js` | The tools staff use in a chat, reviews, tasks and the audit trail |
| `film.js` | The design and timing of the video, sound effects, preview and MP4 |
| `host.js`, `art.js` | The presenter, and the layered illustrations |
| `narrators.js`, `speaker.js`, `voice.js` | The AI narrator, recordings and sound mixing |
| `chat.js`, `pictures.js` | Chats with the team |
| `app.js`, `core.js`, `work.js` | Pages and buttons, saved data, running one job at a time across all open windows |

Rules the code enforces: nothing is made before approval, nothing is recorded or rendered before the owner has chosen the voice, only one open window works at a time, every fact needs a page that a search really returned and a second check, every figure on screen must be in its source, and the MP4 is opened and measured before a video counts as completed.

The narrator is Supertonic 3 by Supertone, voice 1, under the OpenRAIL-M license, which asks for a clear note that the voice is AI-generated. The ending of each video shows it. Speech recognition is Whisper tiny by OpenAI (Apache 2.0). Fonts are Anton and Fira Sans (OFL). Flags are from flag-icons (MIT).

## The earlier affiliate system

Everything below, with `src/` and `dry-run/`, is the earlier TikTok Shop affiliate app. The studio does not use it, apart from the page styles and fonts in `src/app/`. It is kept for reference.

## Try it first, free

A complete test copy that runs only on your own computer. No accounts, keys or payment. You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and about 10 GB of free disk space.

1. In the project folder, start it. The first time downloads and builds everything, so it takes a while:
   ```bash
   docker compose -f dry-run/docker-compose.yml up -d --build
   ```
2. Open http://localhost:3000 and sign in with `owner@example.com` and `dry-run-password`.
3. On **Research**, import `dry-run/sample-products.csv`. These are made-up products for testing.
4. On the **Dashboard**, choose **Run next week's cycle now**. Three test videos appear in the **Video Bank** over the next few minutes.
5. Approve one, reject one and ask for a revision on the third. Download the approved one, mark it as posted and enter some results.

The writing comes from templates and the voice is robotic, so this tests the system, not video quality. Web research and team conversations need an AI model, and say so.

To let the team talk for free, install [Ollama](https://ollama.com), download a model there, and create a file named `dry-run/.env` with these two lines before starting. Use the name of the model you downloaded. Small models write weaker Bahasa Melayu and cannot search the web:
```
AI_COMPAT_BASE_URL=http://host.docker.internal:11434/v1
AI_COMPAT_MODEL=your-model-name
```

Stop it, keeping your test data:
```bash
docker compose -f dry-run/docker-compose.yml down
```
Stop it and erase the test data:
```bash
docker compose -f dry-run/docker-compose.yml down -v
```

## What you need

| | Service | Needed? | Cost |
|---|---|---|---|
| Database, login, files | [Supabase](https://supabase.com) project | Yes | Free tier works to start |
| AI team | [Anthropic API key](https://platform.claude.com), or a local model through Ollama | Yes | Pay per use, or free locally |
| Voice | Azure Speech or Google Cloud Text-to-Speech | Yes | Free tiers available |
| Stock footage | [Pexels API key](https://www.pexels.com/api/) | Recommended | Free |
| A computer that stays on | Runs the dashboard and the worker | Yes | 2 or more CPU cores, 4 GB memory |

Only Claude can research the web. With a local model, you supply products by CSV, a feed, or by hand.

## Set up

You need Docker and Node.js 22.

1. Create your settings file, then fill in the Supabase, AI and voice values:
   ```bash
   cp .env.example .env
   ```
2. Install the tools and create the tables:
   ```bash
   npm ci
   ```
   ```bash
   npm run db:migrate
   ```
3. Create your login. Set `OWNER_EMAIL` and `OWNER_PASSWORD` in `.env` first, and delete the password afterwards:
   ```bash
   npm run owner:create
   ```
4. In Supabase, open Authentication and turn off new sign-ups. The dashboard only admits the owner either way.
5. Check every connection. FFmpeg shows as failed here unless it is installed on this computer; the Docker worker has its own:
   ```bash
   npm run doctor
   ```
6. Start the dashboard and the worker, then open http://localhost:3000:
   ```bash
   docker compose up -d --build
   ```

To run without Docker, install `ffmpeg` and `espeak-ng`, then run `npm run build`, `npm start` and `npm run worker`. The worker must be running for anything to happen.

To reach the dashboard from another device, put it behind an HTTPS reverse proxy. The compose file only listens on your own computer.

## First week

1. On **Research**, ask Aina to find products, or import a CSV export from the affiliate marketplace.
2. Open the recommended products. Check the facts, and add product photos or clips you are allowed to use. This makes the biggest difference to quality.
3. On the **Dashboard**, choose **Run next week's cycle now**, or turn the schedule on to run it every Sunday.
4. Review videos in the **Video Bank**: approve, reject, or ask for a revision.
5. Download, copy the caption and hashtags, post, then choose **Mark as posted** and enter the results. Arjun learns from them after three videos.

## Costs

Every paid call is reserved against your monthly limit (RM100 at first, changeable in Settings) before it is made, and calls stop at the limit. The Providers page can switch off any provider.

A rough estimate with the default Claude model, 21 videos and 50 products a week is US$6 to 7 a week, or RM125 a month, which is above the starting limit. Raise the limit, lower the targets, or set `CLAUDE_MODEL` to a cheaper model. Your real figures appear on the dashboard and on each video.

The default Claude model requires your Anthropic organisation to allow 30-day data retention.

## What it will not do

- **Invent data.** A figure without a recorded source shows NOT AVAILABLE and scores zero. TikTok Shop commission rates and sales are rarely public, so expect gaps unless you import an export.
- **Make unsupported claims.** Scripts may only use a product's recorded facts. Invented figures, testimonials, medical claims, guarantees and false urgency are refused automatically.
- **Use footage without permission.** It uses media you confirm you may use, licensed stock, AI scenes and its own graphics.
- **Call a video finished without a file.** The database refuses it.

These checks reduce mistakes, but you are the final reviewer. Watch each video before posting, and follow TikTok's rules on labelling AI-generated and commercial content.

## How it works

- `src/app`: the dashboard (Next.js).
- `src/worker`: the background worker. It takes tasks from the `ai_tasks` table, so work survives restarts and is never done twice.
- `src/lib/team`: what each employee does: research, meetings, concepts, scripts, production, operations.
- `src/lib/video`: voice, visuals, music, subtitles and rendering with FFmpeg.
- `src/lib/providers.ts`: every external service, its cost and its connection test. Add a new one here.
- `supabase/migrations`: the database.

The team can research, hold meetings and write scripts with only the AI key. Finished scripts wait until a voice is connected, then go to video production.

A blocked task names the missing integration and resumes on its own within about ten minutes of it being added.

## Development

```bash
npm run typecheck
```
```bash
npm test
```

Tests need `ffmpeg`, `espeak-ng` and a Postgres server at `TEST_DATABASE_URL` (default `postgres://postgres:postgres@127.0.0.1:5432/postgres`). Each file creates and drops its own database.
