import mongoose from 'mongoose';
import { ORG_CODE_REGEX, ORG_NAME_REGEX } from '../../../shared/validators/organizationText.js';

const boMonSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 15,
      validate: {
        validator: (value) => ORG_CODE_REGEX.test(value),
        message: 'Mã bộ môn không được chứa ký tự đặc biệt',
      },
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      validate: {
        validator: (value) => ORG_NAME_REGEX.test(value),
        message: 'Tên bộ môn không được chứa ký tự đặc biệt',
      },
    },
    khoaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Khoa', required: true },
    description: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

boMonSchema.index({ khoaId: 1, code: 1 }, { unique: true });
boMonSchema.index({ khoaId: 1, isActive: 1, name: 1 });

const BoMon = mongoose.model('BoMon', boMonSchema);
export default BoMon;
