import express from 'express';
import { protect, restrictTo } from '../middleware/auth.js';
import User from '../models/User.js';
import Property from '../models/Property.js';
import Booking from '../models/Booking.js';

const router = express.Router();

// 1. ONBOARD (STRIPE FOR INTERNATIONAL, PAYFAST FOR PAKISTAN)
router.post('/onboard', protect, restrictTo('partner'), async (req, res) => {
  const stripe = req.app.locals.stripe;
  const user = req.user;

  if (!user) return res.status(401).json({ message: 'Unauthorized' });

  try {
    if (user.stripeAccountId || user.payfastAccountId) {
      return res.json({ message: 'Already connected' });
    }

    if (user.nationality === 'pakistan' || user.nationality === 'PK') {
      // PAYFAST ONBOARDING (MANUAL - SIMULATED)
      return res.status(400).json({ 
        message: 'PayFast onboarding requires manual document submission. Please use /api/payfast/onboard.' 
      });
    } else {
      // STRIPE FOR INTERNATIONAL
      const country = user.nationality ? user.nationality.toUpperCase() : 'US';
      const serviceAgreement = country === 'US' ? 'full' : 'recipient';

      const account = await stripe.accounts.create({
        type: 'express',
        country: country,
        email: user.email,
        capabilities: { transfers: { requested: true } },
        tos_acceptance: {
          service_agreement: serviceAgreement,
          date: Math.floor(Date.now() / 1000), // Current timestamp
          ip: req.ip || '127.0.0.1', // User's IP
        },
      });

      const accountLink = await stripe.accountLinks.create({
        account: account.id,
        refresh_url: 'http://localhost:5173/partner',
        return_url: 'http://localhost:5173/partner?onboarded=true',
        type: 'account_onboarding',
      });

      user.stripeAccountId = account.id;
      await user.save();

      res.json({ url: accountLink.url });
    }
  } catch (error) {
    console.error('ONBOARD ERROR:', error.message);
    res.status(500).json({ message: error.message });
  }
});

// 2. PAYMENT INTENT (ONLY FOR STRIPE)
router.post('/create-payment-intent', protect, async (req, res) => {
  const stripe = req.app.locals.stripe;
  const COMMISSION_RATE = req.app.locals.STRIPE_COMMISSION_RATE;

  try {
    const { propertyId, duration } = req.body;
    const customer = req.user;

    const property = await Property.findById(propertyId).populate('owner');
    if (!property) return res.status(404).json({ message: 'Property not found' });

    if (property.country === 'pakistan') {
      return res.status(400).json({ message: 'Use PayFast for Pakistani properties' });
    }

    const partner = property.owner;
    if (!partner.stripeAccountId) {
      return res.status(400).json({ message: 'Partner not connected to Stripe' });
    }

    const amount = Math.round(property.price * duration * 100);
    const commission = Math.round(amount * COMMISSION_RATE);

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: 'pkr',
      payment_method_types: ['card'],
      application_fee_amount: commission,
      transfer_data: { destination: partner.stripeAccountId },
    });

    res.json({ clientSecret: paymentIntent.client_secret });
  } catch (error) {
    console.error('Payment error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

// 3. WEBHOOK (ONLY FOR STRIPE)
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const stripe = req.app.locals.stripe;
  const sig = req.headers['stripe-signature'];

  try {
    const event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );

    if (event.type === 'payment_intent.succeeded') {
      const pi = event.data.object;
      await Booking.findOneAndUpdate(
        { paymentIntentId: pi.id },
        { status: 'approved', updatedAt: Date.now() }
      );
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Webhook error:', err.message);
    res.status(400).send(`Webhook Error: ${err.message}`);
  }
});

export default router;

// import express from 'express';
// import { protect, restrictTo } from '../middleware/auth.js';
// import User from '../models/User.js';
// import Property from '../models/Property.js';
// import Booking from '../models/Booking.js';

// const router = express.Router();

// // 1. ONBOARD (STRIPE FOR INTERNATIONAL, PAYFAST FOR PAKISTAN)
// router.post('/onboard', protect, restrictTo('partner'), async (req, res) => {
//   const stripe = req.app.locals.stripe; // Updated
//   const user = req.user;

//   if (!user) return res.status(401).json({ message: 'Unauthorized' });

//   try {
//     if (user.stripeAccountId || user.payfastAccountId) {
//       return res.json({ message: 'Already connected' });
//     }

//     if (user.nationality === 'pakistan' || user.nationality === 'PK') {
//       // PAYFAST ONBOARDING (MANUAL - SIMULATED)
//       return res.status(400).json({ 
//         message: 'PayFast onboarding requires manual document submission. Please use /api/payfast/onboard.' 
//       });
//     } else {
//       // STRIPE FOR INTERNATIONAL
//       const account = await stripe.accounts.create({
//         type: 'express',
//         country: user.nationality.toUpperCase() || 'US',
//         email: user.email,
//         capabilities: { transfers: { requested: true } },
//         tos_acceptance: { service_agreement: 'recipient' },
//       });

//       const accountLink = await stripe.accountLinks.create({
//         account: account.id,
//         refresh_url: 'http://localhost:5173/partner',
//         return_url: 'http://localhost:5173/partner?onboarded=true',
//         type: 'account_onboarding',
//       });

//       user.stripeAccountId = account.id;
//       await user.save();

//       res.json({ url: accountLink.url });
//     }
//   } catch (error) {
//     console.error('ONBOARD ERROR:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // 2. PAYMENT INTENT (ONLY FOR STRIPE)
// router.post('/create-payment-intent', protect, async (req, res) => {
//   const stripe = req.app.locals.stripe; // Updated
//   const COMMISSION_RATE = req.app.locals.STRIPE_COMMISSION_RATE; // Updated

//   try {
//     const { propertyId, duration } = req.body;
//     const customer = req.user;

//     const property = await Property.findById(propertyId).populate('owner');
//     if (!property) return res.status(404).json({ message: 'Property not found' });

//     if (property.country === 'pakistan') {
//       return res.status(400).json({ message: 'Use PayFast for Pakistani properties' });
//     }

//     const partner = property.owner;
//     if (!partner.stripeAccountId) {
//       return res.status(400).json({ message: 'Partner not connected to Stripe' });
//     }

//     const amount = Math.round(property.price * duration * 100);
//     const commission = Math.round(amount * COMMISSION_RATE);

//     const paymentIntent = await stripe.paymentIntents.create({
//       amount,
//       currency: 'pkr',
//       payment_method_types: ['card'],
//       application_fee_amount: commission,
//       transfer_data: { destination: partner.stripeAccountId },
//     });

//     res.json({ clientSecret: paymentIntent.client_secret });
//   } catch (error) {
//     console.error('Payment error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// // 3. WEBHOOK (ONLY FOR STRIPE)
// router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
//   const stripe = req.app.locals.stripe; // Updated
//   const sig = req.headers['stripe-signature'];

//   try {
//     const event = stripe.webhooks.constructEvent(
//       req.body,
//       sig,
//       process.env.STRIPE_WEBHOOK_SECRET
//     );

//     if (event.type === 'payment_intent.succeeded') {
//       const pi = event.data.object;
//       await Booking.findOneAndUpdate(
//         { paymentIntentId: pi.id },
//         { status: 'approved', updatedAt: Date.now() }
//       );
//     }

//     res.json({ received: true });
//   } catch (err) {
//     console.error('Webhook error:', err.message);
//     res.status(400).send(`Webhook Error: ${err.message}`);
//   }
// });

// export default router;


// // // routes/stripe.js
// // import express from 'express';
// // import { protect, restrictTo } from '../middleware/auth.js';
// // import User from '../models/User.js';
// // import Property from '../models/Property.js';
// // import Booking from '../models/Booking.js';

// // const router = express.Router();

// // // 1. ONBOARD (PAKISTAN)
// // router.post('/onboard', protect, restrictTo('partner'), async (req, res) => {
// //   const stripe = req.app.locals.stripe;
// //   const user = req.user;

// //   if (!user) return res.status(401).json({ message: 'Unauthorized' });

// //   try {
// //     if (user.stripeAccountId) {
// //       return res.json({ message: 'Already connected' });
// //     }

// //     const account = await stripe.accounts.create({
// //       type: 'express',
// //       country: 'PK',
// //       email: user.email,
// //       capabilities: {
// //         transfers: { requested: true },
// //       },
// //       tos_acceptance: {
// //         service_agreement: 'recipient', // REQUIRED FOR PK
// //       },
// //     });

// //     const accountLink = await stripe.accountLinks.create({
// //       account: account.id,
// //       refresh_url: 'http://localhost:5173/partner',
// //       return_url: 'http://localhost:5173/partner?onboarded=true',
// //       type: 'account_onboarding',
// //     });

// //     user.stripeAccountId = account.id;
// //     await user.save();

// //     res.json({ url: accountLink.url });
// //   } catch (error) {
// //     console.error('STRIPE ONBOARD ERROR:', error.message);
// //     res.status(500).json({ message: error.message });
// //   }
// // });

// // // 2. PAYMENT INTENT
// // router.post('/create-payment-intent', protect, async (req, res) => {
// //   const stripe = req.app.locals.stripe;
// //   const COMMISSION_RATE = req.app.locals.COMMISSION_RATE;

// //   try {
// //     const { propertyId, duration } = req.body;
// //     const customer = req.user;

// //     const property = await Property.findById(propertyId).populate('owner');
// //     if (!property) return res.status(404).json({ message: 'Property not found' });

// //     const partner = property.owner;
// //     if (!partner.stripeAccountId) {
// //       return res.status(400).json({ message: 'Partner not connected to Stripe' });
// //     }

// //     const amount = Math.round(property.price * duration * 100);
// //     const commission = Math.round(amount * COMMISSION_RATE);

// //     const paymentIntent = await stripe.paymentIntents.create({
// //       amount,
// //       currency: 'pkr',
// //       payment_method_types: ['card'],
// //       application_fee_amount: commission,
// //       transfer_data: {
// //         destination: partner.stripeAccountId,
// //       },
// //     });

// //     res.json({ clientSecret: paymentIntent.client_secret });
// //   } catch (error) {
// //     console.error('Payment error:', error.message);
// //     res.status(500).json({ message: error.message });
// //   }
// // });

// // // 3. WEBHOOK
// // router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
// //   const stripe = req.app.locals.stripe;
// //   const sig = req.headers['stripe-signature'];

// //   try {
// //     const event = stripe.webhooks.constructEvent(
// //       req.body,
// //       sig,
// //       process.env.STRIPE_WEBHOOK_SECRET
// //     );

// //     if (event.type === 'payment_intent.succeeded') {
// //       const pi = event.data.object;
// //       await Booking.findOneAndUpdate(
// //         { paymentIntentId: pi.id },
// //         { status: 'approved', updatedAt: Date.now() }
// //       );
// //     }

// //     res.json({ received: true });
// //   } catch (err) {
// //     console.error('Webhook error:', err.message);
// //     res.status(400).send(`Webhook Error: ${err.message}`);
// //   }
// // });

// // export default router;