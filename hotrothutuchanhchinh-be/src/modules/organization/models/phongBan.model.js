import mongoose from 'mongoose';

const phongBanSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 15 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    /** Tên đã chuẩn hóa để so khớp với User.department và bước quy trình */
    nameKey: { type: String, required: true, unique: true, trim: true },
    kind: { type: String, enum: ['phong', 'trung_tam'], required: true },
    website: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

phongBanSchema.index({ kind: 1, isActive: 1, name: 1 });

const PhongBan = mongoose.model('PhongBan', phongBanSchema);
export default PhongBan;
