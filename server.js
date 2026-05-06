const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const Database = require('better-sqlite3');
const QRCode = require('qrcode');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const app = express();
const PORT = 3000;

// Ensure directories exist
const dataDir = path.join(__dirname, 'data');
const publicDir = path.join(__dirname, 'public');
const uploadsDir = path.join(publicDir, 'uploads');
const galleryDir = path.join(publicDir, 'gallery');

[dataDir, uploadsDir, galleryDir].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Database setup
const db = new Database(path.join(dataDir, 'eddys.sqlite'));

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    password_hash TEXT NOT NULL,
    referral_code TEXT UNIQUE NOT NULL,
    referred_by TEXT,
    points INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS points_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    type TEXT NOT NULL,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    point_cost INTEGER NOT NULL,
    category TEXT NOT NULL,
    image_path TEXT,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS redemptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    reward_id INTEGER NOT NULL,
    points_spent INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS gallery (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image_path TEXT NOT NULL,
    caption TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Seed default rewards if none exist
const rewardCount = db.prepare('SELECT COUNT(*) as count FROM rewards').get().count;
if (rewardCount === 0) {
  const insertReward = db.prepare('INSERT INTO rewards (name, point_cost, category) VALUES (?, ?, ?)');
  insertReward.run('Domestic Beer', 100, 'drink');
  insertReward.run('Craft IPA', 150, 'drink');
  insertReward.run('Premium Cocktail Mix', 200, 'drink');
  insertReward.run('Wine Glass (house)', 175, 'drink');
  insertReward.run('Bag of Chips', 50, 'snack');
  insertReward.run('Mixed Nuts Pack', 75, 'snack');
  insertReward.run('Granola Bar', 40, 'snack');
  insertReward.run('Energy Drink', 125, 'snack');
  insertReward.run('Hot Dog', 80, 'snack');
  insertReward.run('Pretzels', 60, 'snack');
}

// Middleware
app.use(express.static(publicDir));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: 'eddys-liquor-secret-key-2026',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 } // 7 days
}));

// Auth middleware
function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.redirect('/login');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.userId || req.session.userId !== 1) {
    return res.redirect('/');
  }
  next();
}

// Helper: generate referral code
function generateReferralCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// Helper: record points transaction
function recordPoints(userId, amount, type, description) {
  const stmt = db.prepare('INSERT INTO points_ledger (user_id, amount, type, description) VALUES (?, ?, ?, ?)');
  stmt.run(userId, amount, type, description);
  db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run(amount, userId);
}

// ============ ROUTES ============

// Home
app.get('/', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Auth pages
app.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  res.sendFile(path.join(publicDir, 'login.html'));
});

app.get('/signup', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  res.sendFile(path.join(publicDir, 'signup.html'));
});

// Login
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  
  req.session.userId = user.id;
  res.json({ success: true, redirect: '/dashboard' });
});

// Signup
app.post('/api/signup', (req, res) => {
  const { name, email, phone, password, referral_code } = req.body;
  
  try {
    const password_hash = bcrypt.hashSync(password, 10);
    const code = generateReferralCode();
    
    // Handle referral
    let referredBy = null;
    if (referral_code) {
      const referrer = db.prepare('SELECT id FROM users WHERE referral_code = ?').get(referral_code.toUpperCase());
      if (referrer) referredBy = referrer.id;
    }
    
    const stmt = db.prepare('INSERT INTO users (name, email, phone, password_hash, referral_code, referred_by) VALUES (?, ?, ?, ?, ?, ?)');
    const result = stmt.run(name, email, phone || '', password_hash, code, referredBy);
    
    // If referred, give bonus points to referrer
    if (referredBy) {
      recordPoints(referredBy, 50, 'referral_bonus', 'Friend signup bonus');
    }
    
    // Auto-login
    req.session.userId = result.lastInsertRow;
    res.json({ success: true, redirect: '/dashboard' });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      res.status(400).json({ error: 'Email already registered' });
    } else {
      res.status(500).json({ error: 'Something went wrong' });
    }
  }
});

// Logout
app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

// Dashboard
app.get('/dashboard', requireAuth, (req, res) => {
  res.sendFile(path.join(publicDir, 'dashboard.html'));
});

// API: Get user data
app.get('/api/user', requireAuth, (req, res) => {
  const user = db.prepare('SELECT id, name, email, phone, referral_code, points, created_at FROM users WHERE id = ?').get(req.session.userId);
  res.json(user);
});

// API: Get points history
app.get('/api/points-history', requireAuth, (req, res) => {
  const history = db.prepare('SELECT * FROM points_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').all(req.session.userId);
  res.json(history);
});

// Earn points
app.get('/earn', requireAuth, (req, res) => {
  res.sendFile(path.join(publicDir, 'earn.html'));
});

// API: Earn points (purchase amount entered)
app.post('/api/earn', requireAuth, (req, res) => {
  const { amount } = req.body;
  const dollars = parseFloat(amount);
  
  if (isNaN(dollars) || dollars <= 0) {
    return res.status(400).json({ error: 'Invalid amount' });
  }
  
  const points = Math.floor(dollars);
  recordPoints(req.session.userId, points, 'purchase', `Purchase: $${dollars}`);
  res.json({ success: true, points_earned: points, new_balance: db.prepare('SELECT points FROM users WHERE id = ?').get(req.session.userId).points });
});

// API: Get QR code for user
app.get('/api/my-qr', requireAuth, (req, res) => {
  const user = db.prepare('SELECT referral_code FROM users WHERE id = ?').get(req.session.userId);
  const qrData = JSON.stringify({ code: user.referral_code, store: 'EddysLiquor' });
  
  QRCode.toDataURL(qrData, { width: 300, margin: 2 }, (err, url) => {
    if (err) return res.status(500).json({ error: 'Failed to generate QR' });
    res.json({ qr: url, code: user.referral_code });
  });
});

// Rewards catalog
app.get('/rewards', requireAuth, (req, res) => {
  res.sendFile(path.join(publicDir, 'rewards.html'));
});

// API: Get rewards
app.get('/api/rewards', requireAuth, (req, res) => {
  const rewards = db.prepare('SELECT * FROM rewards WHERE active = 1 ORDER BY point_cost ASC').all();
  res.json(rewards);
});

// API: Redeem reward
app.post('/api/redeem', requireAuth, (req, res) => {
  const { reward_id } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  const reward = db.prepare('SELECT * FROM rewards WHERE id = ? AND active = 1').get(reward_id);
  
  if (!reward) return res.status(404).json({ error: 'Reward not found' });
  if (user.points < reward.point_cost) return res.status(400).json({ error: 'Not enough points' });
  
  // Deduct points
  db.prepare('UPDATE users SET points = points - ? WHERE id = ?').run(reward.point_cost, req.session.userId);
  db.prepare('INSERT INTO redemptions (user_id, reward_id, points_spent) VALUES (?, ?, ?)').run(req.session.userId, reward_id, reward.point_cost);
  recordPoints(req.session.userId, -reward.point_cost, 'redeem', `Redeemed: ${reward.name}`);
  
  res.json({ success: true, new_balance: db.prepare('SELECT points FROM users WHERE id = ?').get(req.session.userId).points });
});

// Gallery
app.get('/gallery', requireAuth, (req, res) => {
  res.sendFile(path.join(publicDir, 'gallery.html'));
});

// API: Get gallery photos
app.get('/api/gallery', (req, res) => {
  const photos = db.prepare('SELECT * FROM gallery ORDER BY created_at DESC').all();
  res.json(photos);
});

// Admin
app.get('/admin', requireAuth, (req, res) => {
  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(req.session.userId);
  // For now, allow first user as admin
  if (req.session.userId === 1) {
    res.sendFile(path.join(publicDir, 'admin.html'));
  } else {
    res.redirect('/dashboard');
  }
});

// API: Admin - Get all customers
app.get('/api/admin/customers', requireAuth, (req, res) => {
  if (req.session.userId !== 1) return res.status(403).send();
  const customers = db.prepare('SELECT id, name, email, phone, referral_code, points, created_at FROM users ORDER BY created_at DESC').all();
  res.json(customers);
});

// API: Admin - Get all rewards
app.get('/api/admin/rewards', requireAuth, (req, res) => {
  if (req.session.userId !== 1) return res.status(403).send();
  const rewards = db.prepare('SELECT * FROM rewards ORDER BY category, point_cost').all();
  res.json(rewards);
});

// API: Admin - Add reward
app.post('/api/admin/rewards', requireAuth, (req, res) => {
  if (req.session.userId !== 1) return res.status(403).send();
  const { name, point_cost, category } = req.body;
  db.prepare('INSERT INTO rewards (name, point_cost, category) VALUES (?, ?, ?)').run(name, point_cost, category);
  res.json({ success: true });
});

// API: Admin - Update reward
app.put('/api/admin/rewards/:id', requireAuth, (req, res) => {
  if (req.session.userId !== 1) return res.status(403).send();
  const { name, point_cost, category, active } = req.body;
  db.prepare('UPDATE rewards SET name = ?, point_cost = ?, category = ?, active = ? WHERE id = ?').run(name, point_cost, category, active ? 1 : 0, req.params.id);
  res.json({ success: true });
});

// API: Admin - Get redemptions
app.get('/api/admin/redemptions', requireAuth, (req, res) => {
  if (req.session.userId !== 1) return res.status(403).send();
  const redemptions = db.prepare(`
    SELECT r.*, u.name as user_name, rw.name as reward_name 
    FROM redemptions r 
    JOIN users u ON r.user_id = u.id 
    JOIN rewards rw ON r.reward_id = rw.id 
    ORDER BY r.created_at DESC
  `).all();
  res.json(redemptions);
});

// File upload config
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, galleryDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `gallery-${Date.now()}${ext}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// API: Admin - Upload gallery photo
app.post('/api/admin/gallery', requireAuth, upload.single('photo'), (req, res) => {
  if (req.session.userId !== 1) return res.status(403).send();
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  
  const caption = req.body.caption || '';
  db.prepare('INSERT INTO gallery (image_path, caption) VALUES (?, ?)').run('/gallery/' + req.file.filename, caption);
  res.json({ success: true });
});

app.listen(PORT, () => {
  console.log(`\n🍺 Eddy's Liquor Rewards`);
  console.log(`   Local: http://localhost:${PORT}`);
  console.log(`   Admin: http://localhost:${PORT}/admin\n`);
});