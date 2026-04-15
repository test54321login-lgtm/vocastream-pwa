/* api/history.js — GET/POST/DELETE /api/history */
const { MongoClient, ObjectId } = require('mongodb');
const jwt = require('jsonwebtoken');

let client;
async function getDB() {
  if (!client || !client.topology?.isConnected?.()) {
    client = new MongoClient(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
    await client.connect();
  }
  return client.db('vocastream');
}

async function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); }
      catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function verifyToken(req) {
  const auth  = req.headers['authorization'] || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) throw new Error('No token provided');
  return jwt.verify(token, process.env.JWT_SECRET);
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  let user;
  try {
    user = verifyToken(req);
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  let db;
  try {
    db = await getDB();
  } catch (err) {
    console.error('[History DB]', err.message);
    return res.status(500).json({ error: 'Database connection failed. Check Atlas IP whitelist (set to 0.0.0.0/0).' });
  }

  const col    = db.collection('history');
  const userId = user.id;

  // GET
  if (req.method === 'GET') {
    try {
      const items = await col.find({ userId }).sort({ createdAt: -1 }).limit(100).toArray();
      return res.status(200).json({ items });
    } catch (err) {
      console.error('[History GET]', err.message);
      return res.status(500).json({ error: `Failed to fetch history: ${err.message}` });
    }
  }

  // POST
  if (req.method === 'POST') {
    let body;
    try { body = await parseBody(req); }
    catch { return res.status(400).json({ error: 'Invalid request body' }); }

    const { text, engine, language, voice = '' } = body;
    if (!text || !engine) return res.status(400).json({ error: 'text and engine are required' });

    try {
      await col.createIndex({ userId: 1, createdAt: -1 }).catch(() => {});

      const result = await col.insertOne({
        userId,
        textSnippet: text.slice(0, 200),
        fullText:    text.slice(0, 10000),
        engine:      engine === 'natural' ? 'natural' : 'webspeech',
        language:    language || 'en',
        voice:       voice || '',
        createdAt:   new Date()
      });

      // Rolling 200 items per user
      const count = await col.countDocuments({ userId });
      if (count > 200) {
        const oldest = await col.find({ userId }).sort({ createdAt: 1 }).limit(count - 200).toArray();
        if (oldest.length) await col.deleteMany({ _id: { $in: oldest.map(d => d._id) } });
      }

      return res.status(200).json({ _id: result.insertedId });
    } catch (err) {
      console.error('[History POST]', err.message);
      return res.status(500).json({ error: `Failed to save history: ${err.message}` });
    }
  }

  // DELETE
  if (req.method === 'DELETE') {
    const id = req.query?.id;
    if (!id) return res.status(400).json({ error: 'id is required' });

    let objectId;
    try { objectId = new ObjectId(id); }
    catch { return res.status(400).json({ error: 'Invalid id format' }); }

    try {
      const result = await col.deleteOne({ _id: objectId, userId });
      if (result.deletedCount === 0) return res.status(404).json({ error: 'Item not found' });
      return res.status(200).json({ deleted: true });
    } catch (err) {
      console.error('[History DELETE]', err.message);
      return res.status(500).json({ error: `Failed to delete: ${err.message}` });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
