import { Schema, model } from 'mongoose';

export const ClientRequestModel = model('ClientRequest', new Schema({
  type: { type: String, enum: ['doctor', 'pharmacy', 'institution'], required: true },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  data: { type: Schema.Types.Mixed, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  clientId: Schema.Types.ObjectId,
}, { timestamps: true }));
