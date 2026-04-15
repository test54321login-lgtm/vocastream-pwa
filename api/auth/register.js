/* api/auth/register.js — POST /api/auth/register */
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

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) return res.status(400).json({ error: 'Invalid email address' });
  if (password.length < 8)    return res.status(400).json({ error: 'Password must be at least 8 characters' });

  try {
    const db    = await getDB();
    const users = db.collection('users');

    const existing = await users.findOne({ email: email.toLowerCase() });
    if (existing) return res.status(400).json({ error: 'An account with this email already exists' });

    const hashed = await bcrypt.hash(password, 12);
    const result = await users.insertOne({
      email:     email.toLowerCase(),
      password:  hashed,
      createdAt: new Date()
    });

    await users.createIndex({ email: 1 }, { unique: true }).catch(() => {});

    const user  = { id: result.insertedId.toString(), email: email.toLowerCase() };
    const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '7d' });

    return res.status(200).json({ token, user });

  } catch (err) {
    console.error('[Register Error]', err.name, err.message);

    if (err.name === 'MongoServerSelectionError' || err.name === 'MongoNetworkError') {
      return res.status(500).json({
        error: 'Database connection failed. Check MONGODB_URI in Vercel and make sure Atlas IP whitelist is set to 0.0.0.0/0'
      });
    }
    if (err.code === 11000) {
      return res.status(400).json({ error: 'An account with this email already exists' });
    }
    return res.status(500).json({ error: `Registration failed: ${err.message}` });
  }
};
