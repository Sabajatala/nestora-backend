import express from 'express';
import { protect, restrictTo } from '../middleware/auth.js';
import User from '../models/User.js';

const router = express.Router();

// 1. PARTNER SUBMIT PAYOUT DETAILS (Bank or Wallet)
router.post('/onboard', protect, restrictTo('partner'), async (req, res) => {
  const user = req.user;

  if (user.nationality !== 'pakistan' && user.nationality !== 'PK') {
    return res.status(400).json({ message: 'Payout onboarding only for Pakistani partners' });
  }

  try {
    if (user.payoutStatus === 'approved') {
      return res.json({ message: 'Already approved for payouts' });
    }

    const { iban, accountNumber, bankName, walletType, walletNumber } = req.body;

    if ((!iban && !accountNumber && !bankName) && !walletNumber) {
      return res.status(400).json({ message: 'Provide bank details OR wallet number' });
    }

    user.payoutDetails = {
      type: walletNumber ? 'wallet' : 'bank',
      iban: iban || null,
      accountNumber: accountNumber || null,
      bankName: bankName || null,
      walletType: walletType || null,
      walletNumber: walletNumber || null,
    };
    user.payoutStatus = 'pending';
    await user.save();

    res.json({ message: 'Payout details submitted. Waiting for admin approval.', status: 'pending' });
  } catch (error) {
    console.error('PAYOUT ONBOARD ERROR:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// 2. ADMIN APPROVE
router.post('/approve/:userId', protect, restrictTo('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user || user.role !== 'partner') return res.status(404).json({ message: 'Partner not found' });

    if (user.payoutStatus !== 'pending') return res.status(400).json({ message: 'Invalid status' });

    user.payoutStatus = 'approved';
    await user.save();

    res.json({ message: 'Partner payout approved successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// 3. ADMIN REJECT
router.post('/reject/:userId', protect, restrictTo('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user || user.role !== 'partner') return res.status(404).json({ message: 'Partner not found' });

    user.payoutStatus = 'rejected';
    user.payoutDetails = null;
    await user.save();

    res.json({ message: 'Payout rejected. Partner can resubmit.' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;



// import express from 'express';
// import { protect, restrictTo } from '../middleware/auth.js';
// import User from '../models/User.js';
// import Booking from '../models/Booking.js';
// import PaymentLog from '../models/PaymentLog.js';
// import multer from 'multer';
// import path from 'path';
// import { promises as fs } from 'fs';
// import crypto from 'crypto';

// const router = express.Router();

// // MULTER FOR PAYFAST DOCUMENTS
// const storage = multer.diskStorage({
//   destination: async (req, file, cb) => {
//     const dir = 'uploads/payfast/';
//     try {
//       await fs.access(dir);
//     } catch {
//       await fs.mkdir(dir, { recursive: true });
//     }
//     cb(null, dir);
//   },
//   filename: (req, file, cb) => {
//     const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
//     cb(null, 'pf-' + uniqueSuffix + path.extname(file.originalname));
//   },
// });
// const upload = multer({ storage });

// // 1. PAYFAST ONBOARDING (FOR PAKISTAN PARTNERS)
// router.post('/onboard', protect, restrictTo('partner'), upload.array('documents', 3), async (req, res) => {
//   const user = req.user;
//   if (user.nationality !== 'pakistan' && user.nationality !== 'PK') {
//     return res.status(400).json({ message: 'PayFast is for Pakistani partners only' });
//   }

//   try {
//     if (user.payfastStatus === 'approved') {
//       return res.json({ message: 'Already approved' });
//     }

//     if (!req.files || req.files.length === 0) {
//       return res.status(400).json({ message: 'Please upload at least one document' });
//     }

//     const docs = req.files.map(file => `/uploads/payfast/${file.filename}`);
//     user.payfastStatus = 'pending';
//     user.payfastDocs = docs;
//     await user.save();

//     console.log(`PAYFAST ONBOARDING: ${user.email} submitted documents at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}. Admin review needed.`);
//     res.json({ message: 'Documents submitted. Admin will review within 24 hours.', status: 'pending' });
//   } catch (error) {
//     console.error('PAYFAST ONBOARD ERROR:', error.message);
//     res.status(400).json({ message: error.message });
//   }
// });

// // 2. ADMIN APPROVE PAYFAST ONBOARDING
// router.post('/onboard/approve/:userId', protect, restrictTo('admin'), async (req, res) => {
//   try {
//     const user = await User.findById(req.params.userId);
//     if (!user || user.role !== 'partner') {
//       return res.status(404).json({ message: 'Partner not found' });
//     }

//     if (user.payfastStatus !== 'pending') {
//       return res.status(400).json({ message: 'Invalid status' });
//     }

//     user.payfastAccountId = `PF_${Date.now()}_${user._id}`;
//     user.payfastStatus = 'approved';
//     await user.save();

//     console.log(`PAYFAST APPROVED: ${user.email} - Account ID: ${user.payfastAccountId} at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`);
//     res.json({ message: 'Partner approved for PayFast', payfastAccountId: user.payfastAccountId });
//   } catch (error) {
//     console.error('PAYFAST APPROVE ERROR:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // 3. ADMIN DISAPPROVE PAYFAST ONBOARDING
// router.post('/onboard/disapprove/:userId', protect, restrictTo('admin'), async (req, res) => {
//   try {
//     const user = await User.findById(req.params.userId);
//     if (!user || user.role !== 'partner') {
//       return res.status(404).json({ message: 'Partner not found' });
//     }

//     if (user.payfastStatus !== 'pending') {
//       return res.status(400).json({ message: 'Invalid status' });
//     }

//     user.payfastStatus = 'rejected';
//     user.payfastAccountId = null;
//     user.payfastDocs = []; // Clear submitted documents
//     await user.save();

//     console.log(`PAYFAST DISAPPROVED: ${user.email} at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`);
//     res.json({ message: 'PayFast onboarding disapproved. User can resubmit documents.' });
//   } catch (error) {
//     console.error('PAYFAST DISAPPROVE ERROR:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // 4. PAYFAST WEBHOOK
// router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
//   try {
//     const body = req.body;
//     const signature = req.headers['x-payfast-signature'];

//     const sortedBody = Object.keys(body)
//       .sort()
//       .map(key => `${key}=${body[key]}`)
//       .join('&');
//     const calculatedSignature = crypto
//       .createHmac('md5', req.app.locals.PAYFAST_CONFIG.passphrase)
//       .update(sortedBody)
//       .digest('hex');

//     if (signature !== calculatedSignature) {
//       return res.status(400).json({ message: 'Invalid signature' });
//     }

//     if (body.payment_status === 'COMPLETED') {
//       const bookingId = body.m_payment_id;
//       const booking = await Booking.findById(bookingId);
//       if (booking && booking.status === 'pending') {
//         booking.status = 'approved';
//         await booking.save();

//         const paymentLog = await PaymentLog.findOne({ bookingId });
//         if (paymentLog) {
//           paymentLog.status = 'succeeded';
//           await paymentLog.save();
//         }
//       }
//     }

//     res.json({ message: 'OK' });
//   } catch (error) {
//     console.error('PAYFAST WEBHOOK ERROR:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// export default router;


// import express from 'express';
// import { protect, restrictTo } from '../middleware/auth.js';
// import User from '../models/User.js';
// import Booking from '../models/Booking.js';
// import PaymentLog from '../models/PaymentLog.js';
// import multer from 'multer';
// import path from 'path';
// import { promises as fs } from 'fs'; // Use ESM-compatible fs promises
// import crypto from 'crypto';

// const router = express.Router();

// // MULTER FOR PAYFAST DOCUMENTS
// const storage = multer.diskStorage({
//   destination: async (req, file, cb) => {
//     const dir = 'uploads/payfast/';
//     try {
//       await fs.access(dir); // Check if directory exists
//     } catch {
//       await fs.mkdir(dir, { recursive: true }); // Create if it doesn't
//     }
//     cb(null, dir);
//   },
//   filename: (req, file, cb) => {
//     const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
//     cb(null, 'pf-' + uniqueSuffix + path.extname(file.originalname));
//   },
// });
// const upload = multer({ storage });

// // 1. PAYFAST ONBOARDING (FOR PAKISTAN PARTNERS)
// router.post('/onboard', protect, restrictTo('partner'), upload.array('documents', 3), async (req, res) => {
//   const user = req.user;
//   if (user.nationality !== 'pakistan' && user.nationality !== 'PK') {
//     return res.status(400).json({ message: 'PayFast is for Pakistani partners only' });
//   }

//   try {
//     if (user.payfastStatus === 'approved') {
//       return res.json({ message: 'Already approved' });
//     }

//     // Check if files are uploaded
//     if (!req.files || req.files.length === 0) {
//       return res.status(400).json({ message: 'Please upload at least one document' });
//     }

//     // Collect documents
//     const docs = req.files.map(file => `/uploads/payfast/${file.filename}`);

//     // Update user with pending status
//     user.payfastStatus = 'pending';
//     user.payfastDocs = docs;
//     await user.save();

//     console.log(`PAYFAST ONBOARDING: ${user.email} submitted documents at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}. Admin review needed.`);
//     res.json({ message: 'Documents submitted. Admin will review within 24 hours.', status: 'pending' });
//   } catch (error) {
//     console.error('PAYFAST ONBOARD ERROR:', error.message);
//     res.status(400).json({ message: error.message }); // Use 400 for client errors
//   }
// });

// // 2. ADMIN APPROVE PAYFAST ONBOARDING
// router.post('/onboard/approve/:userId', protect, restrictTo('admin'), async (req, res) => {
//   try {
//     const user = await User.findById(req.params.userId);
//     if (!user || user.role !== 'partner') {
//       return res.status(404).json({ message: 'Partner not found' });
//     }

//     if (user.payfastStatus !== 'pending') {
//       return res.status(400).json({ message: 'Invalid status' });
//     }

//     // Generate placeholder PayFast ID
//     user.payfastAccountId = `PF_${Date.now()}_${user._id}`;
//     user.payfastStatus = 'approved';
//     await user.save();

//     console.log(`PAYFAST APPROVED: ${user.email} - Account ID: ${user.payfastAccountId} at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`);
//     res.json({ message: 'Partner approved for PayFast', payfastAccountId: user.payfastAccountId });
//   } catch (error) {
//     console.error('PAYFAST APPROVE ERROR:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // 3. PAYFAST WEBHOOK
// router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
//   try {
//     const body = req.body;
//     const signature = req.headers['x-payfast-signature'];

//     // Verify PayFast signature
//     const sortedBody = Object.keys(body)
//       .sort()
//       .map(key => `${key}=${body[key]}`)
//       .join('&');
//     const calculatedSignature = crypto
//       .createHmac('md5', req.app.locals.PAYFAST_CONFIG.passphrase)
//       .update(sortedBody)
//       .digest('hex');

//     if (signature !== calculatedSignature) {
//       return res.status(400).json({ message: 'Invalid signature' });
//     }

//     if (body.payment_status === 'COMPLETED') {
//       const bookingId = body.m_payment_id;
//       const booking = await Booking.findById(bookingId);
//       if (booking && booking.status === 'pending') {
//         booking.status = 'approved';
//         await booking.save();

//         const paymentLog = await PaymentLog.findOne({ bookingId });
//         if (paymentLog) {
//           paymentLog.status = 'succeeded';
//           await paymentLog.save();
//         }
//       }
//     }

//     res.json({ message: 'OK' });
//   } catch (error) {
//     console.error('PAYFAST WEBHOOK ERROR:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// export default router;