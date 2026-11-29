import mongoose from 'mongoose';

const SubmissionSchema = new mongoose.Schema({
  formId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Form',
    required: true 
  },
  data: {
    type: Map,
    of: mongoose.Schema.Types.Mixed,
    required: true
  }
}, { timestamps: true });

export default mongoose.model('FormSubmission', SubmissionSchema);
