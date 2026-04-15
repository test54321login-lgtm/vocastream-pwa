/* api/tts/speak.js — POST /api/tts/speak */
const jwt = require('jsonwebtoken');

function verifyToken(req) {
  const auth  = req.headers['authorization'] || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) throw new Error('No token');
  return jwt.verify(token, process.env.JWT_SECRET);
}

async function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve) => {
    let data = '';
    req.on('data', c => { data += c; });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
    });
  });
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST')   return res.status(405).json({ error: 'Method not allowed' });

  // Auth
  try { verifyToken(req); }
  catch { return res.status(401).json({ error: 'Unauthorized' }); }

  // Env check
  const ngrokUrl = process.env.NGROK_TTS_URL;
  if (!ngrokUrl) {
    return res.status(503).json({ error: 'NGROK_TTS_URL not configured in Vercel env vars.' });
  }

  let body;
  try { body = await parseBody(req); }
  catch { return res.status(400).json({ error: 'Invalid request body' }); }

  const { text, language = 'en' } = body;
  if (!text || !text.trim()) return res.status(400).json({ error: 'Text is required' });

  // Map frontend language codes → Kaggle lang names
  const langMap = { en: 'english', hi: 'hindi', bn: 'bengali', or: 'odia' };
  const kaggleLang = langMap[language] || 'english';

  const endpointUrl = ngrokUrl.endsWith('/') ? ngrokUrl.slice(0, -1) : ngrokUrl;

  try {
    // Send as form data — matches Kaggle's request.form.get()
    const formData = new URLSearchParams();
    formData.append('text', text.slice(0, 5000));
    formData.append('lang', kaggleLang);

    const upstream = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type':             'application/x-www-form-urlencoded',
        'X-Internal-Key':           'SELLSHOUT_INTERNAL_SECRET_99',
        'ngrok-skip-browser-warning': '1'
      },
      body: formData.toString(),
      signal: AbortSignal.timeout(55000) // Vercel hobby = 60s max
    });

    if (!upstream.ok) {
      let errMsg = '';
      try { errMsg = await upstream.text(); } catch { errMsg = 'no response body'; }
      console.error('[TTS Proxy] Kaggle error:', upstream.status, errMsg);
      return res.status(502).json({
        error: `Kaggle returned ${upstream.status}: ${errMsg.slice(0, 200)}`
      });
    }

    const contentType = upstream.headers.get('content-type') || '';

    // Handle JSON base64 response
    if (contentType.includes('application/json')) {
      const data = await upstream.json();
      const b64  = data.audio || data.audio_base64 || data.data || data.result;
      if (!b64) return res.status(502).json({ error: 'No audio field in JSON response from Kaggle.' });
      const buf = Buffer.from(b64, 'base64');
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', buf.length);
      return res.status(200).end(buf);
    }

    // Binary WAV stream
    const audioType = contentType.includes('wav') ? 'audio/wav' : 'audio/mpeg';
    res.setHeader('Content-Type', audioType);
    const cl = upstream.headers.get('content-length');
    if (cl) res.setHeader('Content-Length', cl);

    const chunks = [];
    for await (const chunk of upstream.body) chunks.push(chunk);
    return res.status(200).end(Buffer.concat(chunks));

  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return res.status(504).json({
        error: 'Kaggle timed out. Model may still be loading — wait 30s and retry.'
      });
    }
    console.error('[TTS Proxy] fetch error:', err.message);
    return res.status(502).json({ error: `Could not reach Kaggle: ${err.message}` });
  }
};
