import express from 'express';
import User from '../models/User.js';
import Property from '../models/Property.js';
import { protect, restrictTo } from '../middleware/auth.js';
import PaymentLog from '../models/PaymentLog.js';
const router = express.Router();




router.get('/payment-logs', protect, restrictTo('admin'), async (req, res) => {
  try {
    const logs = await PaymentLog.find({})
      .populate('customerId', 'name email')
      .populate('partnerId', 'name email')
      .sort({ timestamp: -1 });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/users', protect, restrictTo('admin'), async (req, res) => {
  try {
    const users = await User.find().select('-password');
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/users/:id', protect, restrictTo('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    await user.deleteOne();
    res.json({ message: 'User deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/properties', protect, restrictTo('admin'), async (req, res) => {
  try {
    const properties = await Property.find().populate('owner', 'name');
    res.json(properties);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/properties/:id', protect, restrictTo('admin'), async (req, res) => {
  try {
    const property = await Property.findById(req.params.id);
    if (!property) return res.status(404).json({ message: 'Property not found' });
    await property.deleteOne();
    res.json({ message: 'Property deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});


router.get('/pending-payouts', protect, restrictTo('admin'), async (req, res) => {
  try {
    const pendingPartners = await User.find({
      role: 'partner',
      nationality: { $in: ['pakistan', 'Pakistan', 'PK'] },
      payoutStatus: 'pending'
    })
      .select('name email nationality payoutDetails payoutStatus createdAt')
      .sort({ createdAt: -1 });

    res.json(pendingPartners);
  } catch (error) {
    console.error('Error fetching pending payouts:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Approve a payout request
router.post('/payout/approve/:userId', protect, restrictTo('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user || user.role !== 'partner') {
      return res.status(404).json({ message: 'Partner not found' });
    }
    if (user.payoutStatus !== 'pending') {
      return res.status(400).json({ message: 'This request is not pending' });
    }

    user.payoutStatus = 'approved';
    await user.save();

    res.json({ message: 'Payout approved successfully', user });
  } catch (error) {
    console.error('Approve payout error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Reject a payout request
router.post('/payout/reject/:userId', protect, restrictTo('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user || user.role !== 'partner') {
      return res.status(404).json({ message: 'Partner not found' });
    }
    if (user.payoutStatus !== 'pending') {
      return res.status(400).json({ message: 'This request is not pending' });
    }

    user.payoutStatus = 'rejected';
    user.payoutDetails = null; // Optional: clear details on reject
    await user.save();

    res.json({ message: 'Payout rejected. Partner can resubmit.' });
  } catch (error) {
    console.error('Reject payout error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;