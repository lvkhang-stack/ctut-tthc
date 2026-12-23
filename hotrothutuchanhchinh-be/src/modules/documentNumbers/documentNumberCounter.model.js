import mongoose from 'mongoose';

/**
 * Bộ đếm số thứ tự văn bản theo năm (01/01 – 31/12) và mã viết tắt loại văn bản Z.
 * Ví dụ: year=2027, code='XNSV', seq=1  →  "1.2027 – XNSV".
 */
const documentNumberCounterSchema = new mongoose.Schema(
  {
    year: { type: Number, required: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    seq: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

documentNumberCounterSchema.index({ year: 1, code: 1 }, { unique: true });

export default mongoose.model('DocumentNumberCounter', documentNumberCounterSchema);
