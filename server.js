import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Stripe from 'stripe';
import cron from 'node-cron'; // Auto payout ke liye
import PaymentLog from './models/PaymentLog.js';
import User from './models/User.js';

import authRoutes from './routes/auth.js';
import propertyRoutes from './routes/properties.js';
import bookingRoutes from './routes/bookings.js';
import adminRoutes from './routes/admin.js';
import blogs from './routes/blogs.js';
import stripeRoutes from './routes/stripe.js';
import payfastRoutes from './routes/payfast.js'; // Local payout onboarding

import { connectDB } from './config/db.js';     // Wapas add kiya
import initAdmin from './config/initAdmin.js';   // Wapas add kiya

// 1. LOAD .env FIRST
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(process.cwd(), '.env');
console.log('Loading .env from:', envPath);
dotenv.config({ path: envPath });

// 2. STRIPE CONFIG HERE — AFTER .env
if (!process.env.STRIPE_SECRET_KEY) {
  console.error('STRIPE_SECRET_KEY is missing in .env');
  process.exit(1);
}
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: '2023-10-16',
});
const COMMISSION_RATE = parseFloat(process.env.COMMISSION_RATE) || 0.10;
console.log(`Stripe configured with API Version: 2023-10-16 at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`);
console.log(`Commission Rate: ${COMMISSION_RATE * 100}%`);

// PASS TO ROUTES VIA app.locals
const app = express();
app.locals.stripe = stripe;
app.locals.COMMISSION_RATE = COMMISSION_RATE;

app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));

app.use('/api/auth', authRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/blogs', blogs);
app.use('/api/stripe', stripeRoutes);
app.use('/api/payfast', payfastRoutes); // payout onboarding

app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ message: err.message });
});

const startServer = async () => {
  try {
    await connectDB();
    await initAdmin();
    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT} at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`);
      console.log(`Stripe: LOADED`);
      console.log(`Local Payout System: LOADED`);
      console.log(`Daily Auto Payout Cron: ACTIVE`);
    });

    // DAILY AUTO PAYOUT CRON (90% partner ko local bank/wallet)
    cron.schedule('0 0 * * *', async () => {
      console.log(`=== DAILY PAYOUT CRON STARTED at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })} ===`);
      try {
        const pendingLogs = await PaymentLog.find({ status: 'succeeded', payoutStatus: 'pending' });
        console.log(`Found ${pendingLogs.length} pending payouts`);

        for (const log of pendingLogs) {
          const partner = await User.findById(log.partnerId);
          if (partner && partner.payoutStatus === 'approved') {
            const payoutAmount = log.partnerAmount;
            console.log(`Processing payout: PKR ${payoutAmount} to ${partner.email}`);
            console.log(`Payout Details: ${JSON.stringify(partner.payoutDetails)}`);

            // Dummy payout – real API baad mein add kar dena
            log.payoutStatus = 'processed';
            log.payoutTimestamp = new Date();
            await log.save();

            console.log(`Payout SUCCESS for booking ${log.bookingId}`);
          }
        }
        console.log('=== DAILY PAYOUT CRON COMPLETED ===');
      } catch (err) {
        console.error('Payout cron error:', err);
      }
    });
  } catch (error) {
    console.error('Failed to start:', error);
    process.exit(1);
  }
};

startServer();

// Ensure uploads folder exists
import fs from 'fs';
if (!fs.existsSync('uploads')) fs.mkdirSync('uploads');



// import express from 'express';
// import cors from 'cors';
// import dotenv from 'dotenv';
// import path from 'path';
// import { fileURLToPath } from 'url';
// import Stripe from 'stripe';

// import authRoutes from './routes/auth.js';
// import propertyRoutes from './routes/properties.js';
// import bookingRoutes from './routes/bookings.js';
// import adminRoutes from './routes/admin.js';
// import blogs from './routes/blogs.js';
// import stripeRoutes from './routes/stripe.js';
// import payfastRoutes from './routes/payfast.js'; // Added PayFast routes
// import { connectDB } from './config/db.js';
// import initAdmin from './config/initAdmin.js';

// // 1. LOAD .env FIRST
// const __filename = fileURLToPath(import.meta.url);
// const __dirname = path.dirname(__filename);
// const envPath = path.join(process.cwd(), '.env');
// console.log('Loading .env from:', envPath);
// dotenv.config({ path: envPath });

// // 2. STRIPE CONFIG HERE — AFTER .env
// if (!process.env.STRIPE_SECRET_KEY) {
//   console.error('STRIPE_SECRET_KEY is missing in .env');
//   process.exit(1);
// }
// const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
//   apiVersion: '2023-10-16',
// });
// const STRIPE_COMMISSION_RATE = parseFloat(process.env.COMMISSION_RATE) || 0.10;
// console.log(`Stripe configured with API Version: 2023-10-16 at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`);

// // 3. PAYFAST CONFIG HERE — AFTER .env
// // if (!process.env.PAYFAST_MERCHANT_ID || !process.env.PAYFAST_PASS_PHRASE) {
// //   console.error('PAYFAST_MERCHANT_ID or PAYFAST_PASS_PHRASE missing in .env');
// //   process.exit(1);
// // }
// // const PAYFAST_CONFIG = {
// //   merchantId: process.env.PAYFAST_MERCHANT_ID,
// //   passphrase: process.env.PAYFAST_PASS_PHRASE,
// //   merchantKey: process.env.PAYFAST_MERCHANT_KEY,
// //   sandbox: process.env.PAYFAST_SANDBOX === 'true',
// //   baseUrl: process.env.PAYFAST_SANDBOX === 'true' 
// //     ? 'https://sandbox.payfast.co.za' 
// //     : 'https://www.payfast.co.za',
// // };
// // const PAYFAST_COMMISSION_RATE = parseFloat(process.env.COMMISSION_RATE) || 0.10;
// // console.log(`PayFast configured with Sandbox: ${PAYFAST_CONFIG.sandbox} at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`);

// const XPAY_CONFIG = {
//   merchantId: process.env.XPAY_MERCHANT_ID || 'test_merchant_id',
//   apiKey: process.env.XPAY_API_KEY || 'test_api_key',
//   sandbox: process.env.XPAY_SANDBOX === 'true',
//   baseUrl: 'https://api.xpay.postexglobal.com', // will confirm from docs
// };

// // PASS TO ROUTES VIA app.locals
// const app = express();
// app.locals.stripe = stripe;
// app.locals.STRIPE_COMMISSION_RATE = STRIPE_COMMISSION_RATE;
// app.locals.XPAY_CONFIG = XPAY_CONFIG;
// // app.locals.PAYFAST_CONFIG = PAYFAST_CONFIG;
// // app.locals.PAYFAST_COMMISSION_RATE = PAYFAST_COMMISSION_RATE;

// app.use(cors({ origin: 'http://localhost:5173' }));
// app.use(express.json());
// app.use(express.urlencoded({ extended: true }));
// app.use('/uploads', express.static('uploads'));

// app.use('/api/auth', authRoutes);
// app.use('/api/properties', propertyRoutes);
// app.use('/api/bookings', bookingRoutes);
// app.use('/api/admin', adminRoutes);
// app.use('/api/blogs', blogs);
// app.use('/api/stripe', stripeRoutes);
// app.use('/api/payfast', payfastRoutes); 

// app.use((err, req, res, next) => {
//   console.error('Server error:', err);
//   res.status(500).json({ message: err.message });
// });

// const startServer = async () => {
//   try {
//     await connectDB();
//     await initAdmin();
//     const PORT = process.env.PORT || 5000;
//     app.listen(PORT, () => {
//       console.log(`Server running on http://localhost:${PORT} at ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`);
//       console.log(`Stripe: LOADED`);
//       console.log(`PayFast: LOADED`);
//     });
//   } catch (error) {
//     console.error('Failed to start:', error);
//     process.exit(1);
//   }
// };

// startServer();

// // Ensure uploads folder exists
// import fs from 'fs'; // Changed from require to import
// if (!fs.existsSync('uploads')) fs.mkdirSync('uploads');
// if (!fs.existsSync('uploads/payfast')) fs.mkdirSync('uploads/payfast');

// // server.js
// import express from 'express';
// import cors from 'cors';
// import dotenv from 'dotenv';
// import path from 'path';
// import { fileURLToPath } from 'url';
// import Stripe from 'stripe'; // ← Import here

// import authRoutes from './routes/auth.js';
// import propertyRoutes from './routes/properties.js';
// import bookingRoutes from './routes/bookings.js';
// import adminRoutes from './routes/admin.js';
// import blogs from './routes/blogs.js';
// import stripeRoutes from './routes/stripe.js';
// import { connectDB } from './config/db.js';
// import initAdmin from './config/initAdmin.js';





// // 1. LOAD .env FIRST
// const __filename = fileURLToPath(import.meta.url);
// const __dirname = path.dirname(__filename);
// const envPath = path.join(process.cwd(), '.env');
// console.log('Loading .env from:', envPath);
// dotenv.config({ path: envPath });

// // 2. STRIPE CONFIG HERE — AFTER .env
// if (!process.env.STRIPE_SECRET_KEY) {
//   console.error('STRIPE_SECRET_KEY is missing in .env');
//   process.exit(1);
// }

// const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
//   apiVersion: '2023-10-16',
// });
// const COMMISSION_RATE = parseFloat(process.env.COMMISSION_RATE) || 0.10;

// // PASS TO ROUTES VIA app.locals
// const app = express();
// app.locals.stripe = stripe;
// app.locals.COMMISSION_RATE = COMMISSION_RATE;

// app.use(cors({ origin: 'http://localhost:5173' }));
// app.use(express.json());
// app.use(express.urlencoded({ extended: true }));
// app.use('/uploads', express.static('uploads'));

// app.use('/api/auth', authRoutes);
// app.use('/api/properties', propertyRoutes);
// app.use('/api/bookings', bookingRoutes);
// app.use('/api/admin', adminRoutes);
// app.use('/api/blogs', blogs);
// app.use('/api/stripe', stripeRoutes);


// app.use((err, req, res, next) => {
//   console.error('Server error:', err);
//   res.status(500).json({ message: err.message });
// });

// const startServer = async () => {
//   try {
//     await connectDB();
//     await initAdmin();
//     const PORT = process.env.PORT || 5000;
//     app.listen(PORT, () => {
//       console.log(`Server running on http://localhost:${PORT}`);
//       console.log(`Stripe: LOADED`);
//     });
//   } catch (error) {
//     console.error('Failed to start:', error);
//     process.exit(1);
//   }
// };

// startServer();



// // import express from 'express';
// // import cors from 'cors';
// // import dotenv from 'dotenv';
// // import path from 'path';
// // import { fileURLToPath } from 'url';
// // import authRoutes from './routes/auth.js';
// // import propertyRoutes from './routes/properties.js';
// // import bookingRoutes from './routes/bookings.js';
// // import adminRoutes from './routes/admin.js';
// // import blogs from './routes/blogs.js';
// // import { connectDB } from './config/db.js';
// // import initAdmin from './config/initAdmin.js';

// // import stripeRoutes from './routes/stripe.js'; // ADD

// // // Explicitly load .env file
// // const __filename = fileURLToPath(import.meta.url);
// // const __dirname = path.dirname(__filename);
// // dotenv.config({ path: path.join(__dirname, '.env') });

// // // Log environment variables for debugging
// // console.log('Environment variables loaded:');
// // console.log('MONGO_URI:', process.env.MONGO_URI ? 'Set' : 'Missing');
// // console.log('CLOUDINARY_CLOUD_NAME:', process.env.CLOUDINARY_CLOUD_NAME ? 'Set' : 'Missing');
// // console.log('CLOUDINARY_API_KEY:', process.env.CLOUDINARY_API_KEY ? 'Set' : 'Missing');
// // console.log('CLOUDINARY_API_SECRET:', process.env.CLOUDINARY_API_SECRET ? 'Set' : 'Missing');
// // console.log('JWT_SECRET:', process.env.JWT_SECRET ? 'Set' : 'Missing');

// // const app = express();

// // // Middleware
// // app.use(cors({ origin: 'http://localhost:5173' }));
// // app.use(express.json());
// // app.use(express.urlencoded({ extended: true }));
// // app.use('/uploads', express.static('uploads'));

// // // Routes
// // app.use('/api/auth', authRoutes);
// // app.use('/api/properties', propertyRoutes);
// // app.use('/api/bookings', bookingRoutes);
// // app.use('/api/admin', adminRoutes);
// // app.use('/api/blogs', blogs);
// // app.use('/api/stripe', stripeRoutes); // ADD

// // // Error handling middleware
// // app.use((err, req, res, next) => {
// //   console.error('Server error:', err.stack);
// //   res.status(500).json({ message: 'Server error', details: err.message });
// // });

// // // Start server
// // const startServer = async () => {
// //   try {
// //     await connectDB();
// //     await initAdmin();
// //     const PORT = process.env.PORT || 5000;
// //     app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
// //   } catch (error) {
// //     console.error('Failed to start server:', error);
// //     process.exit(1);
// //   }
// // };

// // startServer();




