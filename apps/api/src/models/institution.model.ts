import { Schema, model } from 'mongoose';
import { institutionCategories, pharmacyCategories } from '../constants/domain.js';
import { ContactScheduleSchema, LocationSchema } from './common.schema.js';

const PurchaseSchema = new Schema({
  productId: { type: Schema.Types.ObjectId, ref: 'Product' }, productName: { type: String, required: true, trim: true },
  line: { type: String, trim: true }, quantity: { type: Number, required: true, min: 1 }, purchasedAt: { type: Date, required: true }, visitId: { type: Schema.Types.ObjectId, ref: 'PresentationVisit' },
}, { _id: false });

const InstitutionSchema = new Schema(
  {
    assignedUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    conversionProfiles: { type: Schema.Types.Mixed, default: {} },
    category: { type: String, enum: [...institutionCategories, ...pharmacyCategories], required: true, index: true },
    nit: { type: String, trim: true },
    ownerName: { type: String, trim: true },
    purchaseManager: { type: String, trim: true },
    mobilePhone: { type: String, trim: true },
    ownerBirthDate: { type: Date },
    name: { type: String, required: true, trim: true, index: true },
    address: { type: String, required: true, trim: true },
    contactName: { type: String, trim: true },
    phone: { type: String, trim: true },
    emailOrSocial: { type: String, trim: true },
    schedule: { type: ContactScheduleSchema },
    location: { type: LocationSchema },
    isCustomer: { type: Boolean, default: false, index: true },
    purchases: { type: [PurchaseSchema], default: [] },
    active: { type: Boolean, default: true, index: true },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

InstitutionSchema.index({ name: 'text', address: 'text', contactName: 'text' });

export const InstitutionModel = model('Institution', InstitutionSchema);

