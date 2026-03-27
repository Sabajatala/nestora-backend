import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['student', 'partner', 'admin'], default: 'student' },
  university: { type: String },
  nationality: { type: String },
  stripeAccountId: { type: String, default: null },

  payoutDetails: {
    type: {
      type: String,
      enum: ['bank', 'wallet'],
    },
    iban: { type: String },
    accountNumber: { type: String },
    bankName: { type: String },
    walletType: { type: String, enum: ['jazzcash', 'easypaisa', null] },
    walletNumber: { type: String },
  },
  payoutStatus: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: null
  },

}, { timestamps: true });

userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

export default mongoose.model('User', userSchema);

// import mongoose from 'mongoose';
// import bcrypt from 'bcryptjs';

// const userSchema = new mongoose.Schema({
//   name: { type: String, required: true },
//   email: { type: String, required: true, unique: true },
//   password: { type: String, required: true },
//   role: { type: String, enum: ['student', 'partner', 'admin'], default: 'student' },
//   university: { type: String },
//   nationality: { type: String },
//   stripeAccountId: { type: String, default: null }, // NEW

// }, { timestamps: true });


// userSchema.methods.matchPassword = async function (enteredPassword) {
//   return await bcrypt.compare(enteredPassword, this.password);
// };

// export default mongoose.model('User', userSchema);