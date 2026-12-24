# Qubee & Fidel Studio

A full-stack multilingual studio for **Afaan Oromoo (Qubee)**, **Amharic (Ethiopic Fidel አማርኛ)**, **Tigrinya**, **Sidaamu Afoo**, **Wolaytta**, **Afar**, and **English** reading, writing, AI book & drama production, medical curriculum study, audio/video narration, and GitHub-integrated deployment.

Built with **React 19**, **Vite 8**, **Tailwind CSS v4**, **Express** (`server.ts`), **Gemini API** (`@google/genai`), **Firebase** (Auth + Firestore), and **PWA** offline support.

---

## Key Features

- **Studio Home & Quick Jump (`Ctrl+K` / `Cmd+K`)** — Overview dashboard with live library counts, “Continue where you left off” cards, grouped collapsible sidebar navigation, dual light/dark themes, and instant keyboard search across studios, books, documents, and actions.
- **Medical Science Studio & Curriculum Reader** — 25 required curriculum courses across **Medicine**, **Pharmacy**, **Laboratory Science**, **Midwifery**, and **Radiology** with alternative books, unlimited offline PDF uploads (IndexedDB), AI chapter expansion, clinical quick guides, Lab Interpreter, PubMed updates, and dynamic-TOC vector PDF exports (including Master All-Disciplines, Clinical Quick Guides, and Reading Library Directory PDFs).
- **Afaan Oromoo Audio Reader** — Dedicated multi-voice reading experience with synchronized highlighting, speaker profiles, glossary/vocabulary helpers, and shareable reader links (`?share=...`).
- **AI Book Generator & Daily Automatic Book Edition** — Creates full-length books (200+ pages supported) in multiple languages, registers, and formats (`novel-acts`, `epistolary-chronicle`, `griot-oral-epic`, `exemplary-treatise`, `audio-drama-screenplay`, `parallel-bilingual`), plus search-grounded interdisciplinary citations. Includes an automated **Daily Book Generator** that invents a fresh title, premise, setting, cast, and palatable reading format every edition while excluding up to 120 prior titles across server history and your library.
- **Drama Series Studio & Narrator Video Library** — Generates season bibles, episodic scripts, multi-voice narration audio, and exportable series PDFs and videos.
- **Document Intake, Script Editor & Media Studio** — Imports `.docx`, `.pdf`, and text files; edits pronunciation-ready segments with custom lexicon support; generates and transcodes MP3/WAV/MP4/WebM narration media; and manages local/offline exports.
- **Developer Studio & Code/Deploy Studio** — Inspects project files, exports codebase ZIP archives, and connects to GitHub (OAuth / GitHub App) to browse repositories and push updates directly.
- **Cloud Sync (Firebase Auth & Firestore)** — Optional Google Sign-In for backing up projects, generated books, drama series, narrator videos, pronunciation lexicons, resumable daily checkpoints, and public catalog shares. Uses forced HTTP long-polling with a fast REST reachability check so slow or proxied networks fail over cleanly into offline mode.
- **Local & PWA First** — Works offline with IndexedDB/localStorage persistence, service worker caching, installable PWA manifest, and selectable **Low / Std / Max** data & quality modes.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Motion |
| Backend | Node.js, Express (`server.ts`, served via `tsx` in dev) |
| AI | Google Gemini (`@google/genai`) + optional remote Ollama integration |
| Data & Auth | Firebase Auth (Google Sign-In), Cloud Firestore, IndexedDB, `localStorage` |
| Documents & Media | `docx`, `mammoth`, `pdfjs-dist`, `jspdf`, `jszip`, `@breezystack/lamejs`, `mp4-muxer`, `webm-muxer` |
| PWA | `vite-plugin-pwa`, custom service worker & web manifest |

---

## Project Structure

```text
.
├── server.ts                  # Express server, API routes, Vite middleware, daily book engine
├── vite.config.ts             # Vite build, Tailwind, PWA manifest & service worker config
├── firebase-applet-config.json # Client Firebase configuration (generated during setup)
├── firebase-blueprint.json    # Firestore data model blueprint
├── firestore.rules            # Firestore security rules
├── firestore.rules.test.ts    # Security rules test specs
├── public/                    # Static icons and PWA assets
└── src/
    ├── App.tsx                # Application shell, sidebar navigation, cloud/daily sync orchestration
    ├── index.css              # Tailwind v4 imports, fonts, theme variants, focus/scrollbar polish
    ├── components/            # All studio views, readers, command palette, panels & error boundary
    ├── data/                  # Bundled curriculum and reference data
    ├── hooks/                 # Custom React hooks
    ├── types/                 # Shared TypeScript interfaces
    └── utils/                 # Audio/video engines, PDF/DOCX builders, Firebase sync, local storage
```

---

## Getting Started

### Prerequisites

- **Node.js** 20+ recommended
- **npm** (or Bun, lockfile included)

### Installation

```bash
npm install
```

### Environment Variables

Configure environment variables (see `.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | For AI features | Server-side key used by Gemini book, chapter, drama, medical, translation, and TTS endpoints |
| `APP_URL` | For OAuth / links | Hosted application base URL used for OAuth callbacks and share links |
| `OLLAMA_BASE_URL` | Optional | Public HTTPS URL for a remote Ollama instance |
| `GITHUB_CLIENT_ID` | Optional | GitHub OAuth / GitHub App client ID for Code & Deploy Studio |
| `GITHUB_CLIENT_SECRET` | Optional | Matching GitHub client secret for Code & Deploy Studio |

> **Security note:** Never commit API keys, client secrets, or `.env` files. In AI Studio, configure secrets under **Settings → Secrets**.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Express + Vite dev server on port `3000` (`tsx server.ts`) |
| `npm run build` | Builds the production frontend into `dist/` |
| `npm start` | Runs `server.ts` in production mode |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run clean` | Removes build output (`dist`, `server.js`) |

---

## Key Backend API Endpoints

- `GET /api/health` — Server and Gemini/Ollama configuration status
- `GET /api/ai/quota-status` · `POST /api/ai/reset-quota-cache` — Gemini model quota tracking
- `GET /api/ai/daily-book` · `POST /api/ai/daily-book/config` · `POST /api/ai/daily-book/trigger` — Daily auto book scheduler & uniqueness engine
- `GET /api/ai/daily-book/checkpoint` · `POST /api/ai/daily-book/restore` — Daily draft/book restore across restarts
- `POST /api/ai/outline` · `POST /api/ai/chapter` · `POST /api/ai/evidence-ground` · `POST /api/ai/translate` · `POST /api/ai/transform-chapter` — AI writing pipeline
- `POST /api/ai/series/bible` · `POST /api/ai/series/episode` — Drama series generation
- `POST /api/ai/tts` · `POST /api/media/transcode` — Speech synthesis & media transcoding
- `GET /api/medical/pubmed-updates` · `POST /api/medical/interpret-lab` · `POST /api/medical/generate-course-chapter` — Medical studio endpoints
- `GET /api/auth/github/status` · `GET /api/auth/github/url` · `GET /auth/callback` · `POST /api/auth/github/logout` — GitHub OAuth flow
- `GET /api/codebase/tree` · `GET /api/codebase/file` · `GET /api/codebase/export.zip` · `GET /api/deploy/github/repos` · `POST /api/deploy/github/push` — Code explorer & GitHub push

---

## Troubleshooting

- **GitHub OAuth `client_id and/or client_secret passed are incorrect`:** Make sure both `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` come from the **same** GitHub App (or OAuth App), have no extra whitespace/quotes, and match the callback URL shown by `/api/auth/github/status`.
- **Cloud Sync temporarily offline:** If a proxy, VPN, firewall, or mobile network interrupts Firestore or Google Auth, the app continues working locally and automatically re-tests connectivity when your network returns. Check ad-blockers or firewall rules allowing `firestore.googleapis.com` and `identitytoolkit.googleapis.com`.
- **Daily Auto Book repeats:** Daily editions automatically exclude up to 120 prior titles and contexts from both server history and your synced library. Use **Write Bonus Daily Edition** anytime to generate another distinct edition.

---

## Security & Rules

Private user records in Firestore are scoped to the authenticated owner (`users/{userId}/...`). Review `firestore.rules` and `security_spec.md` before sharing deployments broadly, and re-lint rules with ESLint after any schema or rule change.
