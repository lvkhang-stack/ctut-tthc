import User from './user.model.js';
import { WorkflowInstance } from '../workflows/workflow.model.js';
import Signature from '../signatures/signature.model.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';

/** 8 tài khoản demo cũ từ mã nguồn gốc — không còn thuộc phạm vi Phòng CTCT-QLSV-KN ↔ Ban Giám hiệu */
export const LEGACY_DEMO_STAFF_EMAILS = [
  'advisor@ctut.edu.vn',
  'truongbomon@ctut.edu.vn',
  'manager@ctut.edu.vn',
  'troly.khoa.cntt@ctut.edu.vn',
  'troly.trungtam@ctut.edu.vn',
  'staff@ctut.edu.vn',
  'ctsv@ctut.edu.vn',
  'principal@ctut.edu.vn',
];

/**
 * Dọn sạch 8 tài khoản demo cũ trong MongoDB (idempotent):
 * - Nếu tài khoản chưa từng ký/duyệt/nộp hồ sơ nào → xóa hẳn khỏi collection `users`.
 * - Nếu có lịch sử tham chiếu → vô hiệu hóa (`isActive: false`) để không gãy dữ liệu lịch sử.
 */
export const cleanupLegacyDemoStaffAccounts = async () => {
  const candidates = await User.find({
    email: { $in: LEGACY_DEMO_STAFF_EMAILS },
  })
    .select('_id email isActive')
    .lean();

  if (!candidates.length) {
    return { deleted: [], deactivated: [] };
  }

  const deleted = [];
  const deactivated = [];

  for (const user of candidates) {
    const [hasWf, hasSig, hasFile] = await Promise.all([
      WorkflowInstance.exists({ 'steps.handledBy': user._id }),
      Signature.exists({ signedBy: user._id }),
      GeneratedFile.exists({ submittedBy: user._id }),
    ]);

    if (!hasWf && !hasSig && !hasFile) {
      await User.deleteOne({ _id: user._id });
      deleted.push(user.email);
    } else if (user.isActive !== false) {
      await User.updateOne(
        { _id: user._id },
        { $set: { isActive: false, refreshTokenHash: null } },
      );
      deactivated.push(user.email);
    }
  }

  return { deleted, deactivated };
};
