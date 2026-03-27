// backend/models/PaymentLog.js
import mongoose from 'mongoose';

const paymentLogSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  customerName: { type: String, required: true },
  customerEmail: { type: String, required: true },
  partnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  partnerName: { type: String, required: true },
  totalAmount: { type: Number, required: true }, // In PKR
  commissionAmount: { type: Number, required: true }, // 10%
  partnerAmount: { type: Number, required: true }, // 90%
  paymentIntentId: { type: String, required: true },
  status: { type: String, enum: ['pending', 'succeeded', 'authorized', 'failed'], default: 'pending' },
  payoutStatus: {
    type: String,
    enum: ['pending', 'processed', 'failed'],
    default: 'pending'
  },
  timestamp: { type: Date, default: Date.now },
}, { timestamps: true });

export default mongoose.model('PaymentLog', paymentLogSchema);