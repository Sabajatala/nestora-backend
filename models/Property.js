// backend/models/Property.js
import mongoose from 'mongoose';

const propertySchema = new mongoose.Schema({
  name: { type: String, required: true },
  address: { type: String, required: true },
  city: { type: String, required: true },
  price: { type: Number, required: true },
  description: { type: String, required: true },
  amenities: [String],
  photos: [String],
  videos: [String], // NEW: video URLs
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  listingType: { type: String, enum: ['rent', 'sale'], required: true },
  country: {
    type: String,
    enum: ['usa', 'uk', 'germany', 'pakistan'],
    required: true
  },
}, { timestamps: true });

export default mongoose.model('Property', propertySchema);


// import mongoose from 'mongoose';

// const propertySchema = new mongoose.Schema({
//   name: { type: String, required: true },
//   address: { type: String, required: true },
//   city: { type: String, required: true },
//   price: { type: Number, required: true },
//   description: { type: String, required: true },
//   amenities: [{ type: String }],
//   photos: [{ type: String }],
//   owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
//   listingType: { type: String, enum: ['rent', 'sale'], required: true, default: 'rent' },
// }, { timestamps: true });

// export default mongoose.model('Property', propertySchema);