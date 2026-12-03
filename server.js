require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const Razorpay = require('razorpay');
const { loadData, saveData } = require('./db');

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_in_production';

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(uploadDir));
app.use(express.static(path.join(__dirname, 'public')));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 120 });
app.use('/api/', apiLimiter);

const razorpay = process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET })
  : null;

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `demo_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/quicktime'];
    cb(null, allowed.includes(file.mimetype));
  }
});

function authMiddleware(requiredRole = null) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (requiredRole && payload.role !== requiredRole) {
        return res.status(403).json({ error: 'Forbidden: insufficient role' });
      }
      req.user = payload;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

// AUTH ROUTES
app.post('/api/auth/signup', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password || password.length < 6) {
    return res.status(400).json({ error: 'Valid name, email, and 6+ char password required' });
  }
  const normalized = email.trim().toLowerCase();
  const data = loadData();
  if (data.users.find((u) => u.email === normalized)) {
    return res.status(409).json({ error: 'Email already registered' });
  }

  const hash = bcrypt.hashSync(password, 12);
  const newUser = {
    id: data.nextIds.users++,
    name: name.trim(),
    email: normalized,
    password_hash: hash,
    role: 'customer',
    created_at: new Date().toISOString()
  };
  data.users.push(newUser);
  saveData(data);

  const safeUser = { id: newUser.id, name: newUser.name, email: newUser.email, role: newUser.role };
  const token = jwt.sign(safeUser, JWT_SECRET, { expiresIn: '7d' });
  res.status(201).json({ token, user: safeUser });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const data = loadData();
  const user = data.users.find((u) => u.email === (email || '').trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
  const token = jwt.sign(safeUser, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: safeUser });
});

// PORTFOLIO ROUTES
app.get('/api/portfolio', (_req, res) => {
  const data = loadData();
  res.json([...data.portfolio_items].reverse());
});

app.post('/api/portfolio', upload.single('media'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Valid image/video file required' });
  const { title, service, category, description, uploadedBy } = req.body;
  const mediaType = req.file.mimetype.startsWith('video/') ? 'video' : 'image';
  const mediaUrl = `/uploads/${req.file.filename}`;
  const data = loadData();
  const item = {
    id: data.nextIds.portfolio++,
    title: title || 'Untitled Demo',
    service: service || 'Video Ads',
    category: category || 'General',
    description: description || '',
    media_type: mediaType,
    media_url: mediaUrl,
    uploaded_by: uploadedBy || 'Client',
    created_at: new Date().toISOString()
  };
  data.portfolio_items.push(item);
  saveData(data);
  res.status(201).json({ id: item.id, mediaUrl, mediaType });
});

app.delete('/api/portfolio/:id', authMiddleware('admin'), (req, res) => {
  const data = loadData();
  const id = Number(req.params.id);
  data.portfolio_items = data.portfolio_items.filter((p) => p.id !== id);
  saveData(data);
  res.json({ deleted: true });
});

// RAZORPAY PAYMENT ROUTES
app.post('/api/payments/create-order', async (req, res) => {
  const { packageName, billingCycle, amountInr, clientName, clientEmail } = req.body;
  if (!razorpay) return res.status(503).json({ error: 'Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env' });
  try {
    const rzpOrder = await razorpay.orders.create({
      amount: Number(amountInr) * 100,
      currency: 'INR',
      receipt: `SE_${Date.now()}`
    });
    const orderCode = 'ORD-' + Math.floor(1000 + Math.random() * 9000);
    const data = loadData();
    data.orders.push({
      id: data.nextIds.orders++,
      order_code: orderCode,
      client_name: clientName,
      client_email: (clientEmail || '').toLowerCase(),
      package_name: packageName,
      billing_cycle: billingCycle,
      amount_inr: Number(amountInr),
      razorpay_order_id: rzpOrder.id,
      razorpay_payment_id: null,
      status: 'Pending',
      progress: 15,
      created_at: new Date().toISOString()
    });
    saveData(data);
    res.json({ keyId: process.env.RAZORPAY_KEY_ID, razorpayOrder: rzpOrder, orderCode });
  } catch (err) {
    res.status(500).json({ error: 'Unable to create Razorpay order' });
  }
});

app.post('/api/payments/verify', (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');
  if (expected !== razorpay_signature) {
    return res.status(400).json({ error: 'Invalid payment signature' });
  }
  const data = loadData();
  const order = data.orders.find((o) => o.razorpay_order_id === razorpay_order_id);
  if (order) {
    order.razorpay_payment_id = razorpay_payment_id;
    order.status = 'In Production';
    order.progress = 25;
    saveData(data);
  }
  res.json({ verified: true, paymentId: razorpay_payment_id });
});

// ORDERS & ADMIN ROUTES
app.get('/api/orders/mine', authMiddleware(), (req, res) => {
  const data = loadData();
  const rows = data.orders.filter((o) => o.client_email === req.user.email).reverse();
  res.json(rows);
});

app.get('/api/admin/orders', authMiddleware('admin'), (_req, res) => {
  const data = loadData();
  res.json([...data.orders].reverse());
});

app.patch('/api/admin/orders/:id', authMiddleware('admin'), (req, res) => {
  const data = loadData();
  const id = Number(req.params.id);
  const order = data.orders.find((o) => o.id === id);
  if (order) {
    order.status = req.body.status || order.status;
    order.progress = req.body.progress ?? order.progress;
    saveData(data);
  }
  res.json({ updated: true });
});

// SUPPORT TICKETS
app.post('/api/tickets', (req, res) => {
  const { name, email, category, service, message } = req.body;
  const ticketCode = 'TKT-' + Math.floor(400 + Math.random() * 600);
  const data = loadData();
  data.support_tickets.push({
    id: data.nextIds.tickets++,
    ticket_code: ticketCode,
    name,
    email,
    category,
    service,
    message,
    status: 'Open',
    created_at: new Date().toISOString()
  });
  saveData(data);
  res.status(201).json({ ticketCode });
});

app.get('/api/admin/tickets', authMiddleware('admin'), (_req, res) => {
  const data = loadData();
  res.json([...data.support_tickets].reverse());
});

app.patch('/api/admin/tickets/:id', authMiddleware('admin'), (req, res) => {
  const data = loadData();
  const id = Number(req.params.id);
  const tkt = data.support_tickets.find((t) => t.id === id);
  if (tkt) {
    tkt.status = req.body.status || 'Resolved';
    saveData(data);
  }
  res.json({ updated: true });
});

app.listen(PORT, () => console.log(`Silent Evolution Studio server running on http://localhost:${PORT}`));
