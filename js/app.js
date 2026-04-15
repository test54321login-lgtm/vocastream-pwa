/* js/app.js — Main Application Controller */
import { initRouter, registerRoute, navigate, currentRoute } from './router.js';
import { login, register, clearSession, isAuthenticated, getUser } from './auth.js';
import {
  speak, stopTTS, togglePlayPause, setEngine, setCallbacks,
  getVoices, getIsPlaying, getIsPaused, getEngine, getChunkInfo
} from './tts.js';
import { parseFile, parseFolder, fetchURL, formatFileSize, fileIcon } from './parsers.js';
import { recognizeImage, prewarmOCR } from './ocr.js';
import { saveHistory, renderHistory } from './history.js';
import {
  showToast, showLoading, hideLoading,
  initWaveform, waveformPlay, waveformPause, waveformStop,
  initParticles, setPlayBtnState, setPlaybackStatus,
  initDropzone
} from './ui.js';

// ── Bootstrap ──────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(console.warn);
  }

  // Background particles
  initParticles('bg-canvas');

  // Setup router
  registerRoute('/auth',    showAuthPage);
  registerRoute('/login',   showAuthPage);
  registerRoute('/app',     showApp);
  registerRoute('/studio',  showApp);
  registerRoute('/history', showHistoryView);
  registerRoute('*',        () => {
    if (isAuthenticated()) navigate('/app');
    else navigate('/auth');
  });

  // Init all event listeners
  initAuthListeners();
  initNavListeners();
  initEngineListeners();
  initTabListeners();
  initFileListeners();
  initControlListeners();
  initPlaybackListeners();
  initOfflineListener();

  // TTS engine callbacks
  setCallbacks({
    onPlay:     onTTSPlay,
    onPause:    onTTSPause,
    onEnd:      onTTSEnd,
    onProgress: onTTSProgress
  });

  // Waveform
  initWaveform('waveform');

  // Start router
  initRouter();
});

// ═══════════════════════════════════════════════════════════════════════════
// PAGE ROUTING
// ═══════════════════════════════════════════════════════════════════════════
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id)?.classList.add('active');
}

function showView(id) {
  document.querySelectorAll('#page-main .main-content').forEach(v => v.style.display = 'none');
  const el = document.getElementById(id);
  if (el) el.style.display = 'block';
}

function showAuthPage() {
  if (isAuthenticated()) { navigate('/app'); return; }
  showPage('page-auth');
}

function showApp() {
  if (!isAuthenticated()) { navigate('/auth'); return; }
  showPage('page-main');
  showView('view-studio');
  updateNavLinks('/app');
  updateUserDisplay();
  loadVoices();
  // Pre-warm OCR engine silently in background (non-blocking)
  // This downloads Tesseract English model now so first OCR use is instant
  setTimeout(() => prewarmOCR(), 2000);
}

function showHistoryView() {
  if (!isAuthenticated()) { navigate('/auth'); return; }
  showPage('page-main');
  showView('view-history');
  updateNavLinks('/history');
  updateUserDisplay();
  renderHistory(
    document.getElementById('history-list'),
    (text, engine, language, voice) => {
      navigate('/app');
      setTimeout(() => replayItem(text, engine, language, voice), 300);
    }
  );
}

function updateNavLinks(active) {
  document.querySelectorAll('.nav-link[data-route]').forEach(a => {
    a.classList.toggle('active', a.dataset.route === active);
  });
}

function updateUserDisplay() {
  const user = getUser();
  const emailEl = document.getElementById('user-email-display');
  if (emailEl && user) emailEl.textContent = user.email;
}

// ═══════════════════════════════════════════════════════════════════════════
// AUTH EVENTS
// ═══════════════════════════════════════════════════════════════════════════
function initAuthListeners() {
  // Tab switching
  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`${tab.dataset.tab}-form`)?.classList.add('active');
    });
  });

  // Login
  document.getElementById('login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn   = document.getElementById('login-btn');
    const email = document.getElementById('login-email').value.trim();
    const pass  = document.getElementById('login-password').value;

    btn.classList.add('loading'); btn.disabled = true;
    try {
      await login(email, pass);
      navigate('/app');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.classList.remove('loading'); btn.disabled = false;
    }
  });

  // Register
  document.getElementById('register-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn     = document.getElementById('register-btn');
    const email   = document.getElementById('reg-email').value.trim();
    const pass    = document.getElementById('reg-password').value;
    const confirm = document.getElementById('reg-confirm').value;

    if (pass !== confirm) { showToast('Passwords do not match.', 'error'); return; }
    if (pass.length < 8)  { showToast('Password must be at least 8 characters.', 'error'); return; }

    btn.classList.add('loading'); btn.disabled = true;
    try {
      await register(email, pass);
      navigate('/app');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.classList.remove('loading'); btn.disabled = false;
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// NAVIGATION
// ═══════════════════════════════════════════════════════════════════════════
function initNavListeners() {
  document.getElementById('logout-btn')?.addEventListener('click', () => {
    stopTTS();
    clearSession();
    navigate('/auth');
    showToast('Signed out successfully.', 'success');
  });

  document.querySelectorAll('.nav-link[data-route]').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(a.dataset.route === '/app' ? '/app' : '/' + a.dataset.route.replace('/', ''));
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// ENGINE TOGGLE
// ═══════════════════════════════════════════════════════════════════════════
function initEngineListeners() {
  document.querySelectorAll('.engine-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.engine-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const engine = btn.dataset.engine;
      setEngine(engine);

      // Show/hide controls based on engine
      const isWeb = engine === 'webspeech';
      document.getElementById('voice-control').style.display  = isWeb ? '' : 'none';
      document.getElementById('lang-control').style.display   = isWeb ? 'none' : '';
      document.getElementById('pitch-control').style.display  = isWeb ? '' : 'none';

      // Offline notice for natural engine
      const notice = document.getElementById('natural-offline-notice');
      if (notice) {
        notice.classList.toggle('show', !isWeb && !navigator.onLine);
      }

      stopTTS();
      setPlayBtnState('idle');
      setPlaybackStatus('Idle');
      waveformStop();
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// INPUT TABS
// ═══════════════════════════════════════════════════════════════════════════
function initTabListeners() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`)?.classList.add('active');
    });
  });

  // Char count on textarea
  const textarea = document.getElementById('main-text');
  const charCount = document.getElementById('char-count');
  textarea?.addEventListener('input', () => {
    if (charCount) charCount.textContent = textarea.value.length.toLocaleString();
    togglePlayButton();
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// FILE HANDLERS
// ═══════════════════════════════════════════════════════════════════════════
function initFileListeners() {
  // ── Single file ──
  const fileInput = document.getElementById('file-input');
  fileInput?.addEventListener('change', () => handleSingleFile(fileInput.files[0]));
  initDropzone(document.getElementById('file-dropzone'), (files) => handleSingleFile(files[0]));

  // ── Folder ──
  const folderInput = document.getElementById('folder-input');
  folderInput?.addEventListener('change', () => handleFolder(folderInput.files));
  initDropzone(document.getElementById('folder-dropzone'), (files) => handleFolder(files));

  // ── OCR ──
  const ocrInput = document.getElementById('ocr-input');
  ocrInput?.addEventListener('change', () => handleOCR(ocrInput.files[0]));
  initDropzone(document.getElementById('ocr-dropzone'), (files) => handleOCR(files[0]));

  // ── URL ──
  document.getElementById('url-fetch-btn')?.addEventListener('click', handleURLFetch);
  document.getElementById('url-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleURLFetch();
  });

  // Watch extracted textareas for play-button enable
  ['file-extracted-text', 'folder-extracted-text', 'ocr-text', 'url-extracted-text'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', togglePlayButton);
  });
}

async function handleSingleFile(file) {
  if (!file) return;
  const preview = document.getElementById('file-preview');
  const wrap    = document.getElementById('file-extracted-wrap');
  const output  = document.getElementById('file-extracted-text');

  preview.innerHTML = renderFileItem(file, 'loading');
  showLoading(`Parsing ${file.name}...`);

  try {
    const text = await parseFile(file);
    preview.innerHTML = renderFileItem(file, 'done');
    output.value = text;
    wrap.style.display = 'block';
    togglePlayButton();
    showToast(`Extracted ${text.length.toLocaleString()} characters from ${file.name}`, 'success');
  } catch (err) {
    preview.innerHTML = renderFileItem(file, 'error');
    showToast(err.message, 'error');
  } finally {
    hideLoading();
  }
}

async function handleFolder(files) {
  if (!files?.length) return;
  const listEl  = document.getElementById('folder-file-list');
  const wrap    = document.getElementById('folder-extracted-wrap');
  const output  = document.getElementById('folder-extracted-text');

  const supported = Array.from(files).filter(f =>
    ['pdf','docx','doc','txt'].includes(f.name.split('.').pop().toLowerCase())
  );

  if (!supported.length) {
    showToast('No supported files found (PDF, DOCX, TXT)', 'error'); return;
  }

  // Show initial list
  listEl.innerHTML = supported.map(f => renderFileItem(f, 'loading')).join('');

  const allTexts = [];
  const results = await parseFolder(files, ({ file, index, status }) => {
    // Update individual file status
    const items = listEl.querySelectorAll('.file-item');
    if (items[index]) {
      items[index].querySelector('.file-status').textContent =
        status === 'done' ? '✅ Done' : status === 'error' ? '❌ Error' : '⏳ Processing...';
      items[index].querySelector('.file-status').className = `file-status ${status}`;
    }
  });

  const combined = results
    .filter(r => r.status === 'done' && r.text)
    .map(r => `=== ${r.file} ===\n${r.text}`)
    .join('\n\n');

  if (combined) {
    output.value = combined;
    wrap.style.display = 'block';
    togglePlayButton();
    const doneCount = results.filter(r => r.status === 'done').length;
    showToast(`Parsed ${doneCount}/${supported.length} files successfully`, 'success');
  } else {
    showToast('No text could be extracted from the folder.', 'error');
  }
}

async function handleOCR(file) {
  if (!file) return;
  const preview  = document.getElementById('ocr-preview');
  const progress = document.getElementById('ocr-progress');
  const progFill = document.getElementById('ocr-progress-fill');
  const progText = document.getElementById('ocr-progress-text');
  const wrap     = document.getElementById('ocr-extracted-wrap');
  const output   = document.getElementById('ocr-text');
  const lang     = document.getElementById('ocr-lang-select').value;

  // Show image preview
  preview.src = URL.createObjectURL(file);
  preview.style.display = 'block';
  progress.style.display = 'block';
  wrap.style.display = 'none';

  // Listen for Tesseract progress events
  const progressHandler = (e) => {
    const { status, progress: pct } = e.detail;
    const label = status === 'recognizing text'
      ? `Recognizing text... ${Math.round((pct || 0) * 100)}%`
      : `${status}...`;
    progText.textContent = label;
    progFill.style.width = `${Math.round((pct || 0) * 100)}%`;
  };
  window.addEventListener('ocr-progress', progressHandler);

  try {
    const { text, confidence } = await recognizeImage(file, lang);
    output.value = text;
    wrap.style.display = 'block';
    togglePlayButton();
    showToast(`OCR complete — ${confidence}% confidence`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    progress.style.display = 'none';
    window.removeEventListener('ocr-progress', progressHandler);
  }
}

async function handleURLFetch() {
  const input  = document.getElementById('url-input');
  const btn    = document.getElementById('url-fetch-btn');
  const wrap   = document.getElementById('url-extracted-wrap');
  const output = document.getElementById('url-extracted-text');
  const url    = input?.value.trim();

  if (!url) { showToast('Please enter a URL.', 'info'); return; }

  btn.disabled = true;
  btn.textContent = '⏳ Fetching...';

  try {
    const text = await fetchURL(url);
    if (!text.trim()) throw new Error('No readable text found at this URL.');
    output.value = text;
    wrap.style.display = 'block';
    togglePlayButton();
    showToast(`Fetched ${text.length.toLocaleString()} characters`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Fetch →';
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// PLAYBACK CONTROLS
// ═══════════════════════════════════════════════════════════════════════════
function initControlListeners() {
  document.getElementById('rate-slider')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value).toFixed(1);
    document.getElementById('rate-val').textContent = `${val}x`;
  });

  document.getElementById('pitch-slider')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value).toFixed(1);
    document.getElementById('pitch-val').textContent = val;
  });
}

function initPlaybackListeners() {
  document.getElementById('play-btn')?.addEventListener('click', handlePlayPause);
  document.getElementById('stop-btn')?.addEventListener('click', handleStop);
}

function handlePlayPause() {
  const text = getActiveText();
  if (!text.trim()) { showToast('No text to speak.', 'info'); return; }

  const engine   = getEngine();
  const isPlaying = getIsPlaying();
  const isPaused  = getIsPaused();

  if (!isPlaying && !isPaused) {
    // Fresh start
    setPlayBtnState('loading');
    const options = buildTTSOptions();
    togglePlayPause(text, options);
    // Save to history async (non-blocking)
    saveHistory(text, engine, options.language || 'en', options.voice || '');
  } else {
    togglePlayPause(text);
  }
}

function handleStop() {
  stopTTS();
}

function buildTTSOptions() {
  const engine = getEngine();
  const rate   = parseFloat(document.getElementById('rate-slider')?.value || 1);

  if (engine === 'webspeech') {
    return {
      voice: document.getElementById('voice-select')?.value,
      rate,
      pitch: parseFloat(document.getElementById('pitch-slider')?.value || 1)
    };
  } else {
    return {
      language: document.getElementById('lang-select')?.value || 'en',
      rate
    };
  }
}

function getActiveText() {
  const activeTab = document.querySelector('.tab-btn.active')?.dataset.tab;
  const map = {
    text:   () => document.getElementById('main-text')?.value || '',
    file:   () => document.getElementById('file-extracted-text')?.value || '',
    folder: () => document.getElementById('folder-extracted-text')?.value || '',
    ocr:    () => document.getElementById('ocr-text')?.value || '',
    url:    () => document.getElementById('url-extracted-text')?.value || ''
  };
  return (map[activeTab] || map.text)();
}

function togglePlayButton() {
  const text = getActiveText();
  const playBtn = document.getElementById('play-btn');
  const stopBtn = document.getElementById('stop-btn');
  if (playBtn) playBtn.disabled = !text.trim();
  if (stopBtn) stopBtn.disabled = !text.trim() && !getIsPlaying();
}

// ── TTS callbacks ──────────────────────────────────────────────────────────
function onTTSPlay() {
  setPlayBtnState('playing');
  const { total } = getChunkInfo();
  setPlaybackStatus(total > 1 ? `Part 1 / ${total}` : 'Playing');
  waveformPlay();
  document.getElementById('stop-btn').disabled = false;
}

function onTTSPause() {
  setPlayBtnState('paused');
  setPlaybackStatus('Paused');
  waveformPause();
}

function onTTSEnd() {
  setPlayBtnState('idle');
  setPlaybackStatus('Idle');
  waveformStop();
  togglePlayButton();
}

function onTTSProgress(current, total) {
  // Called on each new chunk — update status bar
  setPlaybackStatus(`Part ${current} / ${total}`);
}

// ── Load Web Speech voices ─────────────────────────────────────────────────
async function loadVoices() {
  const select = document.getElementById('voice-select');
  if (!select) return;

  const voices = await getVoices();
  if (!voices.length) {
    select.innerHTML = '<option value="">No voices available</option>';
    return;
  }

  // Group by language
  const preferred = voices.filter(v =>
    v.lang.startsWith('en') || v.lang.startsWith('hi') ||
    v.lang.startsWith('bn') || v.lang.startsWith('or')
  );
  const others = voices.filter(v => !preferred.includes(v));
  const ordered = [...preferred, ...others];

  select.innerHTML = ordered.map(v =>
    `<option value="${v.name}">${v.name} (${v.lang})${v.default ? ' ★' : ''}</option>`
  ).join('');
}

// ── Replay from history ────────────────────────────────────────────────────
function replayItem(text, engine, language, voice) {
  // Set engine
  const engineBtn = document.querySelector(`.engine-btn[data-engine="${engine}"]`);
  engineBtn?.click();

  // Set language or voice
  if (engine === 'natural') {
    const langSelect = document.getElementById('lang-select');
    if (langSelect) langSelect.value = language;
  } else if (voice) {
    const voiceSelect = document.getElementById('voice-select');
    if (voiceSelect) voiceSelect.value = voice;
  }

  // Put text in textarea
  const textarea = document.getElementById('main-text');
  if (textarea) {
    textarea.value = text;
    document.querySelector('[data-tab="text"]')?.click();
    document.getElementById('char-count').textContent = text.length.toLocaleString();
  }

  togglePlayButton();
}

// ── Offline detection ──────────────────────────────────────────────────────
function initOfflineListener() {
  const badge  = document.getElementById('offline-badge');
  const notice = document.getElementById('natural-offline-notice');

  const update = () => {
    const offline = !navigator.onLine;
    badge?.classList.toggle('show', offline);

    // Show notice only if natural engine is selected and offline
    const isNatural = getEngine() === 'natural';
    notice?.classList.toggle('show', offline && isNatural);
  };

  window.addEventListener('online',  update);
  window.addEventListener('offline', update);
  update();
}

// ── Render file item HTML ──────────────────────────────────────────────────
function renderFileItem(file, status) {
  const icon     = fileIcon(file.name);
  const size     = formatFileSize(file.size);
  const statusText = { done: '✅ Done', loading: '⏳ Processing...', error: '❌ Error' };
  return `
    <div class="file-item">
      <span class="file-icon">${icon}</span>
      <span class="file-name">${file.name}</span>
      <span class="file-size">${size}</span>
      <span class="file-status ${status}">${statusText[status]}</span>
    </div>`;
}
