import User from '../users/user.model.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import { getCurrentStepDef } from '../workflows/engines/workflowEngine.js';
import {
  filterUsersBySubmissionScope,
  findUsersForWorkflowStep,
  findAssistantsForLeaderStep,
} from '../workflows/workflowScope.js';
import { ROLE_LABELS, ROLES } from '../../config/roles.js';
import { formatConciseStepLabel } from '../../shared/utils/unitDisplay.js';
import * as notificationService from './notification.service.js';

const codeOf = (fileId) => String(fileId).slice(-6).toUpperCase();

const loadContext = async (instance) => {
  const fileId = instance.generatedFileId?._id || instance.generatedFileId;
  const file = await GeneratedFile.findById(fileId).populate(
    'submittedBy',
    'email fullName studentId role khoaId boMonId lopId giangVienId sinhVienId',
  );
  if (!file) return null;
  return {
    file,
    fileId: file._id,
    formName: file.tenDon,
    submitterName: file.submittedBy?.fullName || file.tenNguoiGui || 'Sinh viên',
    submissionCode: codeOf(file._id),
  };
};

const findActiveUsersByRoles = async (roles) => {
  const uniqueRoles = [...new Set(roles.filter(Boolean))];
  if (!uniqueRoles.length) return [];
  return User.find({ role: { $in: uniqueRoles }, isActive: true }).select(
    '_id fullName role khoaId boMonId lopId giangVienId',
  );
};

const createForUsers = async (users, payload) => {
  const seen = new Set();
  await Promise.all(
    users.map(async (user) => {
      const id = String(user._id);
      if (seen.has(id)) return;
      seen.add(id);
      if (payload.entityId && payload.type) {
        await notificationService.upsertEntityNotification({
          recipientId: user._id,
          channels: ['in_app'],
          ...payload,
        });
        return;
      }
      await notificationService.create({
        recipientId: user._id,
        channels: ['in_app'],
        ...payload,
      });
    }),
  );
};

/** Thông báo cán bộ đúng vai trò bước hiện tại (+ admin), lọc theo phạm vi hồ sơ / đơn vị. */
export const notifyStaffForStep = async ({
  role,
  step = null,
  type,
  title,
  message,
  entityId,
  file = null,
  includeAdmins = true,
}) => {
  const effectiveStep = step || (role ? { role, assigneeDepartment: null } : null);
  const roles = [effectiveStep?.role].filter(Boolean);
  if (includeAdmins) roles.push(ROLES.ADMIN);
  let users = await findActiveUsersByRoles(roles);
  if (file) {
    const stepUsers = effectiveStep?.role
      ? await findUsersForWorkflowStep(effectiveStep, file)
      : users.filter((u) => u.role !== ROLES.ADMIN);
    const scoped = await filterUsersBySubmissionScope(
      stepUsers.filter((u) => u.role !== ROLES.ADMIN),
      file,
      effectiveStep,
    );
    const admins = includeAdmins ? users.filter((u) => u.role === ROLES.ADMIN) : [];
    users = [...scoped, ...admins];
  }
  if (!users.length) return;
  await createForUsers(users, {
    type,
    title,
    message,
    entityType: 'GeneratedFile',
    entityId,
  });
};

/** Nhắc trợ lý đơn vị khi đơn đang chờ trưởng khoa/phòng/TT ký */
export const notifyAssistantsForLeaderStep = async ({ step, file, formName, submitterName, submissionCode, fileId }) => {
  if (!step?.role || !file) return;
  const assistants = await findAssistantsForLeaderStep(step, file);
  if (!assistants.length) return;

  const leaderLabel = formatConciseStepLabel(step, ROLE_LABELS[step.role] || step.role);
  await createForUsers(assistants, {
    type: 'submission_in_progress',
    title: `Cần nhắc duyệt: ${formName}`,
    message: `Hồ sơ mã ${submissionCode} của ${submitterName} đang chờ «${leaderLabel}» ký — hãy nhắc lãnh đạo đơn vị xử lý.`,
    entityType: 'GeneratedFile',
    entityId: fileId,
  });
};

export const notifySubmissionCreatedInApp = async (instance, workflow, options = {}) => {
  const context = await loadContext(instance);
  if (!context) return;
  const activeStepOrder = Number(instance?.currentStepOrder) || 1;
  const activeStep = getCurrentStepDef(workflow, activeStepOrder) || getCurrentStepDef(workflow, 1);
  if (!activeStep?.role) return;

  const isBulkIssued = Boolean(options?.isBulkIssued);
  const stepLabel = formatConciseStepLabel(activeStep, ROLE_LABELS[activeStep.role] || activeStep.role);

  await notifyStaffForStep({
    role: activeStep.role,
    step: activeStep,
    type: 'signature_required',
    title: `Hồ sơ chờ xử lý: ${context.formName}`,
    message: isBulkIssued
      ? `Hồ sơ cấp đồng loạt của ${context.submitterName} (mã ${context.submissionCode}) đã được Chuyên viên phòng rà soát và trình bước: ${stepLabel}.`
      : `Sinh viên ${context.submitterName} vừa nộp hồ sơ (mã ${context.submissionCode}). Bước: ${stepLabel}.`,
    entityId: context.fileId,
    file: context.file,
  });

  if (!isBulkIssued) {
    await notifyAssistantsForLeaderStep({
      step: activeStep,
      file: context.file,
      formName: context.formName,
      submitterName: context.submitterName,
      submissionCode: context.submissionCode,
      fileId: context.fileId,
    });
  }
};

export const notifyStepAdvancedInApp = async ({
  instance,
  nextStepDef,
  completedStep,
  actor,
  isFinal,
}) => {
  const context = await loadContext(instance);
  if (!context) return;
  const actorName = actor?.fullName || actor?.email || 'Cán bộ';
  const actorId = String(actor?.id || actor?._id || '');

  if (isFinal) {
    // Thu thập người khởi tạo đợt cấp đồng loạt + toàn bộ cán bộ đã duyệt/ký ở các bước trước (vd: Chuyên viên phòng)
    const relatedIds = new Set();
    const issuedById = context.file?.issuedBy || instance?.issuedBy;
    if (issuedById && String(issuedById) !== actorId) {
      relatedIds.add(String(issuedById));
    }
    for (const s of instance?.steps || []) {
      if (['approved', 'signed', 'hand_signed'].includes(s.action) && s.handledBy) {
        const uid = String(s.handledBy?._id || s.handledBy);
        if (uid && uid !== actorId) relatedIds.add(uid);
      }
    }

    const [admins, relatedStaff] = await Promise.all([
      findActiveUsersByRoles([ROLES.ADMIN]),
      relatedIds.size
        ? User.find({ _id: { $in: [...relatedIds] }, isActive: { $ne: false } }).select('_id fullName role')
        : Promise.resolve([]),
    ]);

    const docSuffix = context.file?.documentNumber ? ` (Số VB: ${context.file.documentNumber})` : '';
    const recipients = [...relatedStaff, ...admins].filter((u) => String(u._id) !== actorId);
    await createForUsers(recipients, {
      type: 'submission_approved',
      title: `Hồ sơ hoàn tất: ${context.formName}`,
      message: `Hồ sơ mã ${context.submissionCode} của ${context.submitterName} đã được ký duyệt hoàn tất bởi ${actorName}${docSuffix}.`,
      entityType: 'GeneratedFile',
      entityId: context.fileId,
    });

    // Nếu hồ sơ thuộc một lô cấp đồng loạt và vừa hoàn tất tờ cuối cùng trong lô, gửi thêm 1 thông báo hoàn tất trọn lô cho người khởi tạo
    const batchId = context.file?.batchId || instance?.batchId;
    if (batchId && issuedById && String(issuedById) !== actorId) {
      const [totalInBatch, pendingInBatch] = await Promise.all([
        GeneratedFile.countDocuments({ batchId }),
        GeneratedFile.countDocuments({ batchId, trangThai: { $in: ['cho_duyet', 'tre_han', 'nhap'] } }),
      ]);
      if (totalInBatch > 1 && pendingInBatch === 0) {
        const initiator = await User.findById(issuedById).select('_id fullName role isActive');
        if (initiator && initiator.isActive !== false) {
          await createForUsers([initiator], {
            type: 'submission_approved',
            title: `Lô hồ sơ hoàn tất (${totalInBatch} hồ sơ): ${context.formName}`,
            message: `Toàn bộ ${totalInBatch} hồ sơ trong đợt cấp đồng loạt «${context.formName}» đã được ký duyệt hoàn tất. Bạn có thể tải gói ZIP tại mục Đã xử lý.`,
            entityType: 'GeneratedFile',
            entityId: context.fileId,
          });
        }
      }
    }
    return;
  }

  if (!nextStepDef?.role) return;
  const completedLabel = formatConciseStepLabel(completedStep, 'trước');
  const nextLabel = formatConciseStepLabel(nextStepDef, ROLE_LABELS[nextStepDef.role] || nextStepDef.role);
  await notifyStaffForStep({
    role: nextStepDef.role,
    step: nextStepDef,
    type: 'signature_required',
    title: `Hồ sơ chờ xử lý: ${context.formName}`,
    message: `Hồ sơ mã ${context.submissionCode} đã qua bước «${completedLabel}». Cần xử lý bước «${nextLabel}».`,
    entityId: context.fileId,
    file: context.file,
  });

  await notifyAssistantsForLeaderStep({
    step: nextStepDef,
    file: context.file,
    formName: context.formName,
    submitterName: context.submitterName,
    submissionCode: context.submissionCode,
    fileId: context.fileId,
  });
};

/** Gửi 1 thông báo gộp theo Lô khi lập đợt cấp đồng loạt (>= 2 hồ sơ) */
export const notifyBatchCreatedInApp = async ({
  sampleFile,
  activeStep,
  formName,
  count,
  actor,
}) => {
  if (!sampleFile || !activeStep?.role || !count) return;
  const actorName = actor?.fullName || actor?.email || 'Chuyên viên phòng';
  const stepLabel = formatConciseStepLabel(activeStep, ROLE_LABELS[activeStep.role] || activeStep.role);
  await notifyStaffForStep({
    role: activeStep.role,
    step: activeStep,
    type: 'signature_required',
    title: `Lô hồ sơ chờ xử lý (${count} hồ sơ): ${formName}`,
    message: `${actorName} đã lập đợt cấp đồng loạt gồm ${count} hồ sơ «${formName}» và trình bước «${stepLabel}».`,
    entityId: sampleFile._id,
    file: sampleFile,
  });
};

/** Gửi 1 thông báo gộp theo Lô khi xử lý hàng loạt chuyển bước hoặc hoàn tất */
export const notifyBatchStepAdvancedInApp = async ({
  sampleFile,
  completedStep,
  nextStepDef,
  formName,
  count,
  actor,
  isFinal,
  initiatorIds = [],
  priorApproverIds = [],
}) => {
  if (!sampleFile || !count) return;
  const actorName = actor?.fullName || actor?.email || 'Cán bộ';
  const actorId = String(actor?.id || actor?._id || '');

  if (isFinal) {
    const relatedIds = [...new Set([...initiatorIds, ...priorApproverIds].map(String))].filter(
      (id) => id && id !== actorId,
    );
    const [admins, relatedStaff] = await Promise.all([
      findActiveUsersByRoles([ROLES.ADMIN]),
      relatedIds.length
        ? User.find({ _id: { $in: relatedIds }, isActive: { $ne: false } }).select('_id fullName role')
        : Promise.resolve([]),
    ]);
    const recipients = [...relatedStaff, ...admins].filter((u) => String(u._id) !== actorId);
    await createForUsers(recipients, {
      type: 'submission_approved',
      title: `Lô hồ sơ hoàn tất (${count} hồ sơ): ${formName}`,
      message: `${actorName} đã ký duyệt hoàn tất lô ${count} hồ sơ «${formName}». Bạn có thể xem và tải trọn bộ ZIP tại mục Đã xử lý.`,
      entityType: 'GeneratedFile',
      entityId: sampleFile._id,
    });
    return;
  }

  if (!nextStepDef?.role) return;
  const completedLabel = formatConciseStepLabel(completedStep, 'bước trước');
  const nextLabel = formatConciseStepLabel(nextStepDef, ROLE_LABELS[nextStepDef.role] || nextStepDef.role);
  await notifyStaffForStep({
    role: nextStepDef.role,
    step: nextStepDef,
    type: 'signature_required',
    title: `Lô hồ sơ chờ xử lý (${count} hồ sơ): ${formName}`,
    message: `Lô ${count} hồ sơ «${formName}» đã qua bước «${completedLabel}» (${actorName}). Đang chờ xử lý bước «${nextLabel}».`,
    entityId: sampleFile._id,
    file: sampleFile,
  });
};

export const notifyRejectedInApp = async ({ instance, actor, completedStep, comment }) => {
  const context = await loadContext(instance);
  if (!context) return;
  const actorName = actor?.fullName || actor?.email || 'Cán bộ';
  const actorId = String(actor?.id || actor?._id || '');
  const stepName = completedStep?.stepName || 'bước duyệt';

  // Thu thập toàn bộ cán bộ đã duyệt/ký ở các bước trước (vd: Chuyên viên đã duyệt khi Trưởng phòng từ chối)
  const priorApproverIds = [
    ...new Set(
      (instance?.steps || [])
        .filter(
          (s) =>
            ['approved', 'signed', 'hand_signed'].includes(s.action) &&
            s.handledBy &&
            String(s.handledBy?._id || s.handledBy) !== actorId,
        )
        .map((s) => String(s.handledBy?._id || s.handledBy)),
    ),
  ];

  const [admins, priorApprovers] = await Promise.all([
    findActiveUsersByRoles([ROLES.ADMIN]),
    priorApproverIds.length
      ? User.find({ _id: { $in: priorApproverIds }, isActive: { $ne: false } }).select('_id role')
      : Promise.resolve([]),
  ]);

  const notifiedPriorIds = new Set(priorApprovers.map((u) => String(u._id)));

  if (priorApprovers.length) {
    await createForUsers(priorApprovers, {
      type: 'submission_rejected',
      title: `Hồ sơ đã duyệt bị từ chối: ${context.formName}`,
      message: `Hồ sơ mã ${context.submissionCode} của sinh viên ${context.submitterName} (đã duyệt trước đó) vừa bị từ chối tại bước «${stepName}» bởi ${actorName}${comment ? `. Lý do: ${comment}` : ''}. Hồ sơ đã được trả về sinh viên.`,
      entityType: 'GeneratedFile',
      entityId: context.fileId,
    });
  }

  const remainingAdmins = admins.filter((a) => !notifiedPriorIds.has(String(a._id)));
  if (remainingAdmins.length) {
    await createForUsers(remainingAdmins, {
      type: 'submission_rejected',
      title: `Hồ sơ bị từ chối: ${context.formName}`,
      message: `Hồ sơ mã ${context.submissionCode} bị từ chối tại «${stepName}» bởi ${actorName}${comment ? `. Lý do: ${comment}` : ''}.`,
      entityType: 'GeneratedFile',
      entityId: context.fileId,
    });
  }
};

export const notifyCancelledInApp = async ({ instance, actor, currentStep, reason }) => {
  const context = await loadContext(instance);
  if (!context) return;
  const studentName = actor?.fullName || context.submitterName || 'Sinh viên';
  const stepLabel = formatConciseStepLabel(
    currentStep,
    ROLE_LABELS[currentStep?.role] || currentStep?.role || 'đang xử lý',
  );

  await notifyStaffForStep({
    role: currentStep?.role,
    step: currentStep,
    type: 'submission_cancelled',
    title: `Sinh viên đã rút hồ sơ: ${context.formName}`,
    message: `${studentName} đã rút hồ sơ mã ${context.submissionCode} khi đang ở bước «${stepLabel}». Lý do: ${reason || '—'}.`,
    entityId: context.fileId,
    file: context.file,
  });

  await notifyLeadersOfCancellation({ instance, actor, reason });
};

export const notifyOverdueInApp = async (instance, workflow) => {
  const context = await loadContext(instance);
  if (!context) return;
  const step = getCurrentStepDef(workflow, instance.currentStepOrder);
  if (!step?.role) return;

  // Tránh spam: chỉ tạo nếu chưa có unread deadline_warning cho hồ sơ này + người nhận
  const roleUsers = await findUsersForWorkflowStep(step, context.file);
  const scoped = await filterUsersBySubmissionScope(roleUsers, context.file, step);
  const assistants = await findAssistantsForLeaderStep(step, context.file);
  const admins = await findActiveUsersByRoles([ROLES.ADMIN]);
  const users = [...scoped, ...assistants, ...admins];
  await Promise.all(
    users.map(async (user) => {
      const exists = await notificationService.findUnreadByEntity(
        user._id,
        context.fileId,
        'deadline_warning',
      );
      if (exists) return;
      const isAssistant = [
        ROLES.KHOA_ASSISTANT,
        ROLES.PHONG_ASSISTANT,
        ROLES.TRUNG_TAM_ASSISTANT,
      ].includes(user.role);
      await notificationService.create({
        recipientId: user._id,
        type: 'deadline_warning',
        title: `Hồ sơ quá hạn: ${context.formName}`,
        message: isAssistant
          ? `Hồ sơ mã ${context.submissionCode} của ${context.submitterName} đã quá hạn ở bước «${formatConciseStepLabel(step, ROLE_LABELS[step.role])}» — hãy nhắc lãnh đạo đơn vị xử lý.`
          : `Hồ sơ mã ${context.submissionCode} của ${context.submitterName} đã quá hạn ở bước «${formatConciseStepLabel(step, ROLE_LABELS[step.role])}».`,
        entityType: 'GeneratedFile',
        entityId: context.fileId,
        channels: ['in_app'],
      });
    }),
  );
};

/**
 * Đồng bộ thông báo từ hồ sơ đang chờ của user (để chuông không trống với dữ liệu cũ).
 */
export const syncPendingNotificationsForUser = async (user, pendingTasks = []) => {
  if (!user?.id && !user?._id) return;
  const recipientId = user.id || user._id;

  for (const task of pendingTasks.slice(0, 30)) {
    const type = task.isOverdue ? 'deadline_warning' : 'signature_required';
    await notificationService.upsertEntityNotification({
      recipientId,
      type,
      title: task.isOverdue
        ? `Hồ sơ quá hạn: ${task.formName}`
        : `Hồ sơ chờ xử lý: ${task.formName}`,
      message: task.isOverdue
        ? `Hồ sơ mã ${task.submissionCode} của ${task.submittedBy || 'sinh viên'} đã quá hạn ở bước «${task.currentStep}».`
        : `Hồ sơ mã ${task.submissionCode} của ${task.submittedBy || 'sinh viên'} đang chờ xử lý ở bước «${task.currentStep}».`,
      entityId: task.submissionId,
      markUnreadOnChange: false,
    });
  }
};

/**
 * Trưởng khoa / trưởng bộ môn: sync đơn trong phạm vi
 * (đang xử lý + bước hiện tại, trễ hạn, đã hủy).
 */
export const syncLeaderScopeNotifications = async (user, overviewItems = []) => {
  if (!user?.id && !user?._id) return;
  const recipientId = user.id || user._id;

  for (const item of overviewItems.slice(0, 60)) {
    if (item.kind === 'cancelled') {
      await notificationService.upsertEntityNotification({
        recipientId,
        type: 'submission_cancelled',
        title: `Sinh viên đã rút hồ sơ: ${item.formName}`,
        message: `Hồ sơ mã ${item.submissionCode} của ${item.submittedBy} đã được rút${
          item.cancelReason ? `. Lý do: ${item.cancelReason}` : ''
        }.`,
        entityId: item.submissionId,
      });
      continue;
    }

    if (item.kind === 'overdue') {
      await notificationService.upsertEntityNotification({
        recipientId,
        type: 'deadline_warning',
        title: `Hồ sơ quá hạn: ${item.formName}`,
        message: `Hồ sơ mã ${item.submissionCode} của ${item.submittedBy} đã quá hạn ở bước «${
          item.currentStep || 'đang xử lý'
        }» (thuộc phạm vi đơn vị phụ trách).`,
        entityId: item.submissionId,
      });
      continue;
    }

    // Đang xử lý — báo bước hiện tại (bỏ qua nếu đã có thông báo chờ họ ký)
    const awaitingSelf = await notificationService.findUnreadByEntity(
      recipientId,
      item.submissionId,
      'signature_required',
    );
    if (awaitingSelf) continue;

    await notificationService.upsertEntityNotification({
      recipientId,
      type: 'submission_in_progress',
      title: `Hồ sơ đang xử lý: ${item.formName}`,
      message: `Hồ sơ mã ${item.submissionCode} của ${item.submittedBy} đang ở bước «${
        item.currentStep || 'tiếp nhận'
      }».`,
      entityId: item.submissionId,
    });
  }
};

/**
 * Trợ lý khoa/phòng/TT: sync hồ sơ chờ trưởng / quá hạn / sắp quá hạn (không báo «cần bạn ký»).
 */
export const syncAssistantScopeNotifications = async (user, monitorItems = []) => {
  if (!user?.id && !user?._id) return;
  const recipientId = user.id || user._id;

  for (const item of monitorItems.slice(0, 60)) {
    if (item.kind === 'completed' || item.kind === 'cancelled') continue;

    if (item.isOverdue || item.kind === 'overdue') {
      await notificationService.upsertEntityNotification({
        recipientId,
        type: 'deadline_warning',
        title: `Quá hạn — cần nhắc duyệt: ${item.formName}`,
        message: `Hồ sơ mã ${item.submissionCode} của ${item.submittedBy} đã quá hạn ở bước «${
          item.currentStep || 'đang xử lý'
        }». Hãy nhắc lãnh đạo đơn vị ký duyệt.`,
        entityId: item.submissionId,
      });
      continue;
    }

    if (item.isDueSoon || item.kind === 'due_soon') {
      await notificationService.upsertEntityNotification({
        recipientId,
        type: 'deadline_warning',
        title: `Sắp quá hạn — cần nhắc duyệt: ${item.formName}`,
        message: `Hồ sơ mã ${item.submissionCode} của ${item.submittedBy} sắp quá hạn ở bước «${
          item.currentStep || 'đang xử lý'
        }». Hãy nhắc lãnh đạo đơn vị xử lý sớm.`,
        entityId: item.submissionId,
      });
      continue;
    }

    if (item.waitingLeader || item.kind === 'waiting_leader') {
      await notificationService.upsertEntityNotification({
        recipientId,
        type: 'submission_in_progress',
        title: `Cần nhắc duyệt: ${item.formName}`,
        message: `Hồ sơ mã ${item.submissionCode} của ${item.submittedBy} đang chờ «${
          item.currentStep || 'lãnh đạo đơn vị'
        }» ký.`,
        entityId: item.submissionId,
      });
    }
  }
};

/** Thông báo rút hồ sơ tới lãnh đạo khoa/bộ môn đúng phạm vi hồ sơ */
export const notifyLeadersOfCancellation = async ({ instance, actor, reason }) => {
  const context = await loadContext(instance);
  if (!context?.file) return;

  const leaders = await User.find({
    role: {
      $in: [
        ROLES.FACULTY_MANAGER,
        ROLES.DEPUTY_FACULTY_MANAGER,
        ROLES.DEPARTMENT_CHAIR,
        ROLES.DEPUTY_DEPARTMENT_CHAIR,
        ROLES.FACULTY_ASSISTANT,
      ],
    },
    isActive: true,
  }).select('_id fullName role khoaId boMonId lopId giangVienId');

  const scoped = await filterUsersBySubmissionScope(leaders, context.file);
  if (!scoped.length) return;

  const studentName = actor?.fullName || context.submitterName || 'Sinh viên';
  await createForUsers(scoped, {
    type: 'submission_cancelled',
    title: `Sinh viên đã rút hồ sơ: ${context.formName}`,
    message: `${studentName} đã rút hồ sơ mã ${context.submissionCode}${
      reason ? `. Lý do: ${reason}` : ''
    }.`,
    entityType: 'GeneratedFile',
    entityId: context.fileId,
  });
};
