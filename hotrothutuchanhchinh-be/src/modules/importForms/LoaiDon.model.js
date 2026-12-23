import mongoose from 'mongoose';

const chatbotIndexSchema = new mongoose.Schema(
  {
    keywords: { type: [String], default: [] },
    purposeSnippet: { type: String, default: '' },
    fieldHints: { type: [String], default: [] },
    whoApproves: { type: [String], default: [] },
    needParentSignature: { type: Boolean, default: false },
    indexedAt: { type: Date, default: null },
    sourceHash: { type: String, default: '' },
  },
  { _id: false },
);

const LoaiDonSchema = new mongoose.Schema(
  {
    tenDon: { type: String, required: true },
    templateFile: { type: String, required: true },
    sourceType: { type: String, default: 'imported_word' },
    originalFileName: String,
    description: String,
    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow' },
    chiTiet: [
      {
        moTa: String,
        placeHolder: String,
      },
    ],
    /** Chỉ mục chatbot do server tự sinh — không cấu hình thủ công */
    chatbotIndex: { type: chatbotIndexSchema, default: undefined },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    /**
     * Điều kiện dùng đơn (tuỳ chọn). NVQS:
     * nvqs_before_grad | nvqs_after_grad
     * Nếu trống, API suy từ tên/file mẫu.
     */
    eligibility: { type: String, default: null },
    /** Mã viết tắt loại văn bản (Z trong số văn bản X.Y – Z, VD: XNSV, NVQS, STEM1) */
    maVietTat: { type: String, default: '', trim: true, uppercase: true },
    /** Thời hạn hiệu lực của giấy (ngày) — sinh viên chỉ được xin lại sau khoảng thời gian này (mặc định 60 ngày; 0 = không giới hạn) */
    validityDays: { type: Number, default: 60, min: 0 },
  },
  { timestamps: true },
);

export default mongoose.model('LoaiDon', LoaiDonSchema);
