# Cadence

An open-source, production-ready **Discord-only music bot** built with **TypeScript**, **discord.js v14**, **@discordjs/voice** (DAVE E2EE compatible), **Prisma ORM**, and **PostgreSQL**.

Repository: **[github.com/Primeeex/cadence](https://github.com/Primeeex/cadence)**

---

## Features

- **Multi-source music resolution** with modular provider interfaces and dependency injection:
  - **YouTube & YouTube Music** (songs, mixes, playlists, search — via `yt-dlp` + optional YouTube Data API v3 metadata)
  - **Spotify** (track, album, playlist, artist top-tracks URLs via official Spotify Web API — **metadata resolution only**)
  - **SoundCloud** (tracks, playlists/sets, and search)
  - **Direct HTTP/HTTPS audio URLs** (`.mp3`, `.ogg`, `.opus`, `.flac`, `.wav`, `.m4a`, `.aac`, `.m3u8`, Icecast/Shoutcast) protected by SSRF private-IP/DNS validation
  - **Live Internet Radio** via Radio Browser API plus curated 24/7 fallback streams
- **Interactive Discord embed player**:
  - Album artwork, title, artist, source badge, live progress bar, volume, repeat mode, shuffle status, queue length, requester
  - Buttons for **Previous, Pause, Resume, Skip, Stop, Shuffle, Repeat, Queue** updating the existing player message in-place
  - Select menus for **search results**, **repeat modes**, **radio stations**, and **help categories**
- **Advanced repeat & queue management**:
  - Repeat modes: **Off**, **Current Track**, **Entire Queue**, **Count (1–100 extra replays)**
  - Shuffle without changing the currently playing song, remove, move, clear upcoming, paginated queue view, total duration calculation
  - Save and reload named server queues (`/savequeue`, `/loadqueue`)
- **Persistent library & server settings (PostgreSQL + Prisma)**:
  - Per-guild DJ role, default volume, max queue size, default repeat mode, default autoplay, 24/7 voice presence, announcement channel, delete-old-player toggle, channel restrictions, language, and embed color theme
  - Personal favorites (`/favorite`, `/favorites`), server history (`/history`), and personal playlists (`/playlist create|add|remove|view|play|delete|list`)
- **Smart playback extras**:
  - Seeking, forward, rewind (`-ss` input-side FFmpeg seek)
  - Real-time inline volume control (0–100%)
  - Autoplay similar-song discovery
  - Lyrics via **LRCLIB** (open, keyless) with optional **Genius** API link fallback
  - Automatic reconnection, inactivity cleanup, per-user cooldowns, and structured Pino logging with secret redaction

---

## Platform Limitations & Legal Notice

Please read these honest platform constraints before deploying:

- **Spotify**: Direct audio streaming from Spotify is **not** permitted by Spotify's Web API and licensing terms. Cadence uses the official Spotify Web API strictly to **resolve track, album, and playlist metadata** (name, artist, duration, artwork, ISRC), then lazily matches each track to a playable equivalent through your configured playback provider (YouTube / SoundCloud) right before it plays.
- **YouTube / YouTube Music**: Audio extraction relies on `yt-dlp` and FFmpeg. YouTube frequently adjusts anti-bot checks, rate limits, and region restrictions; keep `yt-dlp` updated regularly. You are responsible for complying with YouTube's Terms of Service and applicable copyright law in your jurisdiction.
- **Lyrics**: Plain and synced lyrics are fetched from **LRCLIB** (keyless community database). If `GENIUS_API_KEY` is provided, Cadence falls back to official Genius search links without scraping copyrighted lyric pages.
- **Direct Audio URLs**: Enabled by default (`ALLOW_DIRECT_AUDIO_URLS=true`). Every outbound URL is checked against private, loopback, link-local, and cloud-metadata IP ranges after DNS resolution.

---

## Slash Commands (35)

| Category | Commands |
| --- | --- |
| **Playback & Discovery** | `/play`, `/search`, `/pause`, `/resume`, `/skip`, `/previous`, `/stop`, `/nowplaying`, `/volume`, `/seek`, `/forward`, `/rewind`, `/join`, `/leave`, `/autoplay`, `/lyrics`, `/radio` |
| **Queue Management** | `/queue`, `/shuffle`, `/clear`, `/remove`, `/move`, `/loop`, `/savequeue`, `/loadqueue` |
| **Library** | `/favorite`, `/favorites`, `/history`, `/playlist` (`create`, `add`, `remove`, `view`, `play`, `delete`, `list`) |
| **Config & Utility** | `/247`, `/settings` (`view`, `dj-role`, `volume`, `max-queue`, `repeat`, `autoplay`, `247`, `announcement-channel`, `delete-old-player`, `restrict-channels`, `language`, `appearance`, `reset`), `/help`, `/ping`, `/stats`, `/invite` |

---

## Architecture

```
src/
├── config/          # Zod-validated env config, constants, Pino logger
├── types/           # Domain, database DTO, and command/context interfaces
├── utils/           # Time/progress bars, URL classifiers, SSRF guard, errors, cooldowns, pagination, permissions
├── database/        # Prisma client singleton, enum mappers, repositories + GuildSettings TTL cache
├── audio/           # Provider interfaces, safe FFmpeg PCM pipeline, @discordjs/voice connection manager
├── providers/       # yt-dlp, Spotify Web API, YouTube Data API v3, Direct HTTP, Radio Browser, LRCLIB/Genius, Autoplay
├── music/           # Pure MusicQueue state machine, GuildPlayer session controller, MusicManager registry
├── embeds/          # Theme palettes, interactive player, queue, search, radio, lyrics, settings, help embeds
├── interactions/    # Typed customIds, command dispatcher, button/select/autocomplete handlers
├── commands/        # 35 modular slash commands organized by music/, library/, utility/
├── events/          # ClientReady (24/7 restore), InteractionCreate, VoiceStateUpdate, GuildDelete
├── deploy-commands.ts
└── index.ts
prisma/
├── schema.prisma
└── migrations/
tests/               # Unit tests via node:test + tsx
```

---

## Prerequisites

- **Node.js** `>= 20.11.0`
- **PostgreSQL** `>= 15`
- **FFmpeg** installed on `PATH`
- **yt-dlp** installed on `PATH` (for YouTube / YouTube Music / SoundCloud extraction)
- A Discord application and bot token from the [Discord Developer Portal](https://discord.com/developers/applications)

### Required Discord Bot Permissions
Use `/invite` once running, or authorize with scopes `bot` and `applications.commands` and permissions:
- View Channels, Send Messages, Embed Links, Read Message History, Use External Emojis, Manage Messages *(optional, for deleting old player messages)*
- Connect, Speak

---

## Quick Start (Local Development)

1. **Clone and install dependencies**
   ```bash
   git clone https://github.com/Primeeex/cadence.git
   cd cadence
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Fill in `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, and `DATABASE_URL` (plus optional `SPOTIFY_CLIENT_ID`/`SPOTIFY_CLIENT_SECRET`, `YOUTUBE_API_KEY`, and `GENIUS_API_KEY`).

3. **Generate Prisma client and apply migrations**
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   ```

4. **Register slash commands**
   ```bash
   # Instant guild deployment (set DISCORD_DEV_GUILD_ID in .env)
   npm run deploy:commands

   # Global deployment across all servers (takes up to 1 hour)
   npm run deploy:commands -- --global
   ```

5. **Run the bot**
   ```bash
   npm run dev
   ```

---

## Production Deployment (Docker Compose)

1. Copy `.env.example` to `.env` and populate your Discord token, Client ID, and optional API keys.
2. Start PostgreSQL and Cadence:
   ```bash
   docker compose up -d --build
   ```
   The container automatically runs `prisma migrate deploy` before starting `node dist/index.js`.
3. Register slash commands globally once:
   ```bash
   docker compose exec bot npm run deploy:commands:prod -- --global
   ```
4. View logs:
   ```bash
   docker compose logs -f bot
   ```

---

## VPS Deployment (PM2 / systemd)

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run build
npm run deploy:commands:prod -- --global
npm start
```

Keep `yt-dlp` current on your host so stream extractors remain healthy:
```bash
pip3 install -U yt-dlp
```

---

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Run bot in development with `tsx` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production build (`node dist/index.js`) |
| `npm run lint` | Strict type-check (`tsc --noEmit`) |
| `npm test` | Run deterministic unit tests (`tsx --test tests/*.test.ts`) |
| `npm run deploy:commands` | Register slash commands (dev guild or `--global`) |
| `npm run prisma:generate` | Generate Prisma Client |
| `npm run prisma:validate` | Validate `prisma/schema.prisma` |
| `npm run prisma:migrate` | Apply production database migrations |

---

## Voice Encryption & DAVE Protocol

Cadence includes `@discordjs/voice` v0.19+, `@snazzah/davey` (Discord's mandatory DAVE E2EE protocol), `@noble/ciphers`, `libsodium-wrappers`, and `opusscript` so voice connections work reliably out of the box without requiring native C++ toolchains.

---

## License

Released under the [MIT License](LICENSE) — © 2026 [Primeeex](https://github.com/Primeeex).
