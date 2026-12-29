import crypto from 'crypto';
import PizZip from 'pizzip';
import * as workflowRepository from './workflow.repository.js';
import { WorkflowInstance } from './workflow.model.js';
import Signature from '../signatures/signature.model.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import User from '../users/user.model.js';
import { readStoredFileBuffer } from '../../shared/storage/privateRawStorage.js';
import {
  buildBatchZipFileName,
  buildStructuredSubmissionFileName,
} from '../../shared/utils/submissionFileName.js';
import {
  getCurrentStepDef,
  getNextStep,
  normalizeDeadlineDays,
  getStepDeadlineAt,
  resolveStepSignatureMode,
} from './engines/workflowEngine.js';
import {
  isSubmissionInApproverScope,
  isSubmissionInAssistantUnitScope,
  isWaitingLeaderStepForAssistant,
  isAssistantOverviewRole,
  listOfficeUnitsFromUsers,
  userCanHandleWorkflowStep,
} from './workflowScope.js';
import { ensureStudentUserLinked } from '../users/studentProfile.service.js';
import { NotFoundError, ForbiddenError, ValidationError } from '../../shared/errors/AppError.js';
import {
  WORKFLOW_APPROVER_ROLES,
  DEFAULT_WORKFLOW_STEPS,
  isWorkflowOfficeUnitRole,
} from './workflow.constants.js';
import * as workflowEmail from './workflowEmail.service.js';
import { markEntityActionNotificationsRead } from '../notifications/notification.service.js';
import { applyOverdueIfNeeded } from './workflowOverdue.service.js';
import { ROLES, ROLE_LABELS, isAssistantRole } from '../../config/roles.js';
import { formatConciseStepLabel } from '../../shared/utils/unitDisplay.js';
import { resolveCanonicalUnitName } from '../organization/phongBan.service.js';
import { officeUnitKindForRole } from './workflow.constants.js';
import { writeAuditLog } from '../auditLogs/auditLog.service.js';

const STAFF_SCOPE_SELECT =
  'email fullName role khoaId boMonId lopId giangVienId studentId sinhVienId isActive department faculty';

/** Trưởng/phó khoa, trưởng/phó bộ môn — xem overview đơn trong phạm vi */
const LEADER_OVERVIEW_ROLES = new Set([
  ROLES.FACULTY_MANAGER,
  ROLES.DEPUTY_FACULTY_MANAGER,
  ROLES.DEPARTMENT_CHAIR,
  ROLES.DEPUTY_DEPARTMENT_CHAIR,
  ROLES.FACULTY_ASSISTANT,
]);

const ASSISTANT_DUE_SOON_MS = 2 * 24 * 60 * 60 * 1000;

export const isLeaderOverviewRole = (role) => LEADER_OVERVIEW_ROLES.has(role);
export { isAssistantOverviewRole, isAssistantRole };

/** JWT chỉ có id/email/role — tải đủ org để lọc khoa/bộ môn/cố vấn */
const loadStaffUser = async (userLike) => {
  const id = userLike?.id || userLike?._id;
  if (!id) return null;
  const staff = await User.findById(id).select(STAFF_SCOPE_SELECT);
  if (!staff || staff.isActive === false) return null;
  return staff;
};

/** Đồng bộ khoa/bộ môn/lớp từ hồ sơ SinhVien lên User trước khi chạy quy trình */
const ensureSubmitterOrgSynced = async (userId) => {
  if (!userId) return null;
  const user = await User.findById(userId);
  if (!user) return null;
  return ensureStudentUserLinked(user);
};

const stepTargetKey = (step) => {
  const role = step?.role || '';
  if (isWorkflowOfficeUnitRole(role)) {
    const dept = String(step?.assigneeDepartment || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
    return `${role}::${dept}`;
  }
  return role;
};

const normalizeAssigneeDepartment = async (step) => {
  if (!isWorkflowOfficeUnitRole(step?.role)) return null;
  const dept = String(step?.assigneeDepartment || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!dept) {
    const roleLabel = ROLE_LABELS[step.role] || step.role;
    throw new ValidationError(
      `Bước «${roleLabel}» cần chọn phòng hoặc trung tâm cụ thể trong hệ thống`,
    );
  }
  return resolveCanonicalUnitName(dept, { kind: officeUnitKindForRole(step.role) });
};

const buildStepName = (step, roleLabel, assigneeDepartment) => {
  if (assigneeDepartment) {
    return formatConciseStepLabel({ stepName: roleLabel, assigneeDepartment }, roleLabel);
  }
  const custom = step.stepName?.trim();
  return custom ? formatConciseStepLabel(custom, roleLabel) : roleLabel;
};

const normalizeSteps = async (steps) => {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new ValidationError('Quy trình phải có ít nhất một bước duyệt');
  }

  const allowedRoles = new Set(WORKFLOW_APPROVER_ROLES.map((r) => r.value));
  // fromRole bước 1 = Sinh viên (người nộp) — không phải bước duyệt
  const allowedFromRoles = new Set([...allowedRoles, 'student']);

  const sanitized = steps.filter((step) => step?.role && step.role !== 'student');
  if (!sanitized.length) {
    throw new ValidationError(
      'Quy trình phải có ít nhất một bước duyệt (không dùng vai trò Sinh viên làm bước xử lý)',
    );
  }
  if (sanitized.length !== steps.length) {
    // Bỏ bước Sinh viên thừa — SV ký/nộp ngoài chuỗi duyệt
  }

  const targetKeys = sanitized.map((step) => stepTargetKey(step));
  if (new Set(targetKeys).size !== targetKeys.length) {
    throw new ValidationError(
      'Mỗi cặp vai trò đích + đơn vị chỉ được dùng một lần trong quy trình',
    );
  }

  const normalized = [];
  for (const [index, step] of sanitized.entries()) {
    if (!allowedRoles.has(step.role) || step.role === 'student') {
      throw new ValidationError(
        step.role === 'student'
          ? 'Không dùng Sinh viên làm bước duyệt — SV chỉ nộp/ký trên form'
          : `Vai trò không hợp lệ: ${step.role}`,
      );
    }
    const fromRole = index === 0 ? 'student' : sanitized[index - 1].role;
    if (fromRole && !allowedFromRoles.has(fromRole)) {
      throw new ValidationError(`Vai trò nguồn không hợp lệ: ${fromRole}`);
    }
    const assigneeDepartment = await normalizeAssigneeDepartment(step);
    if (fromRole && fromRole === step.role) {
      if (!isWorkflowOfficeUnitRole(step.role)) {
        throw new ValidationError('Vai trò nguồn và vai trò đích trong một bước phải khác nhau');
      }
      const prevDept =
        index === 0
          ? null
          : String(sanitized[index - 1].assigneeDepartment || '')
              .trim()
              .replace(/\s+/g, ' ')
              .toLowerCase();
      const currDept = String(assigneeDepartment || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
      if (prevDept && currDept && prevDept === currDept) {
        throw new ValidationError(
          'Hai bước liên tiếp không thể cùng vai trò và cùng phòng/trung tâm',
        );
      }
    }
    const label = WORKFLOW_APPROVER_ROLES.find((r) => r.value === step.role)?.label;
    const deadlineDays = normalizeDeadlineDays(step.deadlineDays);
    normalized.push({
      stepOrder: index + 1,
      stepName: buildStepName(step, label, assigneeDepartment),
      role: step.role,
      fromRole: fromRole || null,
      assigneeDepartment,
      action: step.action || 'approve',
      isRequired: step.isRequired !== false,
      allowReject: step.allowReject !== false,
      allowReturn: step.allowReturn !== false,
      allowSign: step.allowSign !== false,
      requiresSignature: step.requiresSignature === true,
      signatureMode:
        step.signatureMode === 'initial'
          ? 'initial'
          : step.signatureMode === 'official'
            ? 'official'
            : null,
      returnTo: step.returnTo === 'previous' ? 'previous' : 'student',
      deadlineDays,
    });
  }
  return normalized;
};

/** Workflow gắn riêng mẫu đơn — phải có ít nhất 1 bước ký/duyệt. */
const findFormOwnedWorkflow = async (loaiDonId) => {
  if (!loaiDonId) return null;
  const loaiDon = await workflowRepository.findLoaiDonById(loaiDonId);
  let workflow = null;
  if (loaiDon?.workflowId) {
    workflow = await workflowRepository.findWorkflowById(loaiDon.workflowId);
  }
  if (!workflow?.steps?.length) {
    workflow = await workflowRepository.findWorkflowByLoaiDonId(loaiDonId);
  }
  if (!workflow?.steps?.length) return null;
  return workflow;
};

export const getDefaultWorkflow = async () => {
  let workflow = await workflowRepository.findDefaultWorkflow();
  if (!workflow) {
    workflow = await workflowRepository.createWorkflow({
      name: 'Quy trình mặc định',
      isDefault: true,
      isActive: true,
      steps: DEFAULT_WORKFLOW_STEPS,
    });
  }
  return workflow;
};

export const updateDefaultWorkflow = async (steps) => {
  const workflow = await getDefaultWorkflow();
  workflow.steps = await normalizeSteps(steps);
  await workflow.save();
  return workflow;
};

/**
 * Lấy quy trình của mẫu đơn.
 * Không fallback im lặng sang quy trình mặc định 3 bước.
 */
export const resolveWorkflowForLoaiDon = async (loaiDonId) => {
  if (!loaiDonId) {
    throw new ValidationError(
      'Hồ sơ thiếu biểu mẫu — không xác định được quy trình phê duyệt',
    );
  }

  const owned = await findFormOwnedWorkflow(loaiDonId);
  if (owned) return owned;

  throw new ValidationError(
    'Biểu mẫu chưa cấu hình quy trình riêng. Vào «Quản lý quy trình» để thêm ít nhất một bước duyệt/ký.',
  );
};

const assertCanHandle = async (workflow, instance, userLike) => {
  if (instance.status === 'cancelled') {
    throw new ForbiddenError('Hồ sơ đã được sinh viên hủy, không thể xử lý tiếp');
  }
  if (instance.status === 'completed') {
    throw new ForbiddenError('Hồ sơ đã hoàn tất, không thể xử lý tiếp');
  }
  if (instance.status === 'rejected') {
    throw new ForbiddenError('Hồ sơ đã bị từ chối, không thể xử lý tiếp');
  }

  const user = await loadStaffUser(userLike);
  if (!user) {
    throw new ForbiddenError('Không xác định được tài khoản xử lý');
  }

  const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);
  if (!currentStep) {
    throw new ValidationError('Không xác định được bước quy trình hiện tại');
  }

  let file = instance.generatedFileId;
  if (!file || typeof file !== 'object' || !file.submittedBy || typeof file.submittedBy !== 'object') {
    const fileId = file?._id || file || instance.generatedFileId;
    file = await GeneratedFile.findById(fileId).populate(
      'submittedBy',
      'fullName email role khoaId boMonId lopId giangVienId studentId sinhVienId',
    );
  }

  if (file?.trangThai === 'da_huy') {
    throw new ForbiddenError('Hồ sơ đã được sinh viên hủy, không thể xử lý tiếp');
  }
  if (file?.trangThai === 'da_duyet') {
    throw new ForbiddenError('Hồ sơ đã hoàn tất, không thể xử lý tiếp');
  }

  if (!(await userCanHandleWorkflowStep(user, currentStep, file))) {
    throw new ForbiddenError('Tài khoản không có quyền xử lý bước này trong quy trình');
  }

  if (!(await isSubmissionInApproverScope(user, file, currentStep))) {
    throw new ForbiddenError('Hồ sơ này không thuộc phạm vi khoa/bộ môn/đơn vị phụ trách');
  }

  return currentStep;
};

const BULK_ISSUE_STEP1_ROLES = new Set([
  ROLES.PHONG_ASSISTANT,
  ROLES.STUDENT_AFFAIRS,
  ROLES.OFFICE_STAFF,
]);

/**
 * Khi Chuyên viên phòng (hoặc Admin) lập danh sách cấp đơn đồng loạt:
 * nếu Bước 1 của quy trình là bước rà soát/kiểm tra của Chuyên viên phòng (không bắt buộc ký số)
 * và phía sau còn Bước 2 (VD: Trưởng phòng ký nháy → Ban Giám hiệu ký chính thức),
 * tự động ghi nhận hoàn tất Bước 1 và chuyển thẳng lô hồ sơ sang Bước 2.
 */
export const resolveBulkIssueAutoAdvance = (workflow, actor) => {
  const step1 = getCurrentStepDef(workflow, 1);
  if (!step1) {
    return {
      shouldAutoAdvance: false,
      completedStep: null,
      nextStep: null,
      nextStepOrder: 1,
    };
  }

  const actorId = actor?.id || actor?._id || null;
  const actorRole = actor?.role || null;
  const canAutoComplete =
    Boolean(actorId) &&
    (actorRole === ROLES.ADMIN || BULK_ISSUE_STEP1_ROLES.has(actorRole));

  const nextInfo = getNextStep(workflow, { currentStepOrder: 1 }, 'approve');
  const step1IsSpecialistReview =
    BULK_ISSUE_STEP1_ROLES.has(step1.role) && step1.requiresSignature !== true;

  if (canAutoComplete && step1IsSpecialistReview && nextInfo?.step) {
    return {
      shouldAutoAdvance: true,
      completedStep: step1,
      nextStep: nextInfo.step,
      nextStepOrder: nextInfo.stepOrder,
    };
  }

  return {
    shouldAutoAdvance: false,
    completedStep: null,
    nextStep: step1,
    nextStepOrder: 1,
  };
};

export const startWorkflowForGeneratedFile = async (generatedFileId, userId, options = {}) => {
  // [SHARED-BE] Khởi chạy quy trình theo mẫu đơn (admin set) khi sinh viên gửi đơn
  const existing = await workflowRepository.findInstanceByGeneratedFile(generatedFileId);
  if (existing) return existing;

  // Đồng bộ khoa / bộ môn / lớp cố vấn từ hồ sơ SV → User trước khi định tuyến
  if (!options.skipOrgSync) {
    await ensureSubmitterOrgSynced(userId);
  }

  const file = options.generatedFile || (await GeneratedFile.findById(generatedFileId));
  const workflow =
    options.workflow || (await resolveWorkflowForLoaiDon(file?.loaiDonId || options.loaiDonId));

  if (!workflow?.steps?.length) {
    throw new ValidationError('Chưa cấu hình quy trình phê duyệt');
  }

  const now = options.handledAt ? new Date(options.handledAt) : new Date();
  const autoAdvance = options.autoApproveFirstStepBy
    ? resolveBulkIssueAutoAdvance(workflow, options.autoApproveFirstStepBy)
    : { shouldAutoAdvance: false, completedStep: null, nextStep: getCurrentStepDef(workflow, 1), nextStepOrder: 1 };

  const initialSteps = [];
  let initialStepOrder = 1;

  if (autoAdvance.shouldAutoAdvance && autoAdvance.completedStep) {
    const actorId = options.autoApproveFirstStepBy?.id || options.autoApproveFirstStepBy?._id;
    initialStepOrder = autoAdvance.nextStepOrder;
    initialSteps.push({
      stepOrder: autoAdvance.completedStep.stepOrder || 1,
      stepName:
        autoAdvance.completedStep.stepName ||
        ROLE_LABELS[autoAdvance.completedStep.role] ||
        autoAdvance.completedStep.role,
      assignedRole: autoAdvance.completedStep.role,
      handledBy: actorId,
      action: 'approved',
      comment:
        options.autoApproveComment ||
        'Chuyên viên phòng đã rà soát danh sách và lập đợt cấp đồng loạt',
      handledAt: now,
      signatureId: null,
      batchId: options.batchId || null,
    });
  }

  const instance = await workflowRepository.createInstance({
    generatedFileId,
    workflowId: workflow._id,
    currentStepOrder: initialStepOrder,
    status: 'in_progress',
    steps: initialSteps,
    batchId: options.batchId || file?.batchId || null,
    issuedBy: options.issuedBy || options.autoApproveFirstStepBy?.id || options.autoApproveFirstStepBy?._id || file?.issuedBy || null,
    startedAt: now,
    currentStepEnteredAt: now,
  });

  await workflowRepository.updateGeneratedFileStatus(generatedFileId, 'cho_duyet', {
    submittedBy: userId,
    currentStepOrder: initialStepOrder,
    workflowInstanceId: instance._id,
    ...(options.batchId ? { batchId: options.batchId } : {}),
    ...(options.issuedBy || options.autoApproveFirstStepBy?.id
      ? { issuedBy: options.issuedBy || options.autoApproveFirstStepBy?.id }
      : {}),
  });

  workflowEmail.queueSubmissionCreated(instance, workflow, userId, {
    isBulkIssued: Boolean(options.isBulkIssued || options.autoApproveFirstStepBy),
    autoApprovedStep: autoAdvance.shouldAutoAdvance ? autoAdvance.completedStep : null,
    issuedBy: options.autoApproveFirstStepBy || null,
    suppressStaffNotifications: Boolean(options.suppressStaffNotifications),
  });

  return instance;
};

const OPEN_SUBMISSION_STATUSES = ['cho_duyet', 'tre_han'];
const DEFAULT_VALIDITY_COOLDOWN_DAYS = 60;

const formatVnDateShort = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${vn.getUTCFullYear()}`;
};

/** Kiểm tra sinh viên có bị vướng đơn đang chờ hoặc đang trong thời hạn hiệu lực (mặc định 60 ngày) của cùng loại giấy không. */
export const checkSubmissionCooldown = async (userId, loaiDonId, loaiDon = null) => {
  if (!userId || !loaiDonId) {
    return { allowed: true, reason: null, message: '' };
  }

  const open = await GeneratedFile.findOne({
    submittedBy: userId,
    loaiDonId,
    trangThai: { $in: OPEN_SUBMISSION_STATUSES },
  })
    .select('_id createdAt')
    .lean();

  if (open) {
    return {
      allowed: false,
      reason: 'duplicate_open',
      existingSubmissionId: String(open._id),
      message:
        'Bạn đang có đơn loại này trong quá trình xử lý. Không nộp trùng. Hãy theo dõi tại Hồ sơ của tôi.',
    };
  }

  const formDoc = loaiDon || (await workflowRepository.findLoaiDonById(loaiDonId));
  const validityDays =
    typeof formDoc?.validityDays === 'number' && Number.isFinite(formDoc.validityDays)
      ? formDoc.validityDays
      : DEFAULT_VALIDITY_COOLDOWN_DAYS;

  if (validityDays <= 0) {
    return { allowed: true, reason: null, validityDays: 0, message: '' };
  }

  const latestApproved = await GeneratedFile.findOne({
    submittedBy: userId,
    loaiDonId,
    trangThai: 'da_duyet',
  })
    .sort({ issuedAt: -1, updatedAt: -1, createdAt: -1 })
    .select('_id documentNumber issuedAt updatedAt createdAt')
    .lean();

  if (!latestApproved) {
    return { allowed: true, reason: null, validityDays, message: '' };
  }

  const issuedAt = new Date(
    latestApproved.issuedAt || latestApproved.updatedAt || latestApproved.createdAt,
  );
  const nextAllowedAt = new Date(issuedAt.getTime() + validityDays * 24 * 60 * 60 * 1000);
  const now = new Date();
  if (now.getTime() < nextAllowedAt.getTime()) {
    const remainingDays = Math.max(
      1,
      Math.ceil((nextAllowedAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)),
    );
    return {
      allowed: false,
      reason: 'validity_cooldown',
      validityDays,
      remainingDays,
      lastIssuedAt: issuedAt,
      nextAllowedAt,
      lastDocumentNumber: latestApproved.documentNumber || null,
      existingSubmissionId: String(latestApproved._id),
      message: `Giấy xác nhận loại này đã được cấp ngày ${formatVnDateShort(issuedAt)} và còn giá trị sử dụng trong ${validityDays} ngày (đến ${formatVnDateShort(nextAllowedAt)}). Bạn có thể xin cấp lại sau ${remainingDays} ngày nữa.`,
    };
  }

  return {
    allowed: true,
    reason: null,
    validityDays,
    lastIssuedAt: issuedAt,
    message: '',
  };
};

/** Chặn nộp thêm khi cùng loại đơn đang trong quy trình hoặc còn trong thời hạn hiệu lực (60 ngày). */
export const assertNoDuplicateOpenSubmission = async (userId, loaiDonId, loaiDon = null) => {
  const check = await checkSubmissionCooldown(userId, loaiDonId, loaiDon);
  if (!check.allowed) {
    throw new ValidationError(check.message);
  }
};

/** Hồ sơ đã trả về (nháp) để sinh viên gửi lại trên cùng mã. */
export const findReturnedSubmission = async (userId, loaiDonId) => {
  if (!userId || !loaiDonId) return null;
  return GeneratedFile.findOne({
    submittedBy: userId,
    loaiDonId,
    trangThai: 'nhap',
  }).sort({ updatedAt: -1 });
};

/** Đưa hồ sơ trả về quay lại bước 1, giữ nguyên mã hồ sơ. */
export const resumeReturnedSubmission = async (generatedFileId, userId) => {
  const instance = await workflowRepository.findInstanceByGeneratedFile(generatedFileId);
  if (!instance) {
    return startWorkflowForGeneratedFile(generatedFileId, userId);
  }

  const now = new Date();
  await Signature.updateMany(
    { generatedFileId, status: { $in: ['signed', 'verified', 'pending'] } },
    {
      $set: {
        status: 'superseded',
        'meta.supersededReason': 'resubmitted_by_student',
        'meta.supersededAt': now,
      },
    },
  );
  instance.currentStepOrder = 1;
  instance.status = 'in_progress';
  instance.currentStepEnteredAt = now;
  instance.completedAt = null;
  instance.steps.push({
    stepOrder: 0,
    stepName: 'Sinh viên',
    assignedRole: 'student',
    handledBy: userId,
    action: 'resubmitted',
    comment: 'Sinh viên gửi lại hồ sơ sau khi được trả về',
    handledAt: now,
  });
  await instance.save();

  await workflowRepository.updateGeneratedFileStatus(generatedFileId, 'cho_duyet', {
    submittedBy: userId,
    currentStepOrder: 1,
    workflowInstanceId: instance._id,
  });

  const workflow =
    instance.workflowId && typeof instance.workflowId === 'object' && instance.workflowId.steps
      ? instance.workflowId
      : await workflowRepository.findWorkflowById(instance.workflowId);
  if (workflow) {
    workflowEmail.queueSubmissionCreated(instance, workflow, userId);
  }

  return instance;
};

/** Nhãn bước duyệt hiện tại (sau khi nộp) — dùng cho toast FE sinh viên. */
export const describeCurrentApproverStep = async (instance) => {
  if (!instance) return null;
  const workflow =
    instance.workflowId && typeof instance.workflowId === 'object' && instance.workflowId.steps
      ? instance.workflowId
      : await workflowRepository.findWorkflowById(instance.workflowId);
  const step = getCurrentStepDef(workflow, instance.currentStepOrder);
  if (!step) return null;
  return {
    stepOrder: instance.currentStepOrder,
    stepName: step.stepName || ROLE_LABELS[step.role] || step.role || '',
    role: step.role || '',
  };
};

const mapInstanceToTask = (instance, workflow) => {
  const file = instance.generatedFileId;
  const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);
  const deadlineAt = getStepDeadlineAt(instance, currentStep);
  const isOverdue =
    instance.status === 'overdue' ||
    file?.trangThai === 'tre_han' ||
    (deadlineAt && Date.now() > deadlineAt.getTime());

  let daysRemaining = null;
  if (deadlineAt) {
    const DAY_MS = 24 * 60 * 60 * 1000;
    daysRemaining = Math.ceil((deadlineAt.getTime() - Date.now()) / DAY_MS);
  }

  if (file) {
    const latestStepWithBatch = [...(instance.steps || [])]
      .reverse()
      .find((s) => Boolean(s?.batchId));
    const resolvedBatchId =
      instance.batchId || file.batchId || latestStepWithBatch?.batchId || null;
    const studentCode =
      file?.submittedBy?.studentId ||
      file?.submittedBy?.maSV ||
      file?.studentId ||
      '';
    const rawStepName = currentStep?.stepName || ROLE_LABELS[currentStep?.role] || `Bước ${instance.currentStepOrder}`;
    const conciseStep = formatConciseStepLabel(
      currentStep || rawStepName,
      ROLE_LABELS[currentStep?.role] || `Bước ${instance.currentStepOrder}`,
    );

    return {
      _id: instance._id,
      submissionId: String(file._id),
      submissionCode: String(file._id).slice(-6).toUpperCase(),
      formName: file.tenDon,
      submittedBy: file.tenNguoiGui,
      studentCode,
      batchId: resolvedBatchId,
      isBulkIssued: Boolean(
        file.issuedBy ||
          instance.issuedBy ||
          String(resolvedBatchId || '').startsWith('BULK-ISSUE-'),
      ),
      fileUrl: file.duongDanFile,
      fileMimeType: file.fileMimeType,
      attachments: Array.isArray(file.attachments)
        ? file.attachments.map((att, idx) => ({
            index: idx,
            fileName: att.fileName,
            mimeType: att.mimeType,
            size: att.size,
            label: att.label || 'Minh chứng đính kèm',
          }))
        : [],
      currentStep: conciseStep,
      currentStepFull: rawStepName,
      currentStepRole: currentStep?.role,
      currentStepAction: currentStep?.action || 'approve',
      requiresSignature: currentStep?.requiresSignature === true,
      signatureMode: resolveStepSignatureMode(workflow, currentStep),
      allowSign: currentStep?.allowSign !== false,
      allowReject: currentStep?.allowReject !== false,
      allowReturn: currentStep?.allowReturn !== false,
      returnTo: currentStep?.returnTo === 'previous' ? 'previous' : 'student',
      submittedAt: file.createdAt,
      deadlineDays: currentStep?.deadlineDays ?? null,
      deadlineAt: deadlineAt || null,
      daysRemaining,
      isOverdue: Boolean(isOverdue),
      instanceStatus: instance.status,
      trangThai: file.trangThai,
      tuitionRequired: Boolean(file.tuitionVerification?.required),
      tuitionStatus: file.tuitionVerification?.status || 'not_required',
      tuitionMonthlyFee: file.tuitionVerification?.monthlyFee ?? null,
      tuitionTotalPaidFee: file.tuitionVerification?.totalPaidFee ?? null,
      tuitionMonthlyFeeText: file.tuitionVerification?.monthlyFeeText || '',
      tuitionTotalPaidFeeText: file.tuitionVerification?.totalPaidFeeText || '',
      tuitionExportedAt: file.tuitionVerification?.exportedAt || null,
      tuitionUpdatedAt: file.tuitionVerification?.updatedAt || null,
    };
  }

  return null;
};

export const getPendingTasks = async (userLike) => {
  const user = await loadStaffUser(userLike);
  if (!user) return [];

  const instances = await workflowRepository.findActiveInstances();
  const tasks = [];

  for (const instance of instances) {
    const workflow = instance.workflowId || (await workflowRepository.findWorkflowById(instance.workflowId));
    if (!workflow) continue;

    await applyOverdueIfNeeded(instance, workflow);

    const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);
    if (!currentStep) continue;

    const file = instance.generatedFileId;
    if (!(await userCanHandleWorkflowStep(user, currentStep, file))) continue;
    if (!(await isSubmissionInApproverScope(user, file, currentStep))) continue;

    const task = mapInstanceToTask(instance, workflow);
    if (task) tasks.push(task);
  }

  return tasks;
};

/**
 * Overview đơn trong phạm vi khoa/bộ môn cho trưởng khoa / trưởng bộ môn:
 * đang xử lý (kèm bước hiện tại), trễ hạn, đã hủy.
 * Không yêu cầu bước hiện tại phải khớp role của họ.
 */
export const getScopedOverviewForLeader = async (userLike) => {
  const user = await loadStaffUser(userLike);
  if (!user || !isLeaderOverviewRole(user.role)) return [];

  const instances = await workflowRepository.findLeaderOverviewInstances();
  const items = [];

  for (const instance of instances) {
    const workflow = instance.workflowId || (await workflowRepository.findWorkflowById(instance.workflowId));
    if (!workflow) continue;

    const file = instance.generatedFileId;
    if (!file) continue;

    // Chỉ đơn thuộc đúng khoa / bộ môn của lãnh đạo
    if (!(await isSubmissionInApproverScope(user, file))) continue;

    if (instance.status !== 'cancelled') {
      await applyOverdueIfNeeded(instance, workflow);
    }

    const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);
    const deadlineAt = getStepDeadlineAt(instance, currentStep);
    const isOverdue =
      instance.status === 'overdue' ||
      file?.trangThai === 'tre_han' ||
      (deadlineAt &&
        ['pending', 'in_progress', 'overdue'].includes(instance.status) &&
        Date.now() > deadlineAt.getTime());

    let kind = 'in_progress';
    if (instance.status === 'cancelled' || file.trangThai === 'da_huy') {
      kind = 'cancelled';
    } else if (isOverdue) {
      kind = 'overdue';
    }

    const currentStepName =
      kind === 'cancelled'
        ? ''
        : formatConciseStepLabel(currentStep, ROLE_LABELS[currentStep?.role] || currentStep?.role || '');

    items.push({
      submissionId: String(file._id),
      submissionCode: String(file._id).slice(-6).toUpperCase(),
      formName: file.tenDon,
      submittedBy: file.tenNguoiGui || file.submittedBy?.fullName || 'Sinh viên',
      kind,
      instanceStatus: instance.status,
      trangThai: file.trangThai,
      currentStep: currentStepName,
      currentStepRole: currentStep?.role || null,
      cancelReason: file.cancelReason || '',
      updatedAt: instance.updatedAt || file.updatedAt || file.createdAt,
      isOverdue: kind === 'overdue',
    });
  }

  // Ưu tiên: trễ hạn → đang xử lý → đã hủy; trong nhóm theo updatedAt mới nhất
  const kindOrder = { overdue: 0, in_progress: 1, cancelled: 2 };
  items.sort((a, b) => {
    const ko = (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9);
    if (ko !== 0) return ko;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  return items.slice(0, 80);
};

/**
 * Theo dõi đơn đơn vị cho trợ lý (chỉ đọc): chờ trưởng / quá hạn / sắp quá hạn / đã hoàn tất.
 * @param {string} [filter] waiting_leader | overdue | due_soon | completed | all
 */
export const getAssistantMonitor = async (userLike, filter = 'all', { limit = 150 } = {}) => {
  const user = await loadStaffUser(userLike);
  if (!user || !isAssistantOverviewRole(user.role)) {
    throw new ForbiddenError('Chỉ chuyên viên khoa / phòng / trung tâm được xem danh sách theo dõi');
  }

  const instances = await workflowRepository.findAssistantMonitorInstances();
  const items = [];
  const now = Date.now();

  for (const instance of instances) {
    const workflow = instance.workflowId || (await workflowRepository.findWorkflowById(instance.workflowId));
    if (!workflow) continue;
    const file = instance.generatedFileId;
    if (!file) continue;

    if (!(await isSubmissionInAssistantUnitScope(user, file, workflow))) continue;

    if (['pending', 'in_progress', 'overdue'].includes(instance.status)) {
      await applyOverdueIfNeeded(instance, workflow);
    }

    const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);
    const deadlineAt = getStepDeadlineAt(instance, currentStep);
    const waitingLeader = isWaitingLeaderStepForAssistant(user, currentStep);
    const isActive = ['pending', 'in_progress', 'overdue'].includes(instance.status);
    const isOverdue =
      isActive &&
      (instance.status === 'overdue' ||
        file?.trangThai === 'tre_han' ||
        (deadlineAt && now > deadlineAt.getTime()));
    const isDueSoon =
      isActive &&
      waitingLeader &&
      !isOverdue &&
      deadlineAt &&
      deadlineAt.getTime() - now <= ASSISTANT_DUE_SOON_MS &&
      deadlineAt.getTime() > now;
    const isRejected = instance.status === 'rejected' || file?.trangThai === 'tu_choi';
    const isCompleted = !isRejected && (instance.status === 'completed' || file?.trangThai === 'da_duyet');

    let kind = 'in_progress';
    if (instance.status === 'cancelled' || file.trangThai === 'da_huy') kind = 'cancelled';
    else if (isRejected) kind = 'rejected';
    else if (isCompleted) kind = 'completed';
    else if (isOverdue) kind = 'overdue';
    else if (isDueSoon) kind = 'due_soon';
    else if (waitingLeader) kind = 'waiting_leader';

    const item = {
      submissionId: String(file._id),
      submissionCode: String(file._id).slice(-6).toUpperCase(),
      formName: file.tenDon,
      submittedBy: file.tenNguoiGui || file.submittedBy?.fullName || 'Sinh viên',
      fileUrl: file.duongDanFile || '',
      kind,
      instanceStatus: instance.status,
      trangThai: file.trangThai,
      currentStep:
        kind === 'cancelled'
          ? ''
          : kind === 'completed'
            ? 'Đã hoàn tất'
            : kind === 'rejected'
              ? 'Đã từ chối'
              : formatConciseStepLabel(currentStep, ROLE_LABELS[currentStep?.role] || currentStep?.role || ''),
      currentStepRole: currentStep?.role || null,
      deadlineAt: deadlineAt || null,
      waitingLeader,
      isOverdue: Boolean(isOverdue),
      isDueSoon: Boolean(isDueSoon),
      updatedAt: instance.updatedAt || file.updatedAt || file.createdAt,
      completedAt: instance.completedAt || null,
      canPrint: Boolean(file.duongDanFile),
      canSign: false,
    };

    const f = String(filter || 'all');
    if (f === 'waiting_leader' && !(waitingLeader && isActive)) continue;
    if (f === 'overdue' && !isOverdue) continue;
    if (f === 'due_soon' && !isDueSoon) continue;
    if (f === 'completed' && kind !== 'completed') continue;
    if (f === 'rejected' && kind !== 'rejected') continue;
    if (f === 'all') {
      // keep
    }

    items.push(item);
  }

  const kindOrder = {
    overdue: 0,
    due_soon: 1,
    waiting_leader: 2,
    in_progress: 3,
    completed: 4,
    rejected: 5,
    cancelled: 6,
  };
  items.sort((a, b) => {
    const ko = (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9);
    if (ko !== 0) return ko;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  return limit > 0 ? items.slice(0, limit) : items;
};

/** Thống kê dashboard cho trợ lý — phục vụ nhắc trưởng ký */
export const getAssistantDashboardStats = async (userLike) => {
  const [items, myPendingTasks] = await Promise.all([
    getAssistantMonitor(userLike, 'all', { limit: 0 }),
    userLike?.role === ROLES.PHONG_ASSISTANT ? getPendingTasks(userLike) : Promise.resolve([]),
  ]);
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const waitingLeader = items.filter(
    (i) => i.waitingLeader && ['waiting_leader', 'due_soon', 'overdue', 'in_progress'].includes(i.kind),
  ).length;
  const overdue = items.filter((i) => i.isOverdue).length;
  const dueSoon = items.filter((i) => i.isDueSoon).length;
  const completedThisMonth = items.filter((i) => {
    if (i.kind !== 'completed') return false;
    const at = i.completedAt || i.updatedAt;
    return at && new Date(at) >= monthStart;
  }).length;

  const remindList = items
    .filter((i) => i.isOverdue || i.isDueSoon || i.kind === 'waiting_leader')
    .slice(0, 8);

  return {
    myPendingCount: myPendingTasks.length,
    waitingLeader,
    overdue,
    dueSoon,
    completedThisMonth,
    totalInScope: items.length,
    remindList,
  };
};

const PROCEDURE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

/**
 * Báo cáo thống kê theo phạm vi đơn vị trợ lý (khoa / phòng / trung tâm).
 * @param {{ from?: string, to?: string }} [query]
 */
export const getAssistantUnitReport = async (userLike, query = {}) => {
  const user = await loadStaffUser(userLike);
  if (!user || !isAssistantOverviewRole(user.role)) {
    throw new ForbiddenError('Chỉ chuyên viên khoa / phòng / trung tâm được xem thống kê đơn vị');
  }

  const from = query.from ? new Date(query.from) : null;
  const to = query.to ? new Date(query.to) : null;
  const fromOk = from && !Number.isNaN(from.getTime()) ? from : null;
  const toOk = to && !Number.isNaN(to.getTime()) ? to : null;

  let items = await getAssistantMonitor(user, 'all', { limit: 0 });
  if (fromOk || toOk) {
    items = items.filter((item) => {
      const at = new Date(item.completedAt || item.updatedAt || 0);
      if (Number.isNaN(at.getTime())) return false;
      if (fromOk && at < fromOk) return false;
      if (toOk && at > toOk) return false;
      return true;
    });
  }

  const waitingLeader = items.filter(
    (i) =>
      i.waitingLeader &&
      ['waiting_leader', 'due_soon', 'overdue', 'in_progress'].includes(i.kind),
  ).length;
  const overdue = items.filter((i) => i.isOverdue || i.kind === 'overdue').length;
  const dueSoon = items.filter((i) => i.isDueSoon || i.kind === 'due_soon').length;
  const completed = items.filter((i) => i.kind === 'completed').length;
  const rejected = items.filter((i) => i.kind === 'rejected').length;
  const cancelled = items.filter((i) => i.kind === 'cancelled').length;
  const inProgress = items.filter((i) => i.kind === 'in_progress').length;
  const total = items.length;
  const completionRate = total > 0 ? Math.round((completed / total) * 1000) / 10 : 0;
  const overdueRate = total > 0 ? Math.round((overdue / total) * 1000) / 10 : 0;

  const byStatus = [
    { status: 'waiting_leader', label: 'Chờ lãnh đạo ký', count: waitingLeader },
    { status: 'overdue', label: 'Quá hạn', count: overdue },
    { status: 'due_soon', label: 'Sắp quá hạn', count: dueSoon },
    { status: 'in_progress', label: 'Đang xử lý', count: inProgress },
    { status: 'completed', label: 'Đã hoàn tất', count: completed },
    { status: 'rejected', label: 'Từ chối', count: rejected },
    { status: 'cancelled', label: 'Đã hủy', count: cancelled },
  ].filter((row) => row.count > 0 || ['waiting_leader', 'overdue', 'completed'].includes(row.status));

  const procedureMap = new Map();
  for (const item of items) {
    const name = item.formName || 'Không rõ';
    if (!procedureMap.has(name)) {
      procedureMap.set(name, { name, value: 0, completed: 0, overdue: 0, waitingLeader: 0 });
    }
    const row = procedureMap.get(name);
    row.value += 1;
    if (item.kind === 'completed') row.completed += 1;
    if (item.isOverdue || item.kind === 'overdue') row.overdue += 1;
    if (item.waitingLeader || item.kind === 'waiting_leader' || item.kind === 'due_soon') {
      row.waitingLeader += 1;
    }
  }
  const byProcedure = [...procedureMap.values()]
    .map((row, index) => ({
      ...row,
      percentage: row.value > 0 ? Math.round((row.completed / row.value) * 1000) / 10 : 0,
      color: PROCEDURE_COLORS[index % PROCEDURE_COLORS.length],
    }))
    .sort((a, b) => b.value - a.value);

  const monthMap = new Map();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthMap.set(key, {
      month: `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`,
      key,
      requests: 0,
      completed: 0,
      overdue: 0,
    });
  }
  for (const item of items) {
    const at = new Date(item.completedAt || item.updatedAt || 0);
    if (Number.isNaN(at.getTime())) continue;
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;
    const bucket = monthMap.get(key);
    if (!bucket) continue;
    bucket.requests += 1;
    if (item.kind === 'completed') bucket.completed += 1;
    if (item.isOverdue || item.kind === 'overdue') bucket.overdue += 1;
  }
  const monthly = [...monthMap.values()].map(({ key: _k, ...rest }) => rest);

  const topRemind = items
    .filter((i) => i.isOverdue || i.isDueSoon || i.kind === 'waiting_leader')
    .slice(0, 12)
    .map((i) => ({
      submissionId: i.submissionId,
      submissionCode: i.submissionCode,
      formName: i.formName,
      submittedBy: i.submittedBy,
      kind: i.kind,
      currentStep: i.currentStep,
      deadlineAt: i.deadlineAt,
      updatedAt: i.updatedAt,
    }));

  const scopeLabel =
    user.role === ROLES.KHOA_ASSISTANT
      ? user.faculty || 'Theo khoa được gán'
      : user.department || 'Theo phòng/trung tâm được gán';

  return {
    mode: 'assistant',
    scopeLabel,
    role: user.role,
    summary: {
      total,
      waitingLeader,
      overdue,
      dueSoon,
      inProgress,
      completed,
      rejected,
      cancelled,
      completionRate,
      overdueRate,
    },
    byStatus,
    byProcedure,
    monthly,
    topRemind,
    range: {
      from: fromOk ? fromOk.toISOString() : null,
      to: toOk ? toOk.toISOString() : null,
    },
  };
};

const escapeCsvCell = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (text.includes(',') || text.includes('"') || text.includes('\n') || text.includes('\r')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

export const exportAssistantUnitReport = async (userLike, query = {}) => {
  const stats = await getAssistantUnitReport(userLike, query);
  const lines = [
    'Loại,Chỉ số,Giá trị',
    `Phạm vi,Đơn vị,${escapeCsvCell(stats.scopeLabel)}`,
    `Tổng quan,Tổng hồ sơ,${stats.summary.total}`,
    `Tổng quan,Chờ lãnh đạo ký,${stats.summary.waitingLeader}`,
    `Tổng quan,Quá hạn,${stats.summary.overdue}`,
    `Tổng quan,Sắp quá hạn,${stats.summary.dueSoon}`,
    `Tổng quan,Đang xử lý,${stats.summary.inProgress}`,
    `Tổng quan,Đã hoàn tất,${stats.summary.completed}`,
    `Tổng quan,Đã hủy,${stats.summary.cancelled}`,
    `Tổng quan,Tỷ lệ hoàn tất (%),${stats.summary.completionRate}`,
    `Tổng quan,Tỷ lệ quá hạn (%),${stats.summary.overdueRate}`,
    '',
    'Trạng thái,Số lượng',
    ...stats.byStatus.map((s) => `${escapeCsvCell(s.label)},${s.count}`),
    '',
    'Thủ tục,Tổng,Hoàn tất,Quá hạn,Chờ lãnh đạo ký,Tỷ lệ hoàn tất (%)',
    ...stats.byProcedure.map(
      (p) =>
        `${escapeCsvCell(p.name)},${p.value},${p.completed},${p.overdue},${p.waitingLeader},${p.percentage}`,
    ),
    '',
    'Tháng,Trong phạm vi,Hoàn tất,Quá hạn',
    ...stats.monthly.map((m) => `${escapeCsvCell(m.month)},${m.requests},${m.completed},${m.overdue}`),
  ];
  return `\uFEFF${lines.join('\n')}`;
};

const ACTION_LABELS = {
  approved: 'Đã duyệt',
  signed: 'Đã ký số',
  hand_signed: 'Đã ký tay',
  rejected: 'Đã từ chối',
  returned: 'Đã trả về',
  withdrawn: 'SV đã hủy',
};

export const getProcessedTasks = async (user) => {
  const instances = await workflowRepository.findInstancesHandledByUser(user.id);
  const tasks = [];
  const seen = new Set();

  // Tải trước tên người từ chối cho các hồ sơ bị từ chối ở bước sau
  const rejectorIds = [
    ...new Set(
      instances
        .flatMap((inst) => inst.steps || [])
        .filter((s) => s.action === 'rejected' && s.handledBy)
        .map((s) => String(s.handledBy?._id || s.handledBy)),
    ),
  ];
  const rejectorMap = new Map();
  if (rejectorIds.length) {
    const rejectors = await User.find({ _id: { $in: rejectorIds } })
      .select('_id fullName role')
      .lean();
    for (const r of rejectors) {
      rejectorMap.set(String(r._id), r);
    }
  }

  for (const instance of instances) {
    const workflow = instance.workflowId;
    if (!workflow) continue;

    const mySteps = instance.steps
      .filter((s) => s.handledBy?.toString() === user.id)
      .sort((a, b) => new Date(b.handledAt) - new Date(a.handledAt));

    const latest = mySteps[0];
    if (!latest) continue;

    const dedupeKey = String(instance._id);
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const base = mapInstanceToTask(instance, workflow);
    if (!base) continue;

    const file = instance.generatedFileId;
    const studentCode =
      file?.submittedBy?.studentId ||
      file?.submittedBy?.maSV ||
      file?.studentId ||
      '';
    const studentName =
      file?.tenNguoiGui || file?.submittedBy?.fullName || base.submittedBy || '';
    const downloadFileName = buildStructuredSubmissionFileName({
      studentCode,
      studentName,
      formName: base.formName,
      submissionCode: base.submissionCode,
      ext: 'pdf',
    });

    const activeStepDef =
      instance.status === 'in_progress' || instance.status === 'overdue' || instance.status === 'pending'
        ? getCurrentStepDef(workflow, instance.currentStepOrder)
        : null;
    const rejectedEntry =
      instance.status === 'rejected'
        ? [...(instance.steps || [])].reverse().find((s) => s.action === 'rejected') || null
        : null;
    const rejectorUser = rejectedEntry?.handledBy
      ? rejectorMap.get(String(rejectedEntry.handledBy?._id || rejectedEntry.handledBy))
      : null;

    tasks.push({
      ...base,
      studentCode,
      batchId: latest.batchId || instance.batchId || file?.batchId || null,
      downloadFileName,
      myAction: ACTION_LABELS[latest.action] || latest.action,
      myActionRaw: latest.action,
      myActionAt: latest.handledAt,
      instanceStatus: instance.status,
      documentNumber: file?.documentNumber || null,
      verifyToken: file?.verifyToken || null,
      currentStepName: activeStepDef
        ? formatConciseStepLabel(activeStepDef, ROLE_LABELS[activeStepDef.role] || '')
        : null,
      rejectedStepName: rejectedEntry?.stepName
        ? formatConciseStepLabel(rejectedEntry.stepName, ROLE_LABELS[rejectedEntry.assignedRole] || '')
        : null,
      rejectedByName: rejectorUser?.fullName || null,
      rejectedReason: rejectedEntry?.comment || null,
      rejectedAt: rejectedEntry?.handledAt || null,
    });
  }

  return tasks;
};

/**
 * Đóng gói ZIP đồng loạt các file PDF đã xử lý bởi cán bộ (hoặc Admin)
 * với tên file chuẩn `{MSSV}_{Ho_Ten_SV}_{Loai_Don}_{MaHoSo}.pdf`.
 */
export const buildProcessedZipArchive = async (
  user,
  { submissionIds = [], prefix = 'Lo_Ky_So' } = {},
) => {
  const ids = [...new Set((submissionIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (!ids.length) {
    throw new ValidationError('Vui lòng chọn ít nhất một hồ sơ để tải về');
  }
  if (ids.length > 100) {
    throw new ValidationError('Mỗi lần tải đồng loạt tối đa 100 hồ sơ');
  }

  const query =
    user?.role === ROLES.ADMIN
      ? { generatedFileId: { $in: ids } }
      : { generatedFileId: { $in: ids }, 'steps.handledBy': user.id };

  const instances = await WorkflowInstance.find(query)
    .populate({
      path: 'generatedFileId',
      populate: { path: 'submittedBy', select: 'fullName studentId maSV lopHoc' },
    })
    .lean();

  if (!instances.length) {
    throw new NotFoundError('Không tìm thấy hồ sơ hợp lệ để tải xuống');
  }

  const instanceBySubId = new Map(
    instances
      .filter((inst) => inst.generatedFileId?._id)
      .map((inst) => [String(inst.generatedFileId._id), inst]),
  );

  const zip = new PizZip();
  const usedNames = new Set();
  const formNames = new Set();
  let latestHandledAt = null;
  let includedCount = 0;
  let skippedCount = 0;

  for (const id of ids) {
    const inst = instanceBySubId.get(id);
    const file = inst?.generatedFileId;
    if (!file?.duongDanFile) {
      skippedCount += 1;
      continue;
    }

    let pdfBuffer;
    try {
      pdfBuffer = await readStoredFileBuffer(file.duongDanFile);
    } catch {
      skippedCount += 1;
      continue;
    }

    const submissionCode = String(file._id).slice(-6).toUpperCase();
    const studentCode = file.submittedBy?.studentId || file.submittedBy?.maSV || file.studentId || '';
    const studentName = file.tenNguoiGui || file.submittedBy?.fullName || '';
    const formName = file.tenDon || '';
    if (formName) formNames.add(formName);

    const myStep = [...(inst.steps || [])]
      .filter((s) => s.handledBy?.toString() === String(user.id))
      .sort((a, b) => new Date(b.handledAt) - new Date(a.handledAt))[0];
    const ts = myStep?.handledAt || inst.updatedAt || file.updatedAt;
    if (ts && (!latestHandledAt || new Date(ts) > new Date(latestHandledAt))) {
      latestHandledAt = ts;
    }

    let entryName = buildStructuredSubmissionFileName({
      studentCode,
      studentName,
      formName,
      submissionCode,
      ext: 'pdf',
    });

    if (usedNames.has(entryName.toLowerCase())) {
      const dotIdx = entryName.lastIndexOf('.');
      const stem = dotIdx > 0 ? entryName.slice(0, dotIdx) : entryName;
      const ext = dotIdx > 0 ? entryName.slice(dotIdx) : '';
      let suffix = 2;
      while (usedNames.has(`${stem}_${suffix}${ext}`.toLowerCase())) {
        suffix += 1;
      }
      entryName = `${stem}_${suffix}${ext}`;
    }

    usedNames.add(entryName.toLowerCase());
    zip.file(entryName, pdfBuffer);
    includedCount += 1;
  }

  if (includedCount === 0) {
    throw new NotFoundError('Không đọc được tệp PDF nào trong danh sách hồ sơ đã chọn');
  }

  const zipBuffer = zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
  const singleFormName = formNames.size === 1 ? [...formNames][0] : '';
  const zipFileName = buildBatchZipFileName({
    prefix,
    formName: singleFormName,
    count: includedCount,
    timestamp: latestHandledAt || new Date(),
  });

  return {
    buffer: zipBuffer,
    fileName: zipFileName,
    includedCount,
    skippedCount,
  };
};

const resolveInstance = async (fileOrSubmissionId) => {
  let instance = await workflowRepository.findInstanceByGeneratedFile(fileOrSubmissionId);
  if (!instance) {
    instance = await workflowRepository.findInstanceById(fileOrSubmissionId);
  }
  if (!instance) throw new NotFoundError('Không tìm thấy quy trình cho hồ sơ này');
  return instance;
};

const BULK_MAX_ITEMS = 50;

/**
 * Duyệt / ký / từ chối hàng loạt.
 * - Với VNPT SmartCA live và >= 2 hồ sơ: gom toàn bộ hash vào MỘT giao dịch ký lô (1 lần xác nhận trên app SmartCA).
 * - Các chế độ khác (duyệt thường / ký tay / từ chối): xử lý tuần tự từng hồ sơ.
 * Trả về { success[], failed[] } để FE hiện kết quả từng mã.
 */
export const bulkProcess = async (
  user,
  { submissionIds = [], action = 'approve', comment, signature } = {},
  auditContext = {},
) => {
  const ids = [...new Set((submissionIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (!ids.length) {
    throw new ValidationError('Vui lòng chọn ít nhất một hồ sơ');
  }
  if (ids.length > BULK_MAX_ITEMS) {
    throw new ValidationError(`Mỗi lần xử lý tối đa ${BULK_MAX_ITEMS} hồ sơ`);
  }

  if (!['handwritten', 'sign', 'reject', 'approve'].includes(action)) {
    throw new ValidationError(`Thao tác hàng loạt không hợp lệ: "${action}"`);
  }
  const processAction = action;

  const success = [];
  const failed = [];
  let batchId = null;
  if (ids.length > 1) {
    // Nếu toàn bộ hồ sơ đã thuộc chung 1 lô (vd lô cấp đồng loạt), giữ nguyên mã lô xuyên suốt các bước
    const existingInstances = await WorkflowInstance.find({ generatedFileId: { $in: ids } })
      .select('batchId generatedFileId')
      .lean();
    const existingBatchIds = [...new Set(existingInstances.map((i) => i.batchId).filter(Boolean))];
    batchId =
      existingBatchIds.length === 1 && existingInstances.length === ids.length
        ? existingBatchIds[0]
        : `BATCH-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  }
  const batchHandledAt = new Date();
  const suppressStaffNotifications = ids.length > 1 && processAction !== 'reject';
  const batchOutcomes = [];

  const dispatchBatchSummaryNotification = async () => {
    if (!suppressStaffNotifications || !batchOutcomes.length) return;
    // Nhóm kết quả theo (isFinal, nextStepOrder, formName) để gửi 1 thông báo gọn cho từng nhóm
    const groups = new Map();
    for (const outcome of batchOutcomes) {
      const key = `${outcome.isFinal ? 'FINAL' : outcome.nextStepDef?.stepOrder || 'NEXT'}::${outcome.formName || ''}`;
      if (!groups.has(key)) {
        groups.set(key, {
          sampleFile: outcome.file,
          completedStep: outcome.completedStep,
          nextStepDef: outcome.nextStepDef,
          formName: outcome.formName,
          isFinal: outcome.isFinal,
          count: 0,
          initiatorIds: new Set(),
          priorApproverIds: new Set(),
        });
      }
      const g = groups.get(key);
      g.count += 1;
      if (outcome.issuedBy) g.initiatorIds.add(String(outcome.issuedBy));
      for (const uid of outcome.priorApproverIds || []) {
        g.priorApproverIds.add(String(uid));
      }
    }
    for (const g of groups.values()) {
      workflowEmail.queueBatchStepAdvanced({
        sampleFile: g.sampleFile,
        completedStep: g.completedStep,
        nextStepDef: g.nextStepDef,
        formName: g.formName,
        count: g.count,
        actor: user,
        isFinal: g.isFinal,
        initiatorIds: [...g.initiatorIds],
        priorApproverIds: [...g.priorApproverIds],
      });
    }
  };

  // Ký lô 1 lần xác nhận trên VNPT SmartCA khi chọn từ 2 hồ sơ trở lên (gồm cả mã mô phỏng demo)
  if (processAction === 'sign' && signature?.provider === 'smartca_vnpt' && ids.length > 1) {
    const { isVnptSmartCaConfigured } = await import('../signatures/vnptSmartCa.client.js');
    const { isDemoSmartCaUserId } = await import('../signatures/caAdapter.js');
    let useBatchSmartCa =
      isVnptSmartCaConfigured() || isDemoSmartCaUserId(signature?.smartCaUsername);
    if (!useBatchSmartCa && user?.id) {
      const staffSmartCa = await User.findById(user.id).select('smartCaUserId').lean();
      useBatchSmartCa = isDemoSmartCaUserId(staffSmartCa?.smartCaUserId);
    }
    if (useBatchSmartCa) {
      const { signSubmissionsBatch } = await import('../signatures/signature.service.js');
      const batch = await signSubmissionsBatch(ids, user, {
        ...signature,
        comment,
        skipAudit: true,
        auditContext,
      });

      failed.push(...batch.failed);

      for (const [id, preSignedResult] of batch.signedBySubmissionId.entries()) {
        try {
          const res = await approve(
            id,
            user,
            {
              comment,
              signature,
              action: 'sign',
              preSignedResult,
              batchId,
              handledAt: batchHandledAt,
              suppressStaffNotifications,
            },
            auditContext,
          );
          if (res?.notificationMeta) batchOutcomes.push(res.notificationMeta);
          success.push({ submissionId: id });
        } catch (err) {
          failed.push({
            submissionId: id,
            message: err?.message || 'Cập nhật bước quy trình sau khi ký thất bại',
          });
        }
      }

      await dispatchBatchSummaryNotification();

      return {
        total: ids.length,
        successCount: success.length,
        failedCount: failed.length,
        success,
        failed,
        batchId,
        batchSmartCaMode: 'single_transaction',
        transactionIds: batch.transactionIds || [],
      };
    }
  }

  for (const id of ids) {
    try {
      if (processAction === 'reject') {
        await reject(id, user, { comment, batchId, handledAt: batchHandledAt }, auditContext);
      } else {
        const res = await approve(
          id,
          user,
          {
            comment,
            signature,
            action: processAction,
            batchId,
            handledAt: batchHandledAt,
            suppressStaffNotifications,
          },
          auditContext,
        );
        if (res?.notificationMeta) batchOutcomes.push(res.notificationMeta);
      }
      success.push({ submissionId: id });
    } catch (err) {
      failed.push({
        submissionId: id,
        message: err?.message || 'Xử lý thất bại',
      });
    }
  }

  await dispatchBatchSummaryNotification();

  return {
    total: ids.length,
    successCount: success.length,
    failedCount: failed.length,
    success,
    failed,
    batchId,
    batchSmartCaMode: 'sequential',
  };
};

export const approve = async (
  fileOrSubmissionId,
  user,
  {
    comment,
    signature,
    action: requestedAction,
    preSignedResult,
    batchId = null,
    handledAt = null,
    suppressStaffNotifications = false,
  } = {},
  auditContext = {},
) => {
  const instance = await resolveInstance(fileOrSubmissionId);
  const workflow = instance.workflowId || (await workflowRepository.findWorkflowById(instance.workflowId));
  if (!workflow) throw new NotFoundError('Workflow not found');

  const currentStep = await assertCanHandle(workflow, instance, user);

  // Chặn duyệt khi biểu mẫu yêu cầu Phòng KH-TC xác nhận học phí nhưng chưa cập nhật
  if (
    instance.generatedFileId?.tuitionVerification?.required &&
    instance.generatedFileId?.tuitionVerification?.status !== 'updated'
  ) {
    const code = String(instance.generatedFileId._id || '').slice(-6).toUpperCase();
    throw new ValidationError(
      `Hồ sơ ${code} đang chờ Phòng KH-TC xác nhận học phí. Vui lòng xuất/nhập Excel học phí hoặc cập nhật 2 mục học phí trước khi duyệt.`,
    );
  }

  // Hình thức xử lý do tài khoản nội bộ chọn (approve | sign | handwritten)
  const processAction =
    requestedAction === 'handwritten' ||
    requestedAction === 'sign' ||
    signature?.provider
      ? requestedAction === 'handwritten' || signature?.provider === 'handwritten'
        ? 'handwritten'
        : 'sign'
      : 'approve';

  let signatureResult = null;
  const requiresSignature = processAction === 'sign' || processAction === 'handwritten';

  if (currentStep.allowSign === false && requiresSignature) {
    throw new ValidationError('Bước này chỉ kiểm tra trên hệ thống, không ký lên hồ sơ.');
  }
  if (currentStep.requiresSignature === true && !requiresSignature) {
    throw new ValidationError('Bước này phải ký lên hồ sơ (ký số hoặc ký tay) trước khi hoàn tất.');
  }

  if (requiresSignature) {
    if (preSignedResult) {
      signatureResult = preSignedResult;
    } else {
      if (!signature?.provider) {
        throw new ValidationError(
          processAction === 'handwritten'
            ? 'Đã chọn ký tay. Vui lòng vẽ chữ ký hoặc dùng ảnh chữ ký đã lưu.'
            : 'Đã chọn ký số. Vui lòng chọn SmartCA hoặc USB Token và xác thực trước khi duyệt.',
        );
      }
      const { signSubmission } = await import('../signatures/signature.service.js');
      signatureResult = await signSubmission(fileOrSubmissionId, user, {
        ...signature,
        comment,
        skipAudit: true,
      });
    }
  }

  const expectedStepOrder = instance.currentStepOrder;
  const stepRecord = {
    stepOrder: expectedStepOrder,
    stepName: currentStep.stepName,
    assignedRole: currentStep.role,
    handledBy: user.id,
    action:
      processAction === 'handwritten'
        ? 'hand_signed'
        : processAction === 'sign'
          ? 'signed'
          : 'approved',
    comment,
    handledAt: handledAt || new Date(),
    signatureId: signatureResult?.signature?._id || null,
    batchId: batchId || null,
  };

  const nextStep = getNextStep(workflow, instance, 'approve');
  const now = new Date();
  const effectiveBatchId = batchId || instance.batchId || null;
  const atomicUpdate = nextStep
    ? {
        $set: {
          currentStepOrder: nextStep.stepOrder,
          currentStepEnteredAt: now,
          status: 'in_progress',
          ...(effectiveBatchId ? { batchId: effectiveBatchId } : {}),
        },
        $push: { steps: stepRecord },
      }
    : {
        $set: {
          status: 'completed',
          completedAt: now,
          ...(effectiveBatchId ? { batchId: effectiveBatchId } : {}),
        },
        $push: { steps: stepRecord },
      };

  const updatedInstance = await WorkflowInstance.findOneAndUpdate(
    {
      _id: instance._id,
      currentStepOrder: expectedStepOrder,
      status: { $in: ['pending', 'in_progress', 'overdue'] },
    },
    atomicUpdate,
    { new: true },
  );
  if (!updatedInstance) {
    throw new ValidationError('Hồ sơ đã được xử lý ở bước này bởi thao tác khác. Vui lòng tải lại danh sách.');
  }

  if (updatedInstance.generatedFileId) {
    const entityId = updatedInstance.generatedFileId._id || updatedInstance.generatedFileId;
    await markEntityActionNotificationsRead(entityId, nextStep ? user.id : null);
  }

  if (nextStep) {
    if (updatedInstance.generatedFileId) {
      await workflowRepository.updateGeneratedFileStatus(updatedInstance.generatedFileId, 'cho_duyet', {
        currentStepOrder: nextStep.stepOrder,
        ...(effectiveBatchId ? { batchId: effectiveBatchId } : {}),
      });
    }

    workflowEmail.queueStepApproved({
      instance: updatedInstance,
      workflow,
      actor: user,
      completedStep: currentStep,
      nextStepDef: nextStep.step,
      isFinal: false,
      comment,
      suppressStaffNotifications,
    });
  } else {
    if (updatedInstance.generatedFileId) {
      const completedFileId = updatedInstance.generatedFileId._id || updatedInstance.generatedFileId;
      try {
        const { ensureDocumentNumberAndVerifyToken } = await import(
          '../documentNumbers/documentNumber.service.js'
        );
        await ensureDocumentNumberAndVerifyToken(completedFileId, { issuedAt: now });
      } catch (numErr) {
        console.warn('[DocNumber] Không thể tự động cấp số văn bản khi hoàn tất:', numErr?.message || numErr);
      }
      await workflowRepository.updateGeneratedFileStatus(updatedInstance.generatedFileId, 'da_duyet', {
        currentStepOrder: updatedInstance.currentStepOrder,
      });
    }

    workflowEmail.queueStepApproved({
      instance: updatedInstance,
      workflow,
      actor: user,
      completedStep: currentStep,
      nextStepDef: null,
      isFinal: true,
      comment,
      suppressStaffNotifications,
    });
  }

  const fileId = updatedInstance.generatedFileId?._id || updatedInstance.generatedFileId;
  await writeAuditLog({
    userId: user.id,
    action:
      processAction === 'handwritten'
        ? 'workflow.hand_signed'
        : processAction === 'sign'
          ? 'workflow.signed'
          : 'workflow.approved',
    entityType: 'GeneratedFile',
    entityId: fileId,
    metadata: {
      stepOrder: currentStep.stepOrder,
      stepName: currentStep.stepName,
      role: currentStep.role,
      signatureId: signatureResult?.signature?._id || null,
      isMock: Boolean(signatureResult?.isMock),
    },
    ...auditContext,
  });

  const populatedFile =
    instance.generatedFileId && typeof instance.generatedFileId === 'object'
      ? instance.generatedFileId
      : await GeneratedFile.findById(fileId).populate(
          'submittedBy',
          'fullName email role khoaId boMonId lopId giangVienId studentId sinhVienId',
        );
  const priorApproverIds = [
    ...new Set(
      (updatedInstance.steps || [])
        .filter((s) => ['approved', 'signed', 'hand_signed'].includes(s.action) && s.handledBy)
        .map((s) => String(s.handledBy?._id || s.handledBy)),
    ),
  ];

  return {
    instance: updatedInstance,
    signature: signatureResult,
    notificationMeta: {
      file: populatedFile,
      formName: populatedFile?.tenDon || '',
      completedStep: currentStep,
      nextStepDef: nextStep?.step || null,
      isFinal: !nextStep,
      issuedBy: populatedFile?.issuedBy || updatedInstance.issuedBy || null,
      priorApproverIds,
    },
  };
};

export const reject = async (
  fileOrSubmissionId,
  user,
  { comment, batchId = null, handledAt = null } = {},
  auditContext = {},
) => {
  const instance = await resolveInstance(fileOrSubmissionId);
  const workflow = instance.workflowId;
  if (!workflow) {
    throw new ValidationError('Không tìm thấy cấu hình quy trình gắn với hồ sơ này');
  }
  const currentStep = await assertCanHandle(workflow, instance, user);
  if (currentStep.allowReject === false) {
    throw new ValidationError('Bước này không từ chối hồ sơ. Hãy trả hồ sơ kèm lý do để chỉnh sửa.');
  }

  const expectedStepOrder = instance.currentStepOrder;
  const updatedInstance = await WorkflowInstance.findOneAndUpdate(
    {
      _id: instance._id,
      currentStepOrder: expectedStepOrder,
      status: { $in: ['pending', 'in_progress', 'overdue'] },
    },
    {
      $set: { status: 'rejected' },
      $push: {
        steps: {
          stepOrder: expectedStepOrder,
          stepName: currentStep.stepName,
          assignedRole: currentStep.role,
          handledBy: user.id,
          action: 'rejected',
          comment,
          handledAt: handledAt || new Date(),
          batchId: batchId || null,
        },
      },
    },
    { new: true },
  );
  if (!updatedInstance) {
    throw new ValidationError('Hồ sơ đã được xử lý ở bước này bởi thao tác khác. Vui lòng tải lại danh sách.');
  }

  if (updatedInstance.generatedFileId) {
    await workflowRepository.updateGeneratedFileStatus(updatedInstance.generatedFileId, 'tu_choi');
    await markEntityActionNotificationsRead(
      updatedInstance.generatedFileId._id || updatedInstance.generatedFileId,
    );
  }

  workflowEmail.queueRejected({
    instance: updatedInstance,
    actor: user,
    completedStep: currentStep,
    comment,
  });

  await writeAuditLog({
    userId: user.id,
    action: 'workflow.rejected',
    entityType: 'GeneratedFile',
    entityId: updatedInstance.generatedFileId?._id || updatedInstance.generatedFileId,
    metadata: {
      stepOrder: currentStep.stepOrder,
      stepName: currentStep.stepName,
      role: currentStep.role,
      comment: String(comment || '').slice(0, 500),
    },
    ...auditContext,
  });

  return updatedInstance;
};

export const returnToStudent = async (fileOrSubmissionId, user, { comment } = {}, auditContext = {}) => {
  const reason = String(comment || '').trim();
  if (reason.length < 5) {
    throw new ValidationError('Vui lòng nhập lý do trả hồ sơ (ít nhất 5 ký tự)');
  }
  if (reason.length > 500) {
    throw new ValidationError('Lý do trả hồ sơ tối đa 500 ký tự');
  }

  const instance = await resolveInstance(fileOrSubmissionId);
  const workflow = instance.workflowId;
  if (!workflow) {
    throw new ValidationError('Không tìm thấy cấu hình quy trình gắn với hồ sơ này');
  }
  const currentStep = await assertCanHandle(workflow, instance, user);
  if (currentStep.allowReturn === false) {
    throw new ValidationError('Bước này không cho phép trả hồ sơ.');
  }
  const returnToPrevious = currentStep.returnTo === 'previous' && instance.currentStepOrder > 1;
  const previousStep = returnToPrevious
    ? getCurrentStepDef(workflow, instance.currentStepOrder - 1)
    : null;

  const expectedStepOrder = instance.currentStepOrder;
  const now = new Date();
  const stepRecord = {
    stepOrder: currentStep.stepOrder,
    stepName: currentStep.stepName,
    assignedRole: currentStep.role,
    handledBy: user.id,
    action: 'returned',
    comment: reason,
    handledAt: now,
  };

  const atomicUpdate = previousStep
    ? {
        $set: {
          currentStepOrder: previousStep.stepOrder,
          currentStepEnteredAt: now,
          status: 'in_progress',
        },
        $push: { steps: stepRecord },
      }
    : {
        $set: {
          currentStepOrder: 0,
          status: 'pending',
        },
        $push: { steps: stepRecord },
      };

  const updatedInstance = await WorkflowInstance.findOneAndUpdate(
    {
      _id: instance._id,
      currentStepOrder: expectedStepOrder,
      status: { $in: ['pending', 'in_progress', 'overdue'] },
    },
    atomicUpdate,
    { new: true },
  );
  if (!updatedInstance) {
    throw new ValidationError('Hồ sơ đã được xử lý ở bước này bởi thao tác khác. Vui lòng tải lại danh sách.');
  }

  const fileId = updatedInstance.generatedFileId?._id || updatedInstance.generatedFileId;
  if (fileId) {
    await Signature.updateMany(
      {
        generatedFileId: fileId,
        status: { $in: ['signed', 'verified', 'pending'] },
        ...(previousStep ? { stepOrder: { $gte: previousStep.stepOrder } } : {}),
      },
      {
        $set: {
          status: 'superseded',
          'meta.supersededReason': previousStep ? 'returned_to_previous_step' : 'returned_to_student',
          'meta.supersededAt': now,
        },
      },
    );
  }

  if (updatedInstance.generatedFileId) {
    await markEntityActionNotificationsRead(
      updatedInstance.generatedFileId._id || updatedInstance.generatedFileId,
      previousStep ? user.id : null,
    );
  }

  if (previousStep) {
    if (updatedInstance.generatedFileId) {
      await workflowRepository.updateGeneratedFileStatus(updatedInstance.generatedFileId, 'cho_duyet', {
        currentStepOrder: previousStep.stepOrder,
      });
    }

    workflowEmail.queueReturnedToPrevious({
      instance: updatedInstance,
      actor: user,
      completedStep: currentStep,
      previousStep,
      comment: reason,
    });
  } else {
    if (updatedInstance.generatedFileId) {
      await workflowRepository.updateGeneratedFileStatus(updatedInstance.generatedFileId, 'nhap', {
        currentStepOrder: 0,
      });
    }

    workflowEmail.queueReturned({
      instance: updatedInstance,
      actor: user,
      completedStep: currentStep,
      comment: reason,
    });
  }

  await writeAuditLog({
    userId: user.id,
    action: 'workflow.returned',
    entityType: 'GeneratedFile',
    entityId: fileId,
    metadata: {
      stepOrder: currentStep.stepOrder,
      stepName: currentStep.stepName,
      role: currentStep.role,
      comment: reason,
      returnTo: previousStep ? 'previous' : 'student',
    },
    ...auditContext,
  });

  return {
    ...(typeof updatedInstance.toObject === 'function' ? updatedInstance.toObject() : updatedInstance),
    returnTo: previousStep ? 'previous' : 'student',
  };
};

/**
 * Sinh viên rút đơn đang trong quy trình (chưa hoàn tất).
 * Bắt buộc lý do. Không cho rút khi đã hoàn tất / từ chối / đã rút.
 */
export const cancelByStudent = async (fileOrSubmissionId, user, { reason, ipAddress, userAgent } = {}) => {
  const cancelReason = String(reason || '').trim();
  if (cancelReason.length < 5) {
    throw new ValidationError('Vui lòng nhập lý do rút hồ sơ (ít nhất 5 ký tự)');
  }
  if (cancelReason.length > 500) {
    throw new ValidationError('Lý do rút hồ sơ tối đa 500 ký tự');
  }

  if (!user?.id || user.role !== 'student') {
    throw new ForbiddenError('Chỉ sinh viên nộp hồ sơ mới được rút hồ sơ này');
  }

  let file = await GeneratedFile.findById(fileOrSubmissionId);
  if (!file) {
    const byInstance = await workflowRepository.findInstanceById(fileOrSubmissionId);
    if (byInstance?.generatedFileId) {
      file = await GeneratedFile.findById(byInstance.generatedFileId);
    }
  }
  if (!file) throw new NotFoundError('Không tìm thấy hồ sơ');

  if (String(file.submittedBy) !== String(user.id)) {
    throw new ForbiddenError('Bạn không có quyền rút hồ sơ này');
  }

  if (file.trangThai === 'da_duyet') {
    throw new ForbiddenError('Hồ sơ đã hoàn tất, không thể rút');
  }
  if (file.trangThai === 'tu_choi') {
    throw new ForbiddenError('Hồ sơ đã bị từ chối, không thể rút');
  }
  if (file.trangThai === 'da_huy') {
    throw new ForbiddenError('Hồ sơ đã được rút trước đó');
  }
  if (!['cho_duyet', 'tre_han', 'nhap'].includes(file.trangThai)) {
    throw new ForbiddenError('Trạng thái hiện tại không cho phép rút hồ sơ');
  }

  let instance = await workflowRepository.findInstanceByGeneratedFile(file._id);
  if (instance) {
    if (instance.status === 'completed') {
      throw new ForbiddenError('Hồ sơ đã hoàn tất, không thể rút');
    }
    if (instance.status === 'rejected') {
      throw new ForbiddenError('Hồ sơ đã bị từ chối, không thể rút');
    }
    if (instance.status === 'cancelled') {
      throw new ForbiddenError('Hồ sơ đã được rút trước đó');
    }

    const hasStaffApproval = (instance.steps || []).some((s) =>
      ['approved', 'signed', 'hand_signed'].includes(s.action),
    );
    if ((instance.currentStepOrder || 1) > 1 || hasStaffApproval) {
      throw new ForbiddenError(
        'Hồ sơ đã được Chuyên viên duyệt và chuyển bước tiếp theo, không thể thu hồi.',
      );
    }

    const workflow =
      instance.workflowId || (await workflowRepository.findWorkflowById(instance.workflowId));
    const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);

    instance.status = 'cancelled';
    instance.steps.push({
      stepOrder: instance.currentStepOrder || 0,
      stepName: 'Sinh viên',
      assignedRole: 'student',
      handledBy: user.id,
      action: 'withdrawn',
      comment: cancelReason,
      handledAt: new Date(),
    });
    await instance.save();

    const Signature = (await import('../signatures/signature.model.js')).default;
    await Signature.updateMany(
      {
        generatedFileId: file._id,
        status: { $in: ['pending', 'signed', 'verified'] },
      },
      {
        $set: {
          status: 'superseded',
          'meta.supersededReason': 'student_cancelled',
          'meta.supersededAt': new Date(),
        },
      },
    );

    workflowEmail.queueCancelled({
      instance,
      actor: user,
      currentStep,
      reason: cancelReason,
    });
    await markEntityActionNotificationsRead(file._id);
  }

  const now = new Date();
  file.trangThai = 'da_huy';
  file.cancelReason = cancelReason;
  file.cancelledAt = now;
  await file.save();

  await writeAuditLog({
    userId: user.id,
    action: 'workflow.withdrawn',
    entityType: 'GeneratedFile',
    entityId: file._id,
    metadata: { comment: cancelReason.slice(0, 500) },
    ipAddress,
    userAgent,
  });

  return {
    file,
    instance,
    message: 'Đã rút hồ sơ thành công',
  };
};

export const getHistory = async (fileOrSubmissionId, reqUser = null) => {
  const instance = await resolveInstance(fileOrSubmissionId);
  if (reqUser) {
    const fileId = instance.generatedFileId?._id || instance.generatedFileId;
    const file = await GeneratedFile.findById(fileId).populate(
      'submittedBy',
      'email fullName studentId role khoaId boMonId lopId giangVienId sinhVienId',
    );
    if (file) {
      const { assertCanViewSubmission } = await import('./submissionAccess.js');
      await assertCanViewSubmission(file, reqUser);
    }
  }
  return instance.steps;
};

export const getApproverRoleOptions = async () => {
  const [phongUnits, trungTamUnits] = await Promise.all([
    listOfficeUnitsFromUsers('phong'),
    listOfficeUnitsFromUsers('trung_tam'),
  ]);

  return WORKFLOW_APPROVER_ROLES.map((role) => {
    if (!role.requiresUnit) {
      return { ...role, units: [] };
    }
    const units = role.unitKind === 'trung_tam' ? trungTamUnits : phongUnits;
    return {
      ...role,
      units: units.map((u) => ({
        value: u.value,
        label: u.label,
        holders: u.holders.filter((h) => h.role === role.value),
      })),
    };
  });
};

export const listFormWorkflowConfigs = async () => {
  const [wordForms, defaultWorkflow] = await Promise.all([
    workflowRepository.findAllLoaiDon(),
    getDefaultWorkflow(),
  ]);

  return Promise.all(
    wordForms.map(async (form) => {
      const workflow = await findFormOwnedWorkflow(form._id);
      const hasCustomWorkflow = Boolean(workflow?.steps?.length);
      return {
        formType: 'word',
        formId: form._id,
        formName: form.tenDon,
        hasCustomWorkflow,
        stepsCount: hasCustomWorkflow
          ? workflow.steps.length
          : defaultWorkflow?.steps?.length || 0,
        sourceType: form.sourceType,
      };
    }),
  );
};

export const listFormApprovalSteps = async (formId) => {
  if (!/^[a-f\d]{24}$/i.test(String(formId || ''))) {
    throw new NotFoundError('Biểu mẫu không tồn tại');
  }

  const loaiDon = await workflowRepository.findLoaiDonById(formId);
  if (!loaiDon) throw new NotFoundError('Biểu mẫu không tồn tại');

  let workflow;
  try {
    workflow = await resolveWorkflowForLoaiDon(formId);
  } catch (error) {
    if (error instanceof ValidationError) return [];
    throw error;
  }

  return (workflow?.steps || [])
    .filter((step) => step?.role && step.role !== 'student')
    .map((step) => ({
      stepOrder: step.stepOrder,
      stepName: formatConciseStepLabel(step, ROLE_LABELS[step.role] || step.role),
      stepNameFull: step.stepName || ROLE_LABELS[step.role] || step.role,
      role: step.role,
      roleLabel: ROLE_LABELS[step.role] || step.role,
    }));
};

export const getFormWorkflowConfig = async (formType, formId) => {
  if (formType !== 'word') {
    throw new ValidationError('Chỉ hỗ trợ cấu hình quy trình cho mẫu Word');
  }

  const defaultWorkflow = await getDefaultWorkflow();
  const loaiDon = await workflowRepository.findLoaiDonById(formId);
  if (!loaiDon) throw new NotFoundError('Biểu mẫu không tồn tại');

  const owned = await findFormOwnedWorkflow(formId);
  const isUsingDefault = !owned;
  const effectiveWorkflow = owned || defaultWorkflow;

  return {
    formType: 'word',
    formId: loaiDon._id,
    formName: loaiDon.tenDon,
    isUsingDefault,
    workflow: effectiveWorkflow,
  };
};

export const updateFormWorkflowConfig = async (formType, formId, steps) => {
  if (formType !== 'word') {
    throw new ValidationError('Chỉ hỗ trợ cấu hình quy trình cho mẫu Word');
  }

  const normalized = await normalizeSteps(steps);
  const loaiDon = await workflowRepository.findLoaiDonById(formId);
  if (!loaiDon) throw new NotFoundError('Biểu mẫu không tồn tại');

  let workflow = loaiDon.workflowId
    ? await workflowRepository.findWorkflowById(loaiDon.workflowId)
    : null;
  if (!workflow) {
    workflow = await workflowRepository.findWorkflowByLoaiDonId(formId);
  }

  const workflowName = `Quy trình — ${loaiDon.tenDon}`;

  if (workflow) {
    workflow.steps = normalized;
    workflow.name = workflowName;
    await workflow.save();
    if (!loaiDon.workflowId || String(loaiDon.workflowId) !== String(workflow._id)) {
      await workflowRepository.updateLoaiDonWorkflow(loaiDon._id, workflow._id);
    }
  } else {
    workflow = await workflowRepository.createWorkflow({
      name: workflowName,
      loaiDonId: loaiDon._id,
      isDefault: false,
      isActive: true,
      steps: normalized,
    });
    await workflowRepository.updateLoaiDonWorkflow(loaiDon._id, workflow._id);
  }

  return getFormWorkflowConfig(formType, formId);
};
