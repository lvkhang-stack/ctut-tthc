import PhongBan from './models/phongBan.model.js';
import Khoa from './models/khoa.model.js';
import BoMon from './models/boMon.model.js';
import Lop from './models/lop.model.js';
import SinhVien from './models/sinhVien.model.js';
import GiangVien from './models/giangVien.model.js';
import User from '../users/user.model.js';
import { Workflow } from '../workflows/workflow.model.js';
import {
  CTUT_KHOAS,
  CTUT_PHONG_BANS,
  LEGACY_DEMO_KHOA_CODES,
  normalizeOrgMatchKey,
} from '../../config/ctutOrganization.js';

const normalizeUnitNameKey = (value) =>
  String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const propagatePhongBanRename = async (unitId, oldNames, newName) => {
  const matchKeys = new Set(oldNames.map(normalizeOrgMatchKey).filter(Boolean));
  if (unitId) {
    await User.updateMany({ phongBanId: unitId }, { $set: { department: newName } });
  }

  const users = await User.find({ department: { $nin: [null, ''] } }).select('_id department phongBanId');
  for (const u of users) {
    if (!matchKeys.has(normalizeOrgMatchKey(u.department))) continue;
    const setPatch = { department: newName };
    if (unitId && !u.phongBanId) setPatch.phongBanId = unitId;
    await User.updateOne({ _id: u._id }, { $set: setPatch });
  }

  const workflows = await Workflow.find({ 'steps.assigneeDepartment': { $nin: [null, ''] } });
  for (const wf of workflows) {
    let changed = false;
    for (const step of wf.steps || []) {
      if (step.assigneeDepartment && matchKeys.has(normalizeOrgMatchKey(step.assigneeDepartment))) {
        if (step.assigneeDepartment !== newName) {
          step.assigneeDepartment = newName;
          changed = true;
        }
      }
    }
    if (changed) await wf.save();
  }
};

/**
 * Đồng bộ idempotent 8 Phòng chức năng + 4 Trung tâm + 8 Khoa chuyên môn CTUT vào MongoDB.
 * - An toàn 100% với dữ liệu hiện có: giữ nguyên `_id` khi cập nhật tên/website để không gãy khóa ngoại SV/Lớp/User/Workflow.
 * - Tự động cập nhật `User.department`, `User.faculty`, `Workflow.steps[].assigneeDepartment` khi chuẩn hóa tên đơn vị cũ.
 */
export const syncCtutOrganizationCatalog = async () => {
  const summary = {
    phongCreated: 0,
    phongUpdated: 0,
    khoaCreated: 0,
    khoaUpdated: 0,
    legacyKhoaDeactivated: 0,
  };

  // 1) Đồng bộ 8 Phòng chức năng + 4 Trung tâm
  const existingUnits = await PhongBan.find({});
  const usedUnitIds = new Set();

  for (const spec of CTUT_PHONG_BANS) {
    const candidateKeys = new Set(
      [spec.name, ...(spec.aliases || [])].map(normalizeOrgMatchKey).filter(Boolean),
    );

    const matched = existingUnits.find(
      (doc) =>
        !usedUnitIds.has(String(doc._id)) &&
        (String(doc.code || '').toUpperCase() === spec.code ||
          candidateKeys.has(normalizeOrgMatchKey(doc.name))),
    );

    const targetNameKey = normalizeUnitNameKey(spec.name);

    if (matched) {
      usedUnitIds.add(String(matched._id));
      const oldName = matched.name;
      const needsUpdate =
        matched.name !== spec.name ||
        matched.nameKey !== targetNameKey ||
        matched.kind !== spec.kind ||
        matched.website !== spec.website ||
        matched.isActive !== true;

      if (needsUpdate) {
        matched.name = spec.name;
        matched.nameKey = targetNameKey;
        matched.kind = spec.kind;
        matched.website = spec.website;
        if (!matched.description) matched.description = spec.website;
        matched.isActive = true;
        await matched.save();
        summary.phongUpdated += 1;
      }

      await propagatePhongBanRename(
        matched._id,
        [oldName, ...(spec.aliases || [])],
        spec.name,
      );
    } else {
      const created = await PhongBan.create({
        code: spec.code,
        name: spec.name,
        nameKey: targetNameKey,
        kind: spec.kind,
        website: spec.website,
        description: spec.website,
        isActive: true,
      });
      usedUnitIds.add(String(created._id));
      summary.phongCreated += 1;

      await propagatePhongBanRename(created._id, spec.aliases || [], spec.name);
    }
  }

  // 2) Đồng bộ 8 Khoa chuyên môn
  const existingKhoas = await Khoa.find({});
  const usedKhoaIds = new Set();

  for (const spec of CTUT_KHOAS) {
    const candidateKeys = new Set(
      [spec.name, ...(spec.aliases || [])].map(normalizeOrgMatchKey).filter(Boolean),
    );

    const matched = existingKhoas.find(
      (doc) =>
        !usedKhoaIds.has(String(doc._id)) &&
        (String(doc.code || '').toUpperCase() === spec.code ||
          candidateKeys.has(normalizeOrgMatchKey(doc.name))),
    );

    if (matched) {
      usedKhoaIds.add(String(matched._id));
      const oldName = matched.name;
      const needsUpdate =
        matched.name !== spec.name ||
        matched.website !== spec.website ||
        matched.isActive !== true;

      if (needsUpdate) {
        matched.name = spec.name;
        matched.website = spec.website;
        if (!matched.description) matched.description = spec.website;
        matched.isActive = true;
        await matched.save();
        summary.khoaUpdated += 1;
      }

      if (oldName !== spec.name) {
        await User.updateMany({ khoaId: matched._id }, { $set: { faculty: spec.name } });
        await User.updateMany({ faculty: oldName }, { $set: { faculty: spec.name } });
      }
    } else {
      const created = await Khoa.create({
        code: spec.code,
        name: spec.name,
        website: spec.website,
        description: spec.website,
        isActive: true,
      });
      usedKhoaIds.add(String(created._id));
      summary.khoaCreated += 1;
    }
  }

  // 3) Ngừng hoạt động các khoa demo cũ (như DVT - Khoa Điện tử Viễn thông) nếu hoàn toàn không có dữ liệu tham chiếu
  for (const doc of existingKhoas) {
    if (usedKhoaIds.has(String(doc._id))) continue;
    if (!LEGACY_DEMO_KHOA_CODES.has(String(doc.code || '').toUpperCase())) continue;
    if (doc.isActive === false) continue;

    const [svCnt, lopCnt, bmCnt, gvCnt, userCnt] = await Promise.all([
      SinhVien.countDocuments({ khoaId: doc._id }),
      Lop.countDocuments({ khoaId: doc._id }),
      BoMon.countDocuments({ khoaId: doc._id }),
      GiangVien.countDocuments({ khoaId: doc._id }),
      User.countDocuments({ khoaId: doc._id }),
    ]);

    if (svCnt + lopCnt + bmCnt + gvCnt + userCnt === 0) {
      doc.isActive = false;
      await doc.save();
      summary.legacyKhoaDeactivated += 1;
    }
  }

  return summary;
};
