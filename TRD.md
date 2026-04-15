# VocaStream PWA — Technical Requirements Document
**Version:** 1.0 | **Arch:** Jamstack + Vercel Serverless Functions

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    CLIENT (Browser)                          │
│  HTML + CSS + Vanilla JS (ES Modules)                        │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐   │
│  │ Router   │ │  Auth    │ │  TTS     │ │  Parsers     │   │
│  │ (hash)   │ │  (JWT)   │ │  Engine  │ │  PDF/DOCX    │   │
│  └──────────┘ └──────────┘ └──────────┘ │  OCR/URL     │   │
│                                          └──────────────┘   │
│  Service Worker (offline cache)                              │
└─────────────────────┬───────────────────────────────────────┘
                      │ HTTPS
┌─────────────────────▼───────────────────────────────────────┐
│                 VERCEL EDGE / SERVERLESS                      │
│  /api/auth/register.js   → bcrypt + MongoDB insert           │
│  /api/auth/login.js      → bcrypt compare + JWT sign         │
│  /api/tts/speak.js       → JWT verify + proxy → ngrok        │
│  /api/fetch-url.js       → JWT verify + node-fetch URL       │
│  /api/history.js         → JWT verify + MongoDB CRUD         │
└──────────┬──────────────────────────┬───────────────────────┘
           │                          │
┌──────────▼──────────┐  ┌───────────▼────────────────────────┐
│  MongoDB Atlas       │  │  Kaggle Notebook (ngrok tunnel)     │
│  Collections:        │  │  POST /synthesize                   │
│  - users             │  │  { text, language } → audio bytes   │
│  - history           │  └────────────────────────────────────┘
└─────────────────────┘
```

---

## 2. Project File Structure

```
vocastream/
├── index.html              # SPA shell (all views)
├── manifest.json           # PWA manifest
├── sw.js                   # Service Worker
├── vercel.json             # Vercel routing + headers config
├── package.json            # Serverless deps (mongodb, bcryptjs, jsonwebtoken)
├── .env.example            # Env var template
│
├── css/
│   └── styles.css          # Full glassmorphism + animations
│
├── js/
│   ├── app.js              # Entry point, bootstraps all modules
│   ├── router.js           # Hash-based SPA router
│   ├── auth.js             # Login, register, JWT, guard
│   ├── tts.js              # TTS engine abstraction (both engines)
│   ├── parsers.js          # PDF.js, mammoth.js, TXT, folder batch
│   ├── ocr.js              # Tesseract.js wrapper (Web Worker)
│   ├── history.js          # History API calls + rendering
│   └── ui.js               # Toast, waveform, particles, modals
│
├── api/
│   ├── auth/
│   │   ├── register.js     # POST /api/auth/register
│   │   └── login.js        # POST /api/auth/login
│   ├── tts/
│   │   └── speak.js        # POST /api/tts/speak (ngrok proxy)
│   ├── fetch-url.js        # GET  /api/fetch-url?url=...
│   └── history.js          # GET/POST/DELETE /api/history
│
└── icons/                  # PWA icons (192, 512)
```

---

## 3. Environment Variables

| Variable | Where Used | Description |
|---|---|---|
| `MONGODB_URI` | All `/api/*` | MongoDB Atlas connection string |
| `JWT_SECRET` | auth/login, all protected routes | HMAC secret for JWT sign/verify |
| `NGROK_TTS_URL` | `/api/tts/speak` | Base URL of Kaggle ngrok tunnel |

Set in Vercel Dashboard → Project → Settings → Environment Variables.

---

## 4. API Contract

### POST /api/auth/register
```
Body:  { email, password }
200:   { token, user: { id, email } }
400:   { error: "Email already exists" }
```

### POST /api/auth/login
```
Body:  { email, password }
200:   { token, user: { id, email } }
401:   { error: "Invalid credentials" }
```

### POST /api/tts/speak
```
Headers: Authorization: Bearer <token>
Body:    { text, language }   // language: "en"|"hi"|"bn"|"or"
200:     audio/mpeg stream    // piped from ngrok
```

### GET /api/fetch-url?url=<encoded>
```
Headers: Authorization: Bearer <token>
200:     { text: "extracted readable text" }
```

### GET /api/history
```
Headers: Authorization: Bearer <token>
200:     { items: [ { _id, textSnippet, engine, language, createdAt } ] }
```

### POST /api/history
```
Headers: Authorization: Bearer <token>
Body:    { text, engine, language, voice }
200:     { _id }
```

### DELETE /api/history?id=<id>
```
Headers: Authorization: Bearer <token>
200:     { deleted: true }
```

---

## 5. Client-Side Libraries (CDN)

| Library | Version | Purpose |
|---|---|---|
| Tesseract.js | 4.x | In-browser OCR (Hindi, English, Bengali, Odia) |
| PDF.js | 3.x | PDF text extraction |
| mammoth.js | 1.x | DOCX to plain text |
| axios | 1.x | HTTP client for URL fetch call |

---

## 6. PWA & Service Worker Strategy

| Resource Type | Cache Strategy |
|---|---|
| HTML, CSS, JS, icons | Cache First (versioned cache) |
| CDN libraries | Cache First (stale-while-revalidate) |
| `/api/*` calls | Network First (fallback to cached) |
| Audio blobs | No cache (too large) |

Cache name: `vocastream-v1`
Offline page: shows inline message in existing UI (no separate offline.html)

---

## 7. MongoDB Schema

```javascript
// users collection
{
  _id: ObjectId,
  email: String (unique, indexed),
  password: String (bcrypt hash, 12 rounds),
  createdAt: Date
}

// history collection
{
  _id: ObjectId,
  userId: ObjectId (indexed),
  textSnippet: String (first 200 chars),
  fullText: String,
  engine: "webspeech" | "natural",
  language: "en" | "hi" | "bn" | "or",
  voice: String (voice name for webspeech),
  createdAt: Date
}
```

---

## 8. Security Measures

- Passwords hashed with bcryptjs, 12 salt rounds
- JWT signed with HS256, 7-day expiry
- All protected API routes call `verifyToken()` before any DB access
- CORS restricted to same origin in production
- Content-Security-Policy header set in vercel.json
- ngrok URL never exposed in client response — only used server-side
- MongoDB URI never leaves Vercel serverless environment

---

## 9. Natural Voice Engine Integration

The Kaggle notebook hosts a TTS model (e.g., Coqui TTS or similar) exposed via ngrok.

Expected ngrok API contract (adapt in `/api/tts/speak.js`):
```
POST <NGROK_TTS_URL>/synthesize
Content-Type: application/json
Body: { "text": "...", "language": "hi" }
Response: audio/wav or audio/mpeg binary
```

If the ngrok endpoint returns base64 audio instead of binary, set `NGROK_RESPONSE_TYPE=base64` env var — the proxy handles both.

---

## 10. Non-Blocking JS Patterns Used

| Operation | Pattern |
|---|---|
| OCR | Tesseract.js Web Worker (off main thread) |
| PDF parsing | PDF.js async generator (page by page) |
| File reads | FileReader + Promise wrapper |
| API calls | fetch() + async/await, no blocking |
| TTS playback | Event-driven (utterance events / audio events) |
| Particle canvas | requestAnimationFrame loop |
| Waveform | requestAnimationFrame + AudioContext AnalyserNode |
