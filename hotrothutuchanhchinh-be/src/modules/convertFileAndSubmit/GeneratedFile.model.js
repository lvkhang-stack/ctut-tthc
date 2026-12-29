import mongoose from 'mongoose';

const GeneratedFileSchema = new mongoose.Schema(
  {
    tenDon: { type: String, required: true },
    tenNguoiGui: { type: String, required: true },
    duongDanFile: { type: String, required: true },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    workflowInstanceId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorkflowInstance' },
    currentStepOrder: { type: Number, default: 0 },
    trangThai: {
      type: String,
      enum: ['nhap', 'cho_duyet', 'da_duyet', 'tu_choi', 'tre_han', 'da_huy'],
      default: 'nhap',
    },
    /** Lý do sinh viên hủy đơn (khi trangThai = da_huy) */
    cancelReason: { type: String, default: '' },
    cancelledAt: { type: Date, default: null },
    loaiDonId: { type: mongoose.Schema.Types.ObjectId, ref: 'LoaiDon' },
    /** uploaded = SV nộp file đã điền; generated = hệ thống sinh từ form */
    sourceType: { type: String, enum: ['uploaded', 'generated'], default: 'uploaded' },
    originalFileName: String,
    fileMimeType: String,
    /** Minh chứng đính kèm (học bạ THPT / bảng điểm — PDF hoặc ảnh) */
    attachments: [
      {
        fileName: { type: String, required: true },
        mimeType: { type: String, default: 'application/octet-stream' },
        fileUrl: { type: String, required: true },
        size: { type: Number, default: 0 },
        label: { type: String, default: 'Minh chứng đính kèm' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    /** Số văn bản ban hành theo định dạng X.Y – Z (VD: 1.2027 – XNSV) */
    documentNumber: { type: String, default: null, index: true },
    documentNumberSeq: { type: Number, default: null },
    documentNumberYear: { type: Number, default: null, index: true },
    documentNumberCode: { type: String, default: null, index: true },
    issuedAt: { type: Date, default: null, index: true },
    /** Mã tra cứu công khai qua QR trên bản in giấy */
    verifyToken: { type: String, default: null, unique: true, sparse: true },
    /** Mã lô cấp đồng loạt / lô xử lý (giúp đóng gói xuyên suốt giữa các bước) */
    batchId: { type: String, default: null, index: true },
    /** Cán bộ khởi tạo đợt cấp đồng loạt (nhận thông báo khi lô hoàn tất) */
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    /** Lưu dữ liệu trường đã khai để tái tạo PDF khi Phòng KH-TC cập nhật học phí */
    formDataSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    /** Lưu đường dẫn ảnh chữ ký SV/PH bền vững (nếu có) để tái tạo PDF không mất chữ ký */
    savedSignatureFiles: { type: mongoose.Schema.Types.Mixed, default: null },
    /** Quy trình phối hợp Phòng KH-TC xác nhận học phí (mẫu có HOC_PHI_THANG + TONG_HOC_PHI_DA_NOP) */
    tuitionVerification: {
      required: { type: Boolean, default: false, index: true },
      status: {
        type: String,
        enum: ['not_required', 'pending', 'updated'],
        default: 'not_required',
        index: true,
      },
      monthlyFee: { type: Number, default: null },
      totalPaidFee: { type: Number, default: null },
      monthlyFeeText: { type: String, default: '' },
      totalPaidFeeText: { type: String, default: '' },
      exportedAt: { type: Date, default: null },
      updatedAt: { type: Date, default: null },
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      source: { type: String, enum: ['', 'excel', 'manual'], default: '' },
    },
  },
  { timestamps: true },
);

GeneratedFileSchema.index({ submittedBy: 1, createdAt: -1 });
GeneratedFileSchema.index({ loaiDonId: 1, trangThai: 1 });
GeneratedFileSchema.index({ workflowInstanceId: 1 });

export default mongoose.model('GeneratedFile', GeneratedFileSchema);
