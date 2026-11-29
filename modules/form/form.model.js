import mongoose from 'mongoose';

const FormFieldSchema = new mongoose.Schema({
  label: { type: String, required: true },
  type: { 
    type: String, 
    enum: ['text', 'email', 'number', 'dropdown', 'checkbox'], 
    required: true 
  },
  required: { type: Boolean, default: false },
  options: [String], // for dropdown
});

const FormSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String },
  fields: [FormFieldSchema],
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

export default mongoose.model('Form', FormSchema);
