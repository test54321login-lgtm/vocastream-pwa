/* api/fetch-url.js — GET /api/fetch-url?url=<encoded> */
const jwt = require('jsonwebtoken');

function verifyToken(req) {
  const auth  = req.headers['authorization'] || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) throw new Error('No token');
  return jwt.verify(token, process.env.JWT_SECRET);
}

// Strip HTML tags and collapse whitespace into readable text
function htmlToText(html) {
  // Remove scripts, styles, nav, header, footer, aside
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi,   ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi,       ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi,   ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');

  // Convert block elements to newlines
  text = text
    .replace(/<br\s*\/?>/gi,  '\n')
    .replace(/<\/p>/gi,       '\n\n')
    .replace(/<\/h[1-6]>/gi,  '\n\n')
    .replace(/<\/li>/gi,      '\n')
    .replace(/<\/tr>/gi,      '\n')
    .replace(/<\/div>/gi,     '\n')
    .replace(/<\/article>/gi, '\n\n');

  // Strip remaining tags
  text = text.replace(/<[^>]+>/g, '');

  // Decode HTML entities
  text = text
    .replace(/&amp;/g,  '&')
    .replace(/&lt;/g,   '<')
    .replace(/&gt;/g,   '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g,  "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#\d+;/g, (m) => {
      const code = parseInt(m.slice(2, -1));
      return String.fromCharCode(code);
    });

  // Collapse excessive whitespace
  text = text
    .replace(/[ \t]+/g,   ' ')
    .replace(/\n{3,}/g,   '\n\n')
    .trim();

  return text;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Auth guard
  try {
    verifyToken(req);
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const rawUrl = req.query?.url;
  if (!rawUrl) {
    return res.status(400).json({ error: 'Missing url parameter' });
  }

  let targetUrl;
  try {
    targetUrl = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid URL format' });
  }

  // Block private/internal addresses
  const blocked = ['localhost', '127.0.0.1', '0.0.0.0', '::1'];
  if (blocked.includes(targetUrl.hostname) || targetUrl.hostname.endsWith('.local')) {
    return res.status(400).json({ error: 'That URL is not allowed.' });
  }

  if (!['http:', 'https:'].includes(targetUrl.protocol)) {
    return res.status(400).json({ error: 'Only http and https URLs are supported.' });
  }

  const { default: fetch } = await import('node-fetch');

  try {
    const response = await fetch(targetUrl.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; VocaStream/1.0)',
        'Accept':     'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,hi;q=0.8'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      return res.status(400).json({ error: `Page returned HTTP ${response.status}` });
    }

    const contentType = response.headers.get('content-type') || '';

    // Handle plain text
    if (contentType.includes('text/plain')) {
      const text = await response.text();
      return res.status(200).json({ text: text.slice(0, 50000) });
    }

    // Handle HTML
    if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
      const html = await response.text();
      const text = htmlToText(html);
      if (!text || text.length < 50) {
        return res.status(400).json({ error: 'No readable text found on this page.' });
      }
      return res.status(200).json({ text: text.slice(0, 50000) });
    }

    return res.status(400).json({ error: `Cannot extract text from content type: ${contentType}` });

  } catch (err) {
    if (err.name === 'TimeoutError') {
      return res.status(504).json({ error: 'Request timed out. The page took too long to respond.' });
    }
    console.error('[URL Fetch]', err);
    return res.status(500).json({ error: 'Failed to fetch the URL. It may be unreachable.' });
  }
};
