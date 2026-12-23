import PhongBan from './models/phongBan.model.js';
import GiangVienQuyen from './models/giangVienQuyen.model.js';
import BoMon from './models/boMon.model.js';
import User from '../users/user.model.js';
import { Workflow } from '../workflows/workflow.model.js';
import { ROLES, ROLE_LABELS } from '../../config/roles.js';
import { NotFoundError, ValidationError } from '../../shared/errors/AppError.js';
import { assertNonBlankText, assertMaxLength } from '../../shared/validators/organizationText.js';
import { buildPaginationMeta } from '../../shared/utils/pagination.js';
import { buildAccentInsensitiveOrFilter } from '../../shared/utils/vietnameseSearch.js';
import { abbreviateFromName, ensureUniqueCode } from './orgCodeGenerate.js';

export const PHONG_UNIT_ROLES = [
  ROLES.DEPARTMENT_HEAD,
  ROLES.DEPUTY_DEPARTMENT_HEAD,
  ROLES.PHONG_ASSISTANT,
];

export const CENTER_UNIT_ROLES = [
  ROLES.CENTER_DIRECTOR,
  ROLES.DEPUTY_CENTER_DIRECTOR,
  ROLES.TRUNG_TAM_ASSISTANT,
];

export const OFFICE_UNIT_ACCOUNT_ROLES = [...PHONG_UNIT_ROLES, ...CENTER_UNIT_ROLES];

export const OFFICE_LEVEL_ROLES = [...OFFICE_UNIT_ACCOUNT_ROLES, ROLES.OFFICE_STAFF];

export const OFFICE_QUYEN_KIND = {
  truong_phong: 'phong',
  pho_phong: 'phong',
  tro_ly_phong: 'phong',
  tro_ly_truong_phong: 'phong',
  giam_doc_trung_tam: 'trung_tam',
  pho_giam_doc_trung_tam: 'trung_tam',
  tro_ly_trung_tam: 'trung_tam',
};

const DEPARTMENT_NAME_REGEX = /^[\p{L}\p{N}\s\-–—,./()&+]+$/u;

export const normalizeUnitName = (value) =>
  String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const displayUnitName = (value) => String(value || '').trim().replace(/\s+/g, ' ');

export const isOfficeUnitAccountRole = (role) => OFFICE_UNIT_ACCOUNT_ROLES.includes(role);
export const isOfficeLevelRole = (role) => OFFICE_LEVEL_ROLES.includes(role);

export const expectedKindForRole = (role) => {
  if (PHONG_UNIT_ROLES.includes(role)) return 'phong';
  if (CENTER_UNIT_ROLES.includes(role)) return 'trung_tam';
  return null;
};

const kindLabel = (kind) => (kind === 'trung_tam' ? 'trung tâm' : 'phòng ban');

const assertDepartmentName = (name) => {
  assertNonBlankText(name, 'Tên đơn vị');
  assertMaxLength(name, 'Tên đơn vị', 120);
  if (!DEPARTMENT_NAME_REGEX.test(name)) {
    throw new ValidationError('Tên đơn vị không được chứa ký tự đặc biệt');
  }
};

const assertKind = (kind) => {
  if (kind !== 'phong' && kind !== 'trung_tam') {
    throw new ValidationError('Loại đơn vị phải là phòng ban hoặc trung tâm');
  }
};

let catalogReady = null;

const ensureCollection = async () => {
  try {
    await PhongBan.createCollection();
  } catch (error) {
    if (error?.codeName !== 'NamespaceExists' && error?.code !== 48) throw error;
  }
  await PhongBan.syncIndexes();
};

const findUnitByName = async (name, { activeOnly = false } = {}) => {
  const key = normalizeUnitName(name);
  if (!key) return null;
  const filter = { nameKey: key };
  if (activeOnly) filter.isActive = true;
  return PhongBan.findOne(filter);
};

const createSeedUnit = async (name, kind) => {
  const display = displayUnitName(name);
  if (!display) return null;
  const existing = await findUnitByName(display);
  if (existing) return existing;
  const code = await ensureUniqueCode(PhongBan, abbreviateFromName(display, { maxLen: 8 }));
  try {
    return await PhongBan.create({
      code,
      name: display,
      nameKey: normalizeUnitName(display),
      kind,
      description: '',
      isActive: true,
    });
  } catch (error) {
    if (error?.code === 11000) return findUnitByName(display);
    throw error;
  }
};

const backfillUserUnits = async () => {
  const units = await PhongBan.find({}).lean();
  const byKey = new Map(units.map((unit) => [unit.nameKey, unit]));
  const users = await User.find({
    role: { $in: OFFICE_LEVEL_ROLES },
    department: { $nin: [null, ''] },
  }).select('_id role department phongBanId');

  for (const user of users) {
    const unit = byKey.get(normalizeUnitName(user.department));
    if (!unit) continue;
    const expected = expectedKindForRole(user.role);
    if (expected && unit.kind !== expected) continue;
    if (String(user.phongBanId || '') === String(unit._id) && user.department === unit.name) continue;
    await User.updateOne(
      { _id: user._id },
      { $set: { phongBanId: unit._id, department: unit.name } },
    );
  }
};

/** Đưa các tên phòng/trung tâm đang dùng vào danh mục, không lấy tên bộ môn. */
export const ensurePhongBanCatalog = async () => {
  if (!catalogReady) {
    catalogReady = (async () => {
      await ensureCollection();
      const boMonNames = new Set(
        (await BoMon.find({}).select('name').lean()).map((item) => normalizeUnitName(item.name)),
      );

      const workflowNames = new Set();
      const workflows = await Workflow.find({}).select('steps').lean();
      for (const workflow of workflows) {
        for (const step of workflow.steps || []) {
          const key = normalizeUnitName(step.assigneeDepartment);
          if (key) workflowNames.add(key);
        }
      }

      const seedFromUsers = async (roles, kind) => {
        const rows = await User.find({
          role: { $in: roles },
          department: { $nin: [null, ''] },
        })
          .select('department')
          .lean();
        for (const row of rows) {
          const key = normalizeUnitName(row.department);
          if (!key) continue;
          if (boMonNames.has(key) && !workflowNames.has(key)) continue;
          await createSeedUnit(row.department, kind);
        }
      };

      await seedFromUsers(PHONG_UNIT_ROLES, 'phong');
      await seedFromUsers(CENTER_UNIT_ROLES, 'trung_tam');

      for (const workflow of workflows) {
        for (const step of workflow.steps || []) {
          const name = displayUnitName(step.assigneeDepartment);
          if (!name) continue;
          const kind = CENTER_UNIT_ROLES.includes(step.role) || step.role === ROLES.CENTER_DIRECTOR
            ? 'trung_tam'
            : PHONG_UNIT_ROLES.includes(step.role) || step.role === ROLES.DEPARTMENT_HEAD
              ? 'phong'
              : null;
          if (!kind) continue;
          if (step.role === ROLES.CENTER_DIRECTOR || step.role === ROLES.DEPUTY_CENTER_DIRECTOR) {
            await createSeedUnit(name, 'trung_tam');
          } else if (
            step.role === ROLES.DEPARTMENT_HEAD ||
            step.role === ROLES.DEPUTY_DEPARTMENT_HEAD ||
            step.role === ROLES.PHONG_ASSISTANT
          ) {
            await createSeedUnit(name, 'phong');
          } else if (step.role === ROLES.TRUNG_TAM_ASSISTANT) {
            await createSeedUnit(name, 'trung_tam');
          }
        }
      }

      await backfillUserUnits();
    })().catch((error) => {
      catalogReady = null;
      throw error;
    });
  }
  return catalogReady;
};

const usersOfUnit = async (unit) => {
  const users = await User.find({
    role: { $in: OFFICE_LEVEL_ROLES },
    $or: [{ phongBanId: unit._id }, { department: unit.name }],
  })
    .select('fullName email role department phongBanId giangVienId isActive')
    .lean();

  const key = unit.nameKey || normalizeUnitName(unit.name);
  return users.filter((user) => {
    if (user.phongBanId && String(user.phongBanId) === String(unit._id)) return true;
    return normalizeUnitName(user.department) === key;
  });
};

const workflowStepsOfUnit = async (unit) => {
  const key = unit.nameKey || normalizeUnitName(unit.name);
  const workflows = await Workflow.find({}).select('name steps').lean();
  const hits = [];
  for (const workflow of workflows) {
    for (const step of workflow.steps || []) {
      if (normalizeUnitName(step.assigneeDepartment) === key) {
        hits.push({ workflowId: workflow._id, workflowName: workflow.name, role: step.role });
      }
    }
  }
  return hits;
};

const attachUsage = async (unit) => {
  const plain = typeof unit.toObject === 'function' ? unit.toObject() : { ...unit };
  const holders = await usersOfUnit(plain);
  const steps = await workflowStepsOfUnit(plain);
  return {
    ...plain,
    holderCount: holders.filter((item) => item.isActive !== false).length,
    workflowStepCount: steps.length,
    holders: holders.map((item) => ({
      _id: item._id,
      fullName: item.fullName,
      email: item.email,
      role: item.role,
      roleLabel: ROLE_LABELS[item.role] || item.role,
      isActive: item.isActive !== false,
      linkedLecturer: Boolean(item.giangVienId),
    })),
  };
};

const attachUsageBulk = async (units = []) => {
  if (!units.length) return [];
  const [officeUsers, workflows] = await Promise.all([
    User.find({ role: { $in: OFFICE_LEVEL_ROLES } })
      .select('fullName email role department phongBanId giangVienId isActive')
      .lean(),
    Workflow.find({}).select('name steps').lean(),
  ]);

  const stepCountByKey = new Map();
  for (const workflow of workflows) {
    for (const step of workflow.steps || []) {
      const key = normalizeUnitName(step.assigneeDepartment);
      if (!key) continue;
      stepCountByKey.set(key, (stepCountByKey.get(key) || 0) + 1);
    }
  }

  return units.map((unit) => {
    const plain = typeof unit.toObject === 'function' ? unit.toObject() : { ...unit };
    const unitIdStr = String(plain._id);
    const key = plain.nameKey || normalizeUnitName(plain.name);
    const holders = officeUsers.filter((user) => {
      if (user.phongBanId && String(user.phongBanId) === unitIdStr) return true;
      return normalizeUnitName(user.department) === key;
    });
    return {
      ...plain,
      holderCount: holders.filter((item) => item.isActive !== false).length,
      workflowStepCount: stepCountByKey.get(key) || 0,
      holders: holders.map((item) => ({
        _id: item._id,
        fullName: item.fullName,
        email: item.email,
        role: item.role,
        roleLabel: ROLE_LABELS[item.role] || item.role,
        isActive: item.isActive !== false,
        linkedLecturer: Boolean(item.giangVienId),
      })),
    };
  });
};

export const listPhongBans = async (query, pagination) => {
  await ensurePhongBanCatalog();
  const filter = {};
  if (query.isActive === 'false') filter.isActive = false;
  else if (query.isActive !== 'all') filter.isActive = true;
  if (query.kind === 'phong' || query.kind === 'trung_tam') filter.kind = query.kind;
  if (query.search) {
    const searchFilter = buildAccentInsensitiveOrFilter(['name', 'code'], query.search);
    if (searchFilter) filter.$or = searchFilter.$or;
  }

  const [rows, total] = await Promise.all([
    PhongBan.find(filter).sort({ kind: 1, name: 1 }).skip(pagination.skip).limit(pagination.limit),
    PhongBan.countDocuments(filter),
  ]);
  const data = await attachUsageBulk(rows);
  return { data, meta: buildPaginationMeta(total, pagination.page, pagination.limit) };
};

export const listAllPhongBans = async (query = {}) => {
  await ensurePhongBanCatalog();
  const filter = {};
  if (query.isActive === 'all') {
    // giữ cả đơn vị đã ngừng để trang quản lý hiển thị
  } else if (query.isActive === 'false') {
    filter.isActive = false;
  } else {
    filter.isActive = true;
  }
  if (query.kind === 'phong' || query.kind === 'trung_tam') filter.kind = query.kind;
  const rows = await PhongBan.find(filter).sort({ kind: 1, name: 1 });
  if (query.withUsage === 'true' || query.isActive === 'all') {
    return attachUsageBulk(rows);
  }
  return rows;
};

export const getActiveUnitById = async (id) => {
  await ensurePhongBanCatalog();
  if (!id) return null;
  const unit = await PhongBan.findById(id);
  if (!unit || unit.isActive === false) return null;
  return unit;
};

export const findActiveUnitByName = async (name) => {
  await ensurePhongBanCatalog();
  return findUnitByName(name, { activeOnly: true });
};

export const resolveCanonicalUnitName = async (name, { kind } = {}) => {
  const unit = await findActiveUnitByName(name);
  if (!unit) {
    throw new ValidationError('Phòng ban hoặc trung tâm không có trong danh mục đang hoạt động');
  }
  if (kind && unit.kind !== kind) {
    throw new ValidationError(`Đơn vị «${unit.name}» không phải ${kindLabel(kind)}`);
  }
  return unit.name;
};

const pickUnit = async ({ phongBanId, department, kind, required }) => {
  await ensurePhongBanCatalog();
  let unit = null;
  if (phongBanId) {
    unit = await PhongBan.findById(phongBanId);
    if (!unit) throw new ValidationError('Phòng ban hoặc trung tâm không tồn tại');
  } else if (department) {
    unit = await findUnitByName(department);
  }

  if (!unit) {
    if (required) {
      throw new ValidationError(`Vui lòng chọn ${kindLabel(kind || 'phong')} từ danh mục`);
    }
    return null;
  }
  if (unit.isActive === false) {
    throw new ValidationError(`Đơn vị «${unit.name}» đang ngừng hoạt động`);
  }
  if (kind && unit.kind !== kind) {
    throw new ValidationError(`Đơn vị «${unit.name}» không phải ${kindLabel(kind)}`);
  }
  return unit;
};

/**
 * Ghi tên chuẩn của danh mục vào department để quy trình đơn tiếp tục khớp theo tên.
 * Giảng viên kiêm nhiệm vẫn giữ liên kết giảng viên; khoa/bộ môn không nằm trên tài khoản phòng.
 */
export const applyOfficeUnitToUserPayload = async (payload, existing = null) => {
  const role = payload.role || existing?.role;
  if (!isOfficeLevelRole(role)) {
    payload.phongBanId = null;
    return payload;
  }

  const kind = expectedKindForRole(role);
  const incomingId = payload.phongBanId !== undefined ? payload.phongBanId : existing?.phongBanId;
  const incomingName =
    payload.department !== undefined ? payload.department : existing?.department;
  const required = isOfficeUnitAccountRole(role);

  if (!required) {
    if (!incomingId && !String(incomingName || '').trim()) {
      payload.phongBanId = null;
      payload.department = '';
      return payload;
    }
    const unit = await pickUnit({
      phongBanId: payload.phongBanId || (payload.department === undefined ? existing?.phongBanId : null),
      department: incomingName,
      kind: null,
      required: false,
    });
    if (unit) {
      payload.phongBanId = unit._id;
      payload.department = unit.name;
    } else {
      payload.phongBanId = null;
      payload.department = displayUnitName(incomingName);
    }
    return payload;
  }

  const unit = await pickUnit({
    phongBanId: incomingId || null,
    department: incomingName,
    kind,
    required: true,
  });
  payload.phongBanId = unit._id;
  payload.department = unit.name;
  payload.khoaId = null;
  payload.boMonId = null;
  payload.faculty = '';
  return payload;
};

export const resolveOfficeUnitForQuyen = async (quyenCode, phongBanId) => {
  const kind = OFFICE_QUYEN_KIND[quyenCode];
  if (!kind) return null;
  if (!phongBanId) {
    throw new ValidationError(`Vui lòng chọn ${kindLabel(kind)} khi gán quyền này cho giảng viên`);
  }
  const unit = await pickUnit({ phongBanId, kind, required: true });
  return unit;
};

/**
 * Đơn vị của giảng viên đang giữ vai trò phòng/trung tâm.
 * Không dùng tên bộ môn làm tên đơn vị.
 */
export const resolveLecturerOfficeUnit = async ({
  giangVienId,
  role,
  existingUser,
  boMonName,
}) => {
  if (!isOfficeUnitAccountRole(role) && role !== ROLES.OFFICE_STAFF) return null;
  await ensurePhongBanCatalog();

  const kind = expectedKindForRole(role);
  const assignments = await GiangVienQuyen.find({ giangVienId, isActive: true })
    .populate('quyenId', 'code')
    .sort({ updatedAt: -1 });

  const matched = assignments.find((row) => {
    const code = row.quyenId?.code;
    if (!code) return false;
    if (role === ROLES.OFFICE_STAFF) {
      return ['chuyen_vien_chinh', 'chuyen_vien', 'nhan_vien', 'ke_toan', 'thu_ky', 'van_thu', 'ky_thuat_vien'].includes(
        code,
      );
    }
    const mappedKind = OFFICE_QUYEN_KIND[code];
    if (!mappedKind) return false;
    const roleByCode = {
      truong_phong: ROLES.DEPARTMENT_HEAD,
      pho_phong: ROLES.DEPUTY_DEPARTMENT_HEAD,
      tro_ly_phong: ROLES.PHONG_ASSISTANT,
      tro_ly_truong_phong: ROLES.PHONG_ASSISTANT,
      giam_doc_trung_tam: ROLES.CENTER_DIRECTOR,
      pho_giam_doc_trung_tam: ROLES.DEPUTY_CENTER_DIRECTOR,
      tro_ly_trung_tam: ROLES.TRUNG_TAM_ASSISTANT,
    };
    return roleByCode[code] === role;
  });

  if (matched?.phongBanId) {
    const unit = await PhongBan.findById(matched.phongBanId);
    if (unit && unit.isActive !== false && (!kind || unit.kind === kind)) {
      return unit;
    }
  }

  if (existingUser?.phongBanId) {
    const unit = await PhongBan.findById(existingUser.phongBanId);
    if (unit && unit.isActive !== false && (!kind || unit.kind === kind)) return unit;
  }

  const currentName = displayUnitName(existingUser?.department);
  if (currentName && normalizeUnitName(currentName) !== normalizeUnitName(boMonName)) {
    const unit = await findUnitByName(currentName, { activeOnly: true });
    if (unit && (!kind || unit.kind === kind)) return unit;
    if (!unit && currentName) {
      return { _id: existingUser?.phongBanId || null, name: currentName, kind };
    }
  }

  return null;
};

const renameReferences = async (unit, previousName, nextName) => {
  const previousKey = normalizeUnitName(previousName);
  await User.updateMany(
    {
      role: { $in: OFFICE_LEVEL_ROLES },
      $or: [{ phongBanId: unit._id }, { department: previousName }],
    },
    { $set: { department: nextName, phongBanId: unit._id } },
  );

  const officeUsers = await User.find({
    role: { $in: OFFICE_LEVEL_ROLES },
    department: { $nin: [null, ''] },
  }).select('_id department phongBanId');
  for (const user of officeUsers) {
    if (String(user.phongBanId || '') === String(unit._id)) continue;
    if (normalizeUnitName(user.department) !== previousKey) continue;
    await User.updateOne(
      { _id: user._id },
      { $set: { department: nextName, phongBanId: unit._id } },
    );
  }

  const workflows = await Workflow.find({});
  for (const workflow of workflows) {
    let changed = false;
    for (const step of workflow.steps || []) {
      if (normalizeUnitName(step.assigneeDepartment) !== previousKey) continue;
      step.assigneeDepartment = nextName;
      if (step.stepName && previousName && step.stepName.includes(previousName)) {
        step.stepName = step.stepName.split(previousName).join(nextName);
      }
      changed = true;
    }
    if (changed) await workflow.save();
  }

  await GiangVienQuyen.updateMany({ phongBanId: unit._id }, { $set: { phongBanId: unit._id } });
};

export const createPhongBan = async (data) => {
  await ensurePhongBanCatalog();
  const name = displayUnitName(data.name);
  assertDepartmentName(name);
  const kind = data.kind;
  assertKind(kind);
  const nameKey = normalizeUnitName(name);
  const duplicated = await PhongBan.findOne({ nameKey });
  if (duplicated) {
    throw new ValidationError(
      duplicated.isActive === false
        ? `Đơn vị «${duplicated.name}» đã có và đang ngừng hoạt động. Hãy kích hoạt lại.`
        : `Đơn vị «${duplicated.name}» đã tồn tại`,
    );
  }
  const code = data.code
    ? String(data.code).trim().toUpperCase()
    : await ensureUniqueCode(PhongBan, abbreviateFromName(name, { maxLen: 8 }));
  if (!/^[A-Z0-9]+$/.test(code) || code.length > 15) {
    throw new ValidationError('Mã đơn vị chỉ gồm chữ và số, tối đa 15 ký tự');
  }
  const doc = await PhongBan.create({
    code,
    name,
    nameKey,
    kind,
    description: String(data.description || '').trim(),
    isActive: true,
  });
  return attachUsage(doc);
};

export const updatePhongBan = async (id, data) => {
  await ensurePhongBanCatalog();
  const doc = await PhongBan.findById(id);
  if (!doc) throw new NotFoundError('Không tìm thấy phòng ban hoặc trung tâm');

  if (data.isActive === true) {
    doc.isActive = true;
  }

  if (data.kind != null && data.kind !== doc.kind) {
    assertKind(data.kind);
    const holders = (await usersOfUnit(doc)).filter((item) => item.isActive !== false);
    const steps = await workflowStepsOfUnit(doc);
    if (holders.length || steps.length) {
      throw new ValidationError(
        'Không đổi loại đơn vị khi còn tài khoản hoặc bước quy trình đang dùng đơn vị này',
      );
    }
    doc.kind = data.kind;
  }

  if (data.description != null) doc.description = String(data.description).trim();

  if (data.name != null) {
    const name = displayUnitName(data.name);
    assertDepartmentName(name);
    const nameKey = normalizeUnitName(name);
    const duplicated = await PhongBan.findOne({ nameKey, _id: { $ne: doc._id } });
    if (duplicated) throw new ValidationError(`Đơn vị «${duplicated.name}» đã tồn tại`);
    const previousName = doc.name;
    doc.name = name;
    doc.nameKey = nameKey;
    await doc.save();
    if (normalizeUnitName(previousName) !== nameKey || previousName !== name) {
      await renameReferences(doc, previousName, name);
    }
    return attachUsage(doc);
  }

  await doc.save();
  return attachUsage(doc);
};

export const deactivatePhongBan = async (id) => {
  await ensurePhongBanCatalog();
  const doc = await PhongBan.findById(id);
  if (!doc) throw new NotFoundError('Không tìm thấy phòng ban hoặc trung tâm');

  const holders = (await usersOfUnit(doc)).filter((item) => item.isActive !== false);
  if (holders.length) {
    throw new ValidationError(
      `Không thể ngừng đơn vị «${doc.name}» khi còn ${holders.length} tài khoản đang hoạt động, kể cả giảng viên kiêm nhiệm`,
    );
  }
  const steps = await workflowStepsOfUnit(doc);
  if (steps.length) {
    throw new ValidationError(
      `Không thể ngừng đơn vị «${doc.name}» khi còn ${steps.length} bước quy trình đang dùng tên đơn vị này`,
    );
  }

  doc.isActive = false;
  await doc.save();
  return attachUsage(doc);
};

export const listCatalogUnitsForWorkflow = async (kind) => {
  await ensurePhongBanCatalog();
  const units = await PhongBan.find({ isActive: true, kind }).sort({ name: 1 }).lean();
  const users = await User.find({
    role: { $in: kind === 'trung_tam' ? CENTER_UNIT_ROLES : PHONG_UNIT_ROLES },
    isActive: true,
  })
    .select('fullName email role department phongBanId')
    .lean();

  return units.map((unit) => ({
    value: unit.name,
    label: unit.name,
    unitKind: unit.kind,
    holders: users
      .filter((user) => {
        if (user.phongBanId && String(user.phongBanId) === String(unit._id)) return true;
        return normalizeUnitName(user.department) === unit.nameKey;
      })
      .map((user) => ({
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      })),
  }));
};
