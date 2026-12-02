import mongoose from 'mongoose';

const donationSchema = new mongoose.Schema({
  txnid: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  email: { type: String },
  phone: { type: String },
  amount: { type: Number, required: true },
  cause: { type: String, required: true },
  status: { 
    type: String, 
    enum: ['pending', 'success', 'failed'], 
    default: 'pending' 
  },
  easebuzzResponse: { type: mongoose.Schema.Types.Mixed }, // flexible to store anything payment gateway returns
}, { timestamps: true });

export default mongoose.model('Donation', donationSchema);
