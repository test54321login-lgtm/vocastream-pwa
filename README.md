# VocaStream PWA 🎙️
**Premium Text-to-Speech Progressive Web App**

Dark glassmorphism UI · Dual TTS engines · Offline support · MongoDB auth · File/OCR/URL input

---

## Tech Stack
- **Frontend:** Pure HTML + CSS + Vanilla JS (ES Modules) — no build step
- **Backend:** Vercel Serverless Functions (Node.js)
- **Database:** MongoDB Atlas (via REST through serverless)
- **Auth:** JWT (bcryptjs + jsonwebtoken)
- **TTS Engine 1:** Web Speech API (browser-native, works offline)
- **TTS Engine 2:** Your Kaggle Natural Voice (ngrok → Vercel proxy)
- **OCR:** Tesseract.js (in-browser, 4 languages)
- **PDF parsing:** PDF.js (CDN)
- **DOCX parsing:** mammoth.js (CDN)

---

## Project Structure
```
vocastream/
├── index.html          # Full SPA — all views rendered here
├── manifest.json       # PWA manifest
├── sw.js               # Service Worker (offline cache)
├── vercel.json         # Routing + security headers
├── package.json        # Serverless function deps
├── .env.example        # Env var template
├── css/styles.css      # Full glassmorphism theme + animations
├── js/
│   ├── app.js          # Main controller — wires everything
│   ├── router.js       # Hash-based SPA router
│   ├── auth.js         # Login/register/JWT client logic
│   ├── tts.js          # TTS abstraction (both engines)
│   ├── parsers.js      # PDF, DOCX, TXT, Folder, URL parsers
│   ├── ocr.js          # Tesseract.js wrapper
│   ├── history.js      # History API + DOM rendering
│   └── ui.js           # Toast, waveform, particles, loading
├── api/
│   ├── auth/
│   │   ├── register.js # POST /api/auth/register
│   │   └── login.js    # POST /api/auth/login
│   ├── tts/
│   │   └── speak.js    # POST /api/tts/speak → ngrok proxy
│   ├── fetch-url.js    # GET  /api/fetch-url (URL content extraction)
│   └── history.js      # GET/POST/DELETE /api/history
└── icons/
    ├── icon-192.png
    └── icon-512.png
```

---

## Setup & Deployment

### 1. MongoDB Atlas
1. Create a free cluster at https://cloud.mongodb.com
2. Create a database user with read/write access
3. Whitelist all IPs: `0.0.0.0/0` (for Vercel serverless)
4. Copy your connection string — it looks like:
   ```
   mongodb+srv://username:password@cluster0.xxxx.mongodb.net/vocastream?retryWrites=true&w=majority
   ```
   > Make sure to include the database name `vocastream` in the URI

### 2. Deploy to Vercel
```bash
# Install Vercel CLI
npm i -g vercel

# Clone / enter project
cd vocastream

# Deploy
vercel

# Follow prompts — it will ask to link a project
```

### 3. Set Environment Variables in Vercel
Go to: **Vercel Dashboard → Your Project → Settings → Environment Variables**

| Variable | Value |
|---|---|
| `MONGODB_URI` | Your MongoDB Atlas connection string |
| `JWT_SECRET` | A long random string (min 32 chars) |
| `NGROK_TTS_URL` | Your Kaggle ngrok URL (e.g. `https://abc123.ngrok-free.app`) |

> To generate a secure JWT secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

### 4. Redeploy after setting env vars
```bash
vercel --prod
```

---

## Kaggle Natural Voice Engine API Contract

Your Kaggle notebook's ngrok endpoint must accept:

```
POST /synthesize
Content-Type: application/json
Body: { "text": "Hello world", "language": "hi" }

Language codes: "en" | "hi" | "bn" | "or"
```

**Response can be either:**
- Binary audio stream with `Content-Type: audio/wav` or `audio/mpeg`
- JSON with base64 audio: `{ "audio": "<base64 string>" }` (also `audio_base64`, `data`, or `result` field names are detected)

The Vercel proxy (`/api/tts/speak.js`) handles both formats automatically.

**Updating the ngrok URL:**
Every time your Kaggle session restarts, update `NGROK_TTS_URL` in Vercel env vars and redeploy:
```bash
vercel env add NGROK_TTS_URL
vercel --prod
```
Or update via Vercel dashboard — changes take effect after next deployment.

---

## Features

### TTS Input Sources
| Source | How it works |
|---|---|
| **Text** | Type or paste directly |
| **File** | PDF.js (PDF), mammoth.js (DOCX), FileReader (TXT) |
| **Folder** | Batch process all files in a directory |
| **OCR** | Tesseract.js — Hindi, English, Bengali, Odia |
| **URL** | Vercel proxy fetches + strips HTML to plain text |

### TTS Engines
| Engine | Languages | Offline |
|---|---|---|
| Web Speech API | All browser voices | ✅ Yes |
| Natural Voice (Kaggle) | en, hi, bn, or | ❌ Requires internet |

### Offline Support
- Static assets (HTML, CSS, JS, icons) → cached via Service Worker
- Web Speech API works fully offline
- History readable offline (cached API response)
- Natural Engine shows "requires internet" notice offline

---

## Local Development
```bash
npm install
vercel dev   # Runs serverless functions locally with env vars from .env.local
```

Create `.env.local`:
```
MONGODB_URI=your_atlas_uri
JWT_SECRET=your_secret
NGROK_TTS_URL=https://your-ngrok.ngrok-free.app
```

---

## Security Notes
- All secrets live only in Vercel env vars — never in client JS
- Every `/api/*` route (except `/api/auth/*`) verifies JWT before processing
- Passwords hashed with bcrypt 12 rounds
- MongoDB URI never touches the browser
- `ngrok-skip-browser-warning` header prevents the ngrok interstitial from breaking the audio stream

---

## MongoDB Collections

### `users`
```json
{ "_id": ObjectId, "email": "...", "password": "<bcrypt>", "createdAt": Date }
```

### `history`
```json
{
  "_id": ObjectId,
  "userId": "...",
  "textSnippet": "First 200 chars...",
  "fullText": "Full text up to 10000 chars",
  "engine": "webspeech | natural",
  "language": "en | hi | bn | or",
  "voice": "Voice name (webspeech only)",
  "createdAt": Date
}
```
