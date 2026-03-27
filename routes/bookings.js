import express from 'express';
import Booking from '../models/Booking.js';
import Property from '../models/Property.js';
import { protect, restrictTo } from '../middleware/auth.js';
import multer from 'multer';
import path from 'path';
import PaymentLog from '../models/PaymentLog.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'doc-' + uniqueSuffix + path.extname(file.originalname));
  },
});
const upload = multer({ storage });

// CREATE BOOKING + AUTHORIZE PAYMENT (Hold money)
router.post('/', protect, upload.single('documents'), async (req, res) => {
  const stripe = req.app.locals.stripe;
  const commissionRate = req.app.locals.COMMISSION_RATE || 0.1;

  console.log('=== REQUEST DEBUG ===');
  console.log('req.body:', req.body);
  console.log('req.file:', req.file);
  console.log('stripe initialized:', !!stripe);
  console.log('===================');

  try {
    const { propertyId, name, email, startDate, duration } = req.body;

    // Required fields (duration only for rent - checked later)
    if (!propertyId || !name || !email || !startDate) {
      return res.status(400).json({ message: 'All required fields must be filled' });
    }

    const user = req.user;
    const property = await Property.findById(propertyId).populate('owner');
    if (!property) {
      return res.status(404).json({ message: 'Property not found' });
    }

    const partner = property.owner;

    // Determine duration safely
    let durationValue = 1; // Default for sale properties
    if (property.listingType === 'rent') {
      if (!duration || isNaN(duration) || parseInt(duration) <= 0) {
        return res.status(400).json({ message: 'Valid duration (months) is required for rent properties' });
      }
      durationValue = parseInt(duration);
    }
    // For sale: durationValue remains 1

    // Calculate total amount
    const totalAmount = property.price * durationValue;
    const commissionAmount = totalAmount * commissionRate;
    const partnerAmount = totalAmount - commissionAmount;

    console.log('=== PAYMENT CALCULATION ===');
    console.log(`Total Amount: PKR ${totalAmount.toLocaleString()}`);
    console.log(`Commission: PKR ${commissionAmount.toLocaleString()}`);
    console.log(`Partner Amount: PKR ${partnerAmount.toLocaleString()}`);
    console.log(`Listing Type: ${property.listingType}`);
    console.log(`Duration Used: ${durationValue} month(s)`);
    console.log(`Country: ${property.country}`);
    console.log('===================');

    let paymentIntent;

    if (property.country !== 'pakistan') {
      // INTERNATIONAL - Use Stripe Connect (partner has Stripe account)
      if (!partner.stripeAccountId) {
        return res.status(400).json({ message: 'Partner not connected to Stripe' });
      }

      const amount = Math.round(totalAmount * 100);
      const commission = Math.round(amount * commissionRate);

      paymentIntent = await stripe.paymentIntents.create({
        amount,
        currency: 'pkr',
        payment_method_types: ['card'],
        capture_method: 'manual',
        application_fee_amount: commission,
        transfer_data: {
          destination: partner.stripeAccountId,
        },
        metadata: {
          propertyId,
          customerId: user._id.toString(),
          partnerId: partner._id.toString(),
          totalAmount: totalAmount.toString(),
          commissionAmount: commissionAmount.toString(),
          partnerAmount: partnerAmount.toString(),
          listingType: property.listingType,
        },
      });
    } else {
      // PAKISTAN - Full amount to platform (no transfer_data)
      const amount = Math.round(totalAmount * 100);

      paymentIntent = await stripe.paymentIntents.create({
        amount,
        currency: 'pkr',
        payment_method_types: ['card'],
        capture_method: 'manual', // Hold – approve pe capture
        metadata: {
          propertyId,
          customerId: user._id.toString(),
          partnerId: partner._id.toString(),
          totalAmount: totalAmount.toString(),
          commissionAmount: commissionAmount.toString(),
          partnerAmount: partnerAmount.toString(),
          listingType: property.listingType,
        },
      });
    }

    const booking = await Booking.create({
      user: user._id,
      property: propertyId,
      partnerId: partner._id,
      name,
      email,
      documents: req.file ? `/uploads/${req.file.filename}` : undefined,
      startDate: new Date(startDate),
      duration: durationValue,
      paymentMethod: 'stripe',
      paymentIntentId: paymentIntent.id,
      status: 'pending',
    });

    const paymentLog = new PaymentLog({
      bookingId: booking._id,
      customerId: user._id,
      customerName: name,
      customerEmail: email,
      partnerId: partner._id,
      partnerName: partner.name || 'Unknown Partner',
      totalAmount,
      commissionAmount,
      partnerAmount,
      paymentIntentId: paymentIntent.id,
      status: 'authorized',
      payoutStatus: property.country === 'pakistan' ? 'pending' : 'processed',
    });
    await paymentLog.save();

    res.json({
      booking,
      paymentMethod: 'stripe',
      clientSecret: paymentIntent.client_secret,
    });
  } catch (error) {
    console.error('BOOKING ERROR:', error);
    res.status(500).json({ message: `Server error: ${error.message}` });
  }
});

// // CREATE BOOKING + AUTHORIZE PAYMENT (Hold money)
// router.post('/', protect, upload.single('documents'), async (req, res) => {
//   const stripe = req.app.locals.stripe;
//   const commissionRate = req.app.locals.COMMISSION_RATE || 0.1;

//   console.log('=== REQUEST DEBUG ===');
//   console.log('req.body:', req.body);
//   console.log('req.file:', req.file);
//   console.log('stripe initialized:', !!stripe);
//   console.log('===================');

//   try {
//     const { propertyId, name, email, startDate, duration } = req.body;
//     if (!propertyId || !name || !email || !startDate || duration) {
//       return res.status(400).json({ message: 'All fields are required' });
//     }

//     const user = req.user;
//     const property = await Property.findById(propertyId).populate('owner');
//     if (!property) {
//       return res.status(404).json({ message: 'Property not found' });
//     }

//     const partner = property.owner;
//     const totalAmount = property.price * parseInt(duration);
//     const commissionAmount = totalAmount * commissionRate;
//     const partnerAmount = totalAmount - commissionAmount;

//     console.log('=== PAYMENT CALCULATION ===');
//     console.log(`Total Amount: PKR ${totalAmount.toLocaleString()}`);
//     console.log(`Commission: PKR ${commissionAmount.toLocaleString()}`);
//     console.log(`Partner Amount: PKR ${partnerAmount.toLocaleString()}`);
//     console.log('Country:', property.country);
//     console.log('===================');

//     let paymentIntent;

//     if (property.country !== 'pakistan') {
//       // INTERNATIONAL - Use Stripe Connect (partner has Stripe account)
//       if (!partner.stripeAccountId) {
//         return res.status(400).json({ message: 'Partner not connected to Stripe' });
//       }

//       const amount = Math.round(totalAmount * 100);
//       const commission = Math.round(amount * commissionRate);

//       paymentIntent = await stripe.paymentIntents.create({
//         amount,
//         currency: 'pkr',
//         payment_method_types: ['card'],
//         capture_method: 'manual', // Hold – partner approve pe capture
//         application_fee_amount: commission,
//         transfer_data: {
//           destination: partner.stripeAccountId,
//         },
//         metadata: {
//           propertyId,
//           customerId: user._id.toString(),
//           partnerId: partner._id.toString(),
//           totalAmount: totalAmount.toString(),
//           commissionAmount: commissionAmount.toString(),
//           partnerAmount: partnerAmount.toString(),
//         },
//       });
//     } else {
//       // PAKISTAN - Full amount to platform (no transfer_data)
//       const amount = Math.round(totalAmount * 100);

//       paymentIntent = await stripe.paymentIntents.create({
//         amount,
//         currency: 'pkr',
//         payment_method_types: ['card'],
//         capture_method: 'manual', // Hold – approve pe capture
//         metadata: {
//           propertyId,
//           customerId: user._id.toString(),
//           partnerId: partner._id.toString(),
//           totalAmount: totalAmount.toString(),
//           commissionAmount: commissionAmount.toString(),
//           partnerAmount: partnerAmount.toString(),
//         },
//       });
//     }

//     const booking = await Booking.create({
//       user: user._id,
//       property: propertyId,
//       partnerId: partner._id,
//       name,
//       email,
//       documents: req.file ? `/uploads/${req.file.filename}` : undefined,
//       startDate: new Date(startDate),
//       duration: parseInt(duration),
//       paymentMethod: 'stripe',
//       paymentIntentId: paymentIntent.id,
//       status: 'pending',
//     });

//     const paymentLog = new PaymentLog({
//       bookingId: booking._id,
//       customerId: user._id,
//       customerName: name,
//       customerEmail: email,
//       partnerId: partner._id,
//       partnerName: partner.name || 'Unknown Partner',
//       totalAmount,
//       commissionAmount,
//       partnerAmount,
//       paymentIntentId: paymentIntent.id,
//       status: 'authorized',
//       payoutStatus: property.country === 'pakistan' ? 'pending' : 'processed', // International direct transfer
//     });
//     await paymentLog.save();

//     res.json({
//       booking,
//       paymentMethod: 'stripe',
//       clientSecret: paymentIntent.client_secret,
//     });
//   } catch (error) {
//     console.error('BOOKING ERROR:', error);
//     res.status(500).json({ message: `Server error: ${error.message}` });
//   }
// });

// APPROVE BOOKING → CAPTURE PAYMENT
router.patch('/:id/approve', protect, restrictTo('partner'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (booking.partnerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not your booking' });
    }

    const stripe = req.app.locals.stripe;
    await stripe.paymentIntents.capture(booking.paymentIntentId); // Capture now

    booking.status = 'approved';
    await booking.save();

    const paymentLog = await PaymentLog.findOne({ bookingId: booking._id });
    if (paymentLog) {
      paymentLog.status = 'succeeded';
      await paymentLog.save();
    }

    res.json({ message: 'Booking approved and payment captured', booking });
  } catch (error) {
    console.error('Approve error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

// REJECT BOOKING → CANCEL PAYMENT
router.patch('/:id/reject', protect, restrictTo('partner'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (booking.partnerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not your booking' });
    }

    const stripe = req.app.locals.stripe;
    await stripe.paymentIntents.cancel(booking.paymentIntentId); // Cancel hold

    booking.status = 'rejected';
    await booking.save();

    res.json({ message: 'Booking rejected and payment cancelled', booking });
  } catch (error) {
    console.error('Reject error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

// GET MY BOOKINGS (STUDENT)
router.get('/', protect, restrictTo('student'), async (req, res) => {
  try {
    const bookings = await Booking.find({ user: req.user._id })
      .populate('property', 'name address city price images country')
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    console.error('Get my bookings error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

// GET BOOKINGS FOR PARTNER
router.get('/partner', protect, restrictTo('partner'), async (req, res) => {
  try {
    const bookings = await Booking.find({ partnerId: req.user._id })
      .populate('property', 'name address city price country')
      .populate('user', 'name email')
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    console.error('Get partner bookings error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

// GET ALL BOOKINGS (ADMIN)
router.get('/admin', protect, restrictTo('admin'), async (req, res) => {
  try {
    const bookings = await Booking.find({})
      .populate('property', 'name address city price country')
      .populate('user', 'name email')
      .populate('partnerId', 'name email')
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    console.error('Get admin bookings error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

router.delete('/:id', protect, restrictTo('student'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (booking.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only delete your own bookings' });
    }

    if (booking.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending bookings can be deleted' });
    }

    // Cancel the held payment
    const stripe = req.app.locals.stripe;
    if (booking.paymentMethod === 'stripe' && booking.paymentIntentId) {
      await stripe.paymentIntents.cancel(booking.paymentIntentId);
    }

    // Delete booking and payment log
    await PaymentLog.deleteOne({ bookingId: booking._id });
    await booking.deleteOne();

    res.json({ message: 'Booking deleted and payment cancelled successfully' });
  } catch (error) {
    console.error('Delete booking error:', error);
    res.status(500).json({ message: error.message });
  }
});

export default router;




// import express from 'express';
// import Booking from '../models/Booking.js';
// import Property from '../models/Property.js';
// import { protect, restrictTo } from '../middleware/auth.js';
// import multer from 'multer';
// import path from 'path';
// import PaymentLog from '../models/PaymentLog.js';
// import { createHmac } from 'node:crypto'; // ES module import for crypto

// const router = express.Router();

// const storage = multer.diskStorage({
//   destination: (req, file, cb) => {
//     cb(null, 'uploads/');
//   },
//   filename: (req, file, cb) => {
//     const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
//     cb(null, 'doc-' + uniqueSuffix + path.extname(file.originalname));
//   },
// });
// const upload = multer({ storage });

// // CREATE BOOKING + PAYMENT INTENT
// router.post('/', protect, upload.single('documents'), async (req, res) => {
//   const stripe = req.app.locals.stripe;
//   const stripeCommissionRate = req.app.locals.STRIPE_COMMISSION_RATE || 0.1;
//   const payfastCommissionRate = req.app.locals.PAYFAST_COMMISSION_RATE || 0.1;
//   const payfastConfig = req.app.locals.PAYFAST_CONFIG;

//   // Debug: Log initial request data
//   console.log('=== REQUEST DEBUG ===');
//   console.log('req.body:', req.body);
//   console.log('req.file:', req.file);
//   console.log('stripe initialized:', !!stripe);
//   console.log('payfastConfig:', payfastConfig);
//   console.log('===================');

//   try {
//     const { propertyId, name, email, startDate, duration } = req.body;
//     if (!propertyId || !name || !email || !startDate || !duration) {
//       return res.status(400).json({ message: 'All fields are required' });
//     }

//     const user = req.user;
//     const property = await Property.findById(propertyId).populate('owner');
//     if (!property) {
//       console.log('Property not found for ID:', propertyId);
//       return res.status(404).json({ message: 'Property not found' });
//     }

//     const partner = property.owner;
//     const totalAmount = property.price * parseInt(duration); // In PKR
//     const commissionAmount = totalAmount * (property.country === 'pakistan' ? payfastCommissionRate : stripeCommissionRate);
//     const partnerAmount = totalAmount - commissionAmount;

//     // Debug: Log payment calculation
//     console.log('=== PAYMENT CALCULATION ===');
//     console.log(`Total Amount: PKR ${totalAmount.toLocaleString()}`);
//     console.log(`Commission Amount: PKR ${commissionAmount.toLocaleString()}`);
//     console.log(`Partner Amount: PKR ${partnerAmount.toLocaleString()}`);
//     console.log('===================');

//     // LOG TO CONSOLE
//     console.log('=== PAYMENT LOG ===');
//     console.log(`Customer: ${name} (${email})`);
//     console.log(`Total Amount: PKR ${totalAmount.toLocaleString()}`);
//     console.log(`Commission (Website): PKR ${commissionAmount.toLocaleString()}`);
//     console.log(`Partner Amount: PKR ${partnerAmount.toLocaleString()}`);
//     console.log(`Partner: ${partner.name} (${partner.email})`);
//     console.log(`Country: ${property.country}`);
//     console.log('===================');

//     let paymentMethod, clientSecret, paymentIntent;

//     if (property.country === 'pakistan') {
//       // PAYFAST FOR PAKISTAN
//       if (!partner.payfastAccountId || partner.payfastStatus !== 'approved') {
//         console.log('PayFast validation failed:', { payfastAccountId: partner.payfastAccountId, payfastStatus: partner.payfastStatus });
//         return res.status(400).json({ message: 'Partner not approved for PayFast' });
//       }

//       if (!payfastConfig || !payfastConfig.merchantId || !payfastConfig.merchantKey || !payfastConfig.passphrase || !payfastConfig.baseUrl) {
//         console.log('PayFast config missing or incomplete:', payfastConfig);
//         return res.status(500).json({ message: 'PayFast configuration not set' });
//       }

//       const pfOrderId = `ORDER_${Date.now()}`;
//       const payfastParams = {
//         merchant_id: payfastConfig.merchantId,
//         amount: totalAmount.toString(),
//         item_name: property.name,
//         item_description: `Booking for ${property.name}`,
//         return_url: 'http://localhost:5173/payment-success',
//         cancel_url: 'http://localhost:5173/payment-cancelled',
//         notify_url: 'http://localhost:5000/api/payfast/webhook',
//         m_payment_id: pfOrderId, // Optional but recommended
//       };
//       const pfSignature = generatePayFastSignature(payfastParams, payfastConfig.passphrase);

//       paymentMethod = 'payfast';
//       clientSecret = {
//         orderId: pfOrderId,
//         signature: pfSignature,
//         url: `${payfastConfig.baseUrl}/eng/process?${new URLSearchParams({
//           ...payfastParams,
//           merchant_key: payfastConfig.merchantKey,
//           signature: pfSignature,
//         })}`,
//       };
//       console.log('PayFast parameters for signature:', payfastParams);
//       console.log('PayFast passphrase used:', payfastConfig.passphrase);
//       console.log('Signature input string (before hash):', Object.keys(payfastParams)
//         .sort()
//         .filter(key => key !== 'signature')
//         .map(key => `${key}=${encodeURIComponent(payfastParams[key])}`)
//         .join('&') + '&passphrase=' + payfastConfig.passphrase); // Passphrase unencoded
//       console.log('Generated signature:', pfSignature);
//       console.log('PayFast clientSecret generated:', clientSecret);
//     } else {
//       // STRIPE FOR INTERNATIONAL
//       if (!partner.stripeAccountId) {
//         console.log('Stripe account ID missing for partner:', partner._id);
//         return res.status(400).json({ message: 'Partner not connected to Stripe' });
//       }

//       if (!stripe) {
//         console.log('Stripe not initialized');
//         return res.status(500).json({ message: 'Stripe not initialized' });
//       }

//       const amount = Math.round(totalAmount * 100); // In paisa
//       const commission = Math.round(amount * stripeCommissionRate);

//       console.log('Creating Stripe payment intent:', { amount, currency: 'pkr', commission });
//       paymentIntent = await stripe.paymentIntents.create({
//         amount,
//         currency: 'pkr',
//         payment_method_types: ['card'],
//         application_fee_amount: commission,
//         transfer_data: { destination: partner.stripeAccountId },
//         metadata: {
//           propertyId,
//           customerId: user._id.toString(),
//           partnerId: partner._id.toString(),
//           totalAmount: totalAmount.toString(),
//           commissionAmount: commissionAmount.toString(),
//           partnerAmount: partnerAmount.toString(),
//         },
//       });
//       console.log('Stripe payment intent created:', paymentIntent.id);

//       paymentMethod = 'stripe';
//       clientSecret = paymentIntent.client_secret;
//     }

//     const booking = await Booking.create({
//       user: user._id,
//       property: propertyId,
//       partnerId: partner._id,
//       name,
//       email,
//       documents: req.file ? `/uploads/${req.file.filename}` : undefined,
//       startDate: new Date(startDate),
//       duration: parseInt(duration),
//       paymentMethod,
//       paymentIntentId: paymentIntent ? paymentIntent.id : clientSecret.orderId,
//       status: 'pending',
//     });

//     // SAVE PAYMENT LOG TO DB
//     const paymentLog = new PaymentLog({
//       bookingId: booking._id,
//       customerId: user._id,
//       customerName: name,
//       customerEmail: email,
//       partnerId: partner._id,
//       partnerName: partner.name || 'Unknown Partner',
//       totalAmount,
//       commissionAmount,
//       partnerAmount,
//       paymentIntentId: paymentIntent ? paymentIntent.id : clientSecret.orderId,
//       status: 'pending',
//     });
//     await paymentLog.save();

//     res.json({
//       booking,
//       paymentMethod,
//       clientSecret,
//     });
//   } catch (error) {
//     console.error('BOOKING ERROR:', {
//       message: error.message,
//       stack: error.stack,
//       code: error.code,
//       statusCode: error.statusCode,
//     });
//     res.status(500).json({ message: `Server error: ${error.message}` });
//   }
// });

// // GET MY BOOKINGS (STUDENT)
// router.get('/', protect, restrictTo('student'), async (req, res) => {
//   try {
//     const bookings = await Booking.find({ user: req.user._id })
//       .populate('property', 'name address city price images country')
//       .sort({ createdAt: -1 });
//     res.json(bookings);
//   } catch (error) {
//     console.error('Get my bookings error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // GET BOOKINGS FOR PARTNER
// router.get('/partner', protect, restrictTo('partner'), async (req, res) => {
//   try {
//     const bookings = await Booking.find({ partnerId: req.user._id })
//       .populate('property', 'name address city price country')
//       .populate('user', 'name email')
//       .sort({ createdAt: -1 });
//     res.json(bookings);
//   } catch (error) {
//     console.error('Get partner bookings error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // GET ALL BOOKINGS (ADMIN)
// router.get('/admin', protect, restrictTo('admin'), async (req, res) => {
//   try {
//     const bookings = await Booking.find({})
//       .populate('property', 'name address city price country')
//       .populate('user', 'name email')
//       .populate('partnerId', 'name email')
//       .sort({ createdAt: -1 });
//     res.json(bookings);
//   } catch (error) {
//     console.error('Get admin bookings error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // APPROVE BOOKING
// router.patch('/:id/approve', protect, restrictTo('partner'), async (req, res) => {
//   try {
//     const booking = await Booking.findById(req.params.id);
//     if (!booking) return res.status(404).json({ message: 'Booking not found' });

//     if (booking.partnerId.toString() !== req.user._id.toString()) {
//       return res.status(403).json({ message: 'Not your booking' });
//     }

//     booking.status = 'approved';
//     booking.updatedAt = Date.now();
//     await booking.save();

//     res.json({ message: 'Booking approved', booking });
//   } catch (error) {
//     console.error('Approve error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// function generatePayFastSignature(params, passphrase) {
//   const sortedParams = Object.keys(params)
//     .sort()
//     .filter(key => key !== 'signature' && key !== 'merchant_key')
//     .map(key => `${key}=${encodeURIComponent(params[key])}`)
//     .join('&');
//   const signatureString = sortedParams + '&passphrase=' + passphrase; // Passphrase unencoded
//   console.log('Signature input string (before hash):', signatureString);
//   const signature = createHmac('md5', '')
//     .update(signatureString)
//     .digest('hex');
//   console.log('Generated signature:', signature);
//   return signature;
// }

// export default router;

// // import express from 'express';
// // import Booking from '../models/Booking.js';
// // import Property from '../models/Property.js';
// // import { protect, restrictTo } from '../middleware/auth.js';
// // import multer from 'multer';
// // import path from 'path';
// // import PaymentLog from '../models/PaymentLog.js';
// // import { createHmac } from 'node:crypto'; // ES module import for crypto

// // const router = express.Router();

// // const storage = multer.diskStorage({
// //   destination: (req, file, cb) => cb(null, 'uploads/'),
// //   filename: (req, file, cb) => {
// //     const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
// //     cb(null, 'doc-' + uniqueSuffix + path.extname(file.originalname));
// //   },
// // });
// // const upload = multer({ storage });

// // // CREATE BOOKING + PAYMENT INTENT
// // router.post('/', protect, upload.single('documents'), async (req, res) => {
// //   console.log('req.body:', req.body); // DEBUG
// //   console.log('req.file:', req.file);

// //   try {
// //     const { propertyId, name, email, startDate, duration } = req.body;
// //     if (!propertyId || !name || !email || !startDate || !duration) {
// //       return res.status(400).json({ message: 'All fields are required' });
// //     }

// //     const user = req.user;
// //     const property = await Property.findById(propertyId).populate('owner');
// //     if (!property) return res.status(404).json({ message: 'Property not found' });

// //     const partner = property.owner;
// //     const totalAmount = property.price * parseInt(duration);
// //     const commissionAmount = totalAmount * req.app.locals.PAYFAST_COMMISSION_RATE; // Updated
// //     const partnerAmount = totalAmount - commissionAmount;

// //     // LOG TO CONSOLE
// //     console.log('=== PAYMENT LOG ===');
// //     console.log(`Customer: ${name} (${email})`);
// //     console.log(`Total Amount: PKR ${totalAmount.toLocaleString()}`);
// //     console.log(`Commission (Website): PKR ${commissionAmount.toLocaleString()}`);
// //     console.log(`Partner Amount: PKR ${partnerAmount.toLocaleString()}`);
// //     console.log(`Partner: ${partner.name} (${partner.email})`);
// //     console.log(`Country: ${property.country}`);
// //     console.log('===================');

// //     let paymentMethod, clientSecret;

// //     if (property.country === 'pakistan') {
// //       // PAYFAST FOR PAKISTAN
// //       if (!partner.payfastAccountId || partner.payfastStatus !== 'approved') {
// //         return res.status(400).json({ message: 'Partner not approved for PayFast' });
// //       }

// //       const pfOrderId = `ORDER_${Date.now()}`;
// //       const pfSignature = generatePayFastSignature({
// //         m_payment_id: pfOrderId,
// //         pf_amount: totalAmount,
// //         pf_currency: 'ZAR', // PayFast uses ZAR for PKR
// //         pf_return_url: 'http://localhost:5173/payment-success',
// //         pf_cancel_url: 'http://localhost:5173/payment-cancelled',
// //         pf_notify_url: 'http://localhost:5000/api/payfast/webhook',
// //         merchant_id: req.app.locals.PAYFAST_CONFIG.merchantId, // Updated
// //         item_name: property.name,
// //         item_description: `Booking for ${property.name}`,
// //       });

// //       paymentMethod = 'payfast';
// //       clientSecret = {
// //         orderId: pfOrderId,
// //         signature: pfSignature,
// //         url: `${req.app.locals.PAYFAST_CONFIG.baseUrl}/eng/process?${new URLSearchParams({
// //           merchant_id: req.app.locals.PAYFAST_CONFIG.merchantId,
// //           return_url: 'http://localhost:5173/payment-success',
// //           cancel_url: 'http://localhost:5173/payment-cancelled',
// //           notify_url: 'http://localhost:5000/api/payfast/webhook',
// //           name_1: property.name,
// //           amount_1: totalAmount,
// //           signature: pfSignature,
// //         })}`,
// //       };
// //     } else {
// //       // STRIPE FOR INTERNATIONAL
// //       if (!partner.stripeAccountId) {
// //         return res.status(400).json({ message: 'Partner not connected to Stripe' });
// //       }

// //       const amount = Math.round(totalAmount * 100); // In paisa
// //       const commission = Math.round(amount * req.app.locals.STRIPE_COMMISSION_RATE); // Updated

// //       const paymentIntent = await req.app.locals.stripe.paymentIntents.create({
// //         amount,
// //         currency: 'pkr',
// //         payment_method_types: ['card'],
// //         application_fee_amount: commission,
// //         transfer_data: { destination: partner.stripeAccountId },
// //         metadata: {
// //           propertyId,
// //           customerId: user._id.toString(),
// //           partnerId: partner._id.toString(),
// //           totalAmount: totalAmount.toString(),
// //           commissionAmount: commissionAmount.toString(),
// //           partnerAmount: partnerAmount.toString(),
// //         },
// //       });

// //       paymentMethod = 'stripe';
// //       clientSecret = paymentIntent.client_secret;
// //     }

// //     const booking = await Booking.create({
// //       user: user._id,
// //       property: propertyId,
// //       partnerId: partner._id,
// //       name,
// //       email,
// //       documents: req.file ? `/uploads/${req.file.filename}` : undefined,
// //       startDate: new Date(startDate),
// //       duration: parseInt(duration),
// //       paymentMethod,
// //       paymentIntentId: clientSecret.orderId || paymentIntent.id,
// //       status: 'pending',
// //     });

// //     // SAVE PAYMENT LOG TO DB
// //     const paymentLog = new PaymentLog({
// //       bookingId: booking._id,
// //       customerId: user._id,
// //       customerName: name,
// //       customerEmail: email,
// //       partnerId: partner._id,
// //       partnerName: partner.name || 'Unknown Partner',
// //       totalAmount,
// //       commissionAmount,
// //       partnerAmount,
// //       paymentIntentId: clientSecret.orderId || paymentIntent.id,
// //       status: 'pending',
// //     });
// //     await paymentLog.save();

// //     res.json({
// //       booking,
// //       paymentMethod,
// //       clientSecret,
// //     });
// //   } catch (error) {
// //     console.error('BOOKING ERROR:', error.message);
// //     res.status(500).json({ message: error.message });
// //   }
// // });

// // // GET MY BOOKINGS (STUDENT)
// // router.get('/', protect, restrictTo('student'), async (req, res) => {
// //   try {
// //     const bookings = await Booking.find({ user: req.user._id })
// //       .populate('property', 'name address city price images country')
// //       .sort({ createdAt: -1 });
// //     res.json(bookings);
// //   } catch (error) {
// //     console.error('Get my bookings error:', error.message);
// //     res.status(500).json({ message: error.message });
// //   }
// // });

// // // GET BOOKINGS FOR PARTNER
// // router.get('/partner', protect, restrictTo('partner'), async (req, res) => {
// //   try {
// //     const bookings = await Booking.find({ partnerId: req.user._id })
// //       .populate('property', 'name address city price country')
// //       .populate('user', 'name email')
// //       .sort({ createdAt: -1 });
// //     res.json(bookings);
// //   } catch (error) {
// //     console.error('Get partner bookings error:', error.message);
// //     res.status(500).json({ message: error.message });
// //   }
// // });

// // // GET ALL BOOKINGS (ADMIN)
// // router.get('/admin', protect, restrictTo('admin'), async (req, res) => {
// //   try {
// //     const bookings = await Booking.find({})
// //       .populate('property', 'name address city price country')
// //       .populate('user', 'name email')
// //       .populate('partnerId', 'name email')
// //       .sort({ createdAt: -1 });
// //     res.json(bookings);
// //   } catch (error) {
// //     console.error('Get admin bookings error:', error.message);
// //     res.status(500).json({ message: error.message });
// //   }
// // });

// // // APPROVE BOOKING
// // router.patch('/:id/approve', protect, restrictTo('partner'), async (req, res) => {
// //   try {
// //     const booking = await Booking.findById(req.params.id);
// //     if (!booking) return res.status(404).json({ message: 'Booking not found' });

// //     if (booking.partnerId.toString() !== req.user._id.toString()) {
// //       return res.status(403).json({ message: 'Not your booking' });
// //     }

// //     booking.status = 'approved';
// //     booking.updatedAt = Date.now();
// //     await booking.save();

// //     res.json({ message: 'Booking approved', booking });
// //   } catch (error) {
// //     console.error('Approve error:', error.message);
// //     res.status(500).json({ message: error.message });
// //   }
// // });

// // function generatePayFastSignature(params) {
// //   const sortedParams = Object.keys(params)
// //     .sort()
// //     .filter(key => key !== 'signature')
// //     .map(key => `${key}=${params[key]}`)
// //     .join('&');
// //   return createHmac('md5', req.app.locals.PAYFAST_CONFIG.passphrase) // Updated
// //     .update(sortedParams)
// //     .digest('hex');
// // }

// // export default router;

// // routes/bookings.js
// import express from 'express';
// import Booking from '../models/Booking.js';
// import Property from '../models/Property.js';
// import { protect, restrictTo } from '../middleware/auth.js';
// import multer from 'multer';
// import path from 'path';
// import PaymentLog from '../models/PaymentLog.js'; // NEW

// const router = express.Router();

// // MULTER: SAVE FILES WITH UNIQUE NAME
// const storage = multer.diskStorage({
//   destination: (req, file, cb) => cb(null, 'uploads/'),
//   filename: (req, file, cb) => {
//     const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
//     cb(null, 'doc-' + uniqueSuffix + path.extname(file.originalname));
//   },
// });
// const upload = multer({ storage });

// // CREATE BOOKING + PAYMENT INTENT
// router.post('/', protect, upload.single('documents'), async (req, res) => {
//   const stripe = req.app.locals.stripe;
//   const COMMISSION_RATE = req.app.locals.COMMISSION_RATE || 0.1; // Default 10% if not set

//   console.log('req.body:', req.body); // DEBUG
//   console.log('req.file:', req.file);

//   try {
//     const propertyId = req.body.propertyId;
//     const name = req.body.name;
//     const email = req.body.email;
//     const startDate = req.body.startDate;
//     const duration = req.body.duration;

//     if (!propertyId || !name || !email || !startDate || !duration) {
//       return res.status(400).json({ message: 'All fields are required' });
//     }

//     const user = req.user;

//     const property = await Property.findById(propertyId).populate('owner');
//     if (!property) return res.status(404).json({ message: 'Property not found' });

//     const partner = property.owner;
//     if (!partner.stripeAccountId) {
//       return res.status(400).json({ message: 'Partner not connected to Stripe' });
//     }

//     const totalAmount = property.price * duration; // Total PKR
//     const commissionAmount = totalAmount * COMMISSION_RATE; // 10%
//     const partnerAmount = totalAmount - commissionAmount; // 90%

//     // LOG TO CONSOLE
//     console.log('=== PAYMENT LOG ===');
//     console.log(`Customer: ${name} (${email})`);
//     console.log(`Total Amount: PKR ${totalAmount.toLocaleString()}`);
//     console.log(`Commission (Website): PKR ${commissionAmount.toLocaleString()}`);
//     console.log(`Partner Amount: PKR ${partnerAmount.toLocaleString()}`);
//     console.log(`Partner: ${partner.name} (${partner.email})`);
//     console.log('===================');

//     const amount = Math.round(totalAmount * 100); // In paisa
//     const commission = Math.round(commissionAmount * 100);

//     const paymentIntent = await stripe.paymentIntents.create({
//       amount,
//       currency: 'pkr',
//       payment_method_types: ['card'],
//       application_fee_amount: commission,
//       transfer_data: { destination: partner.stripeAccountId },
//       metadata: {
//         propertyId,
//         customerId: user._id.toString(),
//         partnerId: partner._id.toString(),
//         totalAmount: totalAmount.toString(),
//         commissionAmount: commissionAmount.toString(),
//         partnerAmount: partnerAmount.toString(),
//       },
//     });

//     const booking = await Booking.create({
//       user: user._id,
//       property: propertyId,
//       partnerId: partner._id,
//       name,
//       email,
//       documents: req.file ? `/uploads/${req.file.filename}` : undefined,
//       startDate: new Date(startDate),
//       duration: parseInt(duration),
//       paymentIntentId: paymentIntent.id,
//       status: 'pending',
//     });

//     // SAVE PAYMENT LOG TO DB
//     const paymentLog = new PaymentLog({
//       bookingId: booking._id,
//       customerId: user._id,
//       customerName: name,
//       customerEmail: email,
//       partnerId: partner._id,
//       partnerName: partner.name || 'Unknown Partner',
//       totalAmount,
//       commissionAmount,
//       partnerAmount,
//       paymentIntentId: paymentIntent.id,
//       status: 'pending',
//     });
//     await paymentLog.save();

//     res.json({
//       booking,
//       clientSecret: paymentIntent.client_secret,
//     });
//   } catch (error) {
//     console.error('BOOKING ERROR:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // GET MY BOOKINGS (STUDENT)
// router.get('/', protect, restrictTo('student'), async (req, res) => {
//   try {
//     const bookings = await Booking.find({ user: req.user._id })
//       .populate('property', 'name address city price images')
//       .sort({ createdAt: -1 });
//     res.json(bookings);
//   } catch (error) {
//     console.error('Get my bookings error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // GET BOOKINGS FOR PARTNER
// router.get('/partner', protect, restrictTo('partner'), async (req, res) => {
//   try {
//     const bookings = await Booking.find({ partnerId: req.user._id })
//       .populate('property', 'name address city price')
//       .populate('user', 'name email')
//       .sort({ createdAt: -1 });
//     res.json(bookings);
//   } catch (error) {
//     console.error('Get partner bookings error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // GET ALL BOOKINGS (ADMIN)
// router.get('/admin', protect, restrictTo('admin'), async (req, res) => {
//   try {
//     const bookings = await Booking.find({})
//       .populate('property', 'name address city price')
//       .populate('user', 'name email')
//       .populate('partnerId', 'name email')
//       .sort({ createdAt: -1 });
//     res.json(bookings);
//   } catch (error) {
//     console.error('Get admin bookings error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // APPROVE BOOKING
// router.patch('/:id/approve', protect, restrictTo('partner'), async (req, res) => {
//   try {
//     const booking = await Booking.findById(req.params.id);
//     if (!booking) return res.status(404).json({ message: 'Booking not found' });

//     if (booking.partnerId.toString() !== req.user._id.toString()) {
//       return res.status(403).json({ message: 'Not your booking' });
//     }

//     booking.status = 'approved';
//     booking.updatedAt = Date.now();
//     await booking.save();

//     res.json({ message: 'Booking approved', booking });
//   } catch (error) {
//     console.error('Approve error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// export default router;