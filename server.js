const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();
app.use(cors());
app.use(express.json());

// MongoDB Connection (Auto-fallback to in-memory store if MongoDB service isn't started)
let dbConnected = false;
mongoose
  .connect('mongodb://127.0.0.1:27017/novacart', { serverSelectionTimeoutMS: 2000 })
  .then(() => {
    dbConnected = true;
    console.log('✅ MongoDB Connected to novacart');
  })
  .catch(() => {
    console.log('⚠️ MongoDB not running locally — using live in-memory API store');
  });

const OrderSchema = new mongoose.Schema({
  orderCode: String,
  customerName: String,
  address: String,
  items: Array,
  totalAmount: Number,
  paymentMethod: String,
  razorpayPaymentId: String,
  trackStageIndex: { type: Number, default: 1 },
  status: { type: String, default: 'Placed' },
  refundInfo: { type: Object, default: null },
  createdAt: { type: Date, default: Date.now }
});
const Order = mongoose.model('Order', OrderSchema);

let memoryOrders = [];

// Health & Connection Status Endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', database: dbConnected ? 'MongoDB' : 'In-Memory Live' });
});

// Get All Orders
app.get('/api/orders', async (req, res) => {
  try {
    if (dbConnected) {
      const list = await Order.find().sort({ createdAt: -1 });
      return res.json(list);
    }
    res.json(memoryOrders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Place New Order (Razorpay / COD)
app.post('/api/orders', async (req, res) => {
  try {
    const payload = {
      orderCode: 'ORD' + Math.floor(100000 + Math.random() * 900000),
      ...req.body,
      trackStageIndex: 1,
      status: 'Placed',
      refundInfo: null,
      createdAt: new Date()
    };
    if (dbConnected) {
      const saved = await Order.create(payload);
      return res.json(saved);
    }
    payload._id = Date.now().toString();
    memoryOrders.unshift(payload);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Advance Live Delivery Distance Checkpoint
app.patch('/api/orders/:id/track', async (req, res) => {
  try {
    const { id } = req.params;
    if (dbConnected) {
      const ord = await Order.findById(id);
      if (!ord) return res.status(404).json({ error: 'Order not found' });
      ord.trackStageIndex = Math.min(3, ord.trackStageIndex + 1);
      if (ord.trackStageIndex === 3) ord.status = 'Delivered';
      await ord.save();
      return res.json(ord);
    }
    memoryOrders = memoryOrders.map((o) => {
      if (o._id !== id) return o;
      const next = Math.min(3, o.trackStageIndex + 1);
      return { ...o, trackStageIndex: next, status: next === 3 ? 'Delivered' : 'Placed' };
    });
    res.json(memoryOrders.find((o) => o._id === id));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Initiate Return & Razorpay Refund
app.post('/api/orders/:id/return', async (req, res) => {
  try {
    const { id } = req.params;
    const { reason, method, account } = req.body;
    const txnId = 'rfnd_' + Math.random().toString(36).substring(2, 10).toUpperCase();

    if (dbConnected) {
      const ord = await Order.findById(id);
      if (!ord) return res.status(404).json({ error: 'Order not found' });
      ord.status = 'Returned — Refund Initiated';
      ord.refundInfo = { reason, method, account, amount: ord.totalAmount, txnId, eta: 'Within 2 Hours' };
      await ord.save();
      return res.json(ord);
    }
    memoryOrders = memoryOrders.map((o) =>
      o._id === id
        ? {
            ...o,
            status: 'Returned — Refund Initiated',
            refundInfo: { reason, method, account, amount: o.totalAmount, txnId, eta: 'Within 2 Hours' }
          }
        : o
    );
    res.json(memoryOrders.find((o) => o._id === id));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = 5000;
app.listen(PORT, () => console.log(`🚀 NovaCart Backend running on http://localhost:${PORT}`));