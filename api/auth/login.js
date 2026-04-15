/* api/auth/login.js — POST /api/auth/login */
const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');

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

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (!process.env.MONGODB_URI) return res.status(500).json({ error: 'Server misconfiguration: MONGODB_URI not set' });
  if (!process.env.JWT_SECRET)  return res.status(500).json({ error: 'Server misconfiguration: JWT_SECRET not set' });

  let body;
  try { body = await parseBody(req); }
  catch { return res.status(400).json({ error: 'Invalid request body' }); }

  const { email, password } = body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

  try {
    const db   = await getDB();
    const user = await db.collection('users').findOne({ email: email.toLowerCase() });

    // Timing-safe: always run bcrypt even if user not found
    const dummyHash = '$2a$12$dummyhashfortimingsafety000000000000000000000';
    const validPassword = user
      ? await bcrypt.compare(password, user.password)
      : await bcrypt.compare(password, dummyHash).then(() => false);

    if (!user || !validPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const payload = { id: user._id.toString(), email: user.email };
    const token   = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7d' });

    return res.status(200).json({ token, user: payload });

  } catch (err) {
    console.error('[Login Error]', err.name, err.message);

    if (err.name === 'MongoServerSelectionError' || err.name === 'MongoNetworkError') {
      return res.status(500).json({
        error: 'Database connection failed. Check MONGODB_URI in Vercel and make sure Atlas IP whitelist is set to 0.0.0.0/0'
      });
    }
    return res.status(500).json({ error: `Login failed: ${err.message}` });
  }
};
