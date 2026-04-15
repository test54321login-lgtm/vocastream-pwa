# VocaStream PWA — Product Requirements Document
**Version:** 1.0 | **Status:** Approved | **Stack:** HTML + CSS + Vanilla JS + Vercel Serverless

---

## 1. Product Overview

VocaStream is a premium, offline-capable Progressive Web App that converts text from multiple sources into natural-sounding speech using two TTS engines. It targets students, accessibility users, and multilingual readers who need flexible, high-quality voice output across Hindi, English, Bengali, and Odia.

---

## 2. User Personas

| Persona | Need |
|---|---|
| Student (Sekhar) | Read PDFs / handwritten notes aloud while studying |
| Accessibility user | Hear web content without strain |
| Multilingual reader | Natural-sounding Hindi/Bengali/Odia TTS beyond robotic voices |

---

## 3. Feature Requirements

### 3.1 Authentication
- FR-01: User can register with email + password
- FR-02: User can log in with email + password
- FR-03: Session persists via JWT stored in localStorage
- FR-04: Protected routes redirect to login if unauthenticated
- FR-05: User can log out (clears JWT + redirects)

### 3.2 TTS Engine Selection
- FR-06: User can toggle between Web Speech API and Natural Voice Engine
- FR-07: Engine preference is persisted per user session

### 3.3 Web Speech API Engine
- FR-08: Lists all browser-available voices with language tags
- FR-09: User can select any available voice
- FR-10: User can control rate (0.5x–2x) and pitch (0–2)
- FR-11: Plays, pauses, resumes, and stops playback

### 3.4 Natural Voice Engine (Kaggle/ngrok)
- FR-12: Supports 4 languages: Hindi (hi), English (en), Bengali (bn), Odia (or)
- FR-13: Sends text + language to Vercel proxy → ngrok → Kaggle
- FR-14: Returns audio blob, plays via HTML Audio element
- FR-15: Shows appropriate offline message when Natural Engine unavailable

### 3.5 Text Input Sources
- FR-16: Direct text area input (paste/type)
- FR-17: Single file upload — PDF (PDF.js), DOCX (mammoth.js), TXT
- FR-18: Folder upload — batch processes all supported files
- FR-19: Handwritten note OCR — image upload → Tesseract.js → text
- FR-20: URL fetch — user provides URL → server fetches → extracts readable text
- FR-21: Extracted text is editable before TTS conversion

### 3.6 Offline Support
- FR-22: Static assets cached via Service Worker (Cache First)
- FR-23: Web Speech API works offline (browser-native)
- FR-24: Natural Voice Engine shows "Requires internet" banner offline
- FR-25: Previously fetched history viewable offline via cached API responses

### 3.7 History
- FR-26: Each TTS session saved to MongoDB (text snippet, engine, language, timestamp)
- FR-27: User can view their TTS history
- FR-28: User can replay a history item (re-synthesize text)
- FR-29: User can delete a history item

### 3.8 UI / UX
- FR-30: Dark glassmorphism theme with premium animated background
- FR-31: Animated waveform visualizer during TTS playback
- FR-32: Toast notifications for errors and success states
- FR-33: Loading states for all async operations
- FR-34: Fully responsive (mobile + desktop)
- FR-35: Installable PWA with home screen icon

---

## 4. Non-Functional Requirements

- NFR-01: All secrets (MongoDB URI, JWT secret, ngrok URL) live in Vercel env vars only
- NFR-02: No secret is ever sent to the client
- NFR-03: API routes validate JWT on every protected request
- NFR-04: OCR and file parsing run in non-blocking async operations
- NFR-05: Time to interactive < 3s on 4G
- NFR-06: Works on Chrome, Edge, Firefox, Safari (iOS/Android)

---

## 5. Out of Scope (v1.0)

- Real-time collaboration
- Audio download/export
- Admin dashboard
- Social login
- Custom voice training
