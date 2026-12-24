import User from '../users/user.model.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import { getCurrentStepDef } from './engines/workflowEngine.js';
import { filterUsersBySubmissionScope, findUsersForWorkflowStep } from './workflowScope.js';
import { ROLE_LABELS } from '../../config/roles.js';
import { escapeHtml, sendWorkflowEmail } from '../../shared/services/emailService.js';
import { getAdminPortalUrl, getStudentPortalUrl } from '../../config/clientUrls.js';
import * as workflowNotification from '../notifications/workflowNotification.service.js';

const b = (value) => `<strong>${escapeHtml(value ?? '')}</strong>`;

const formatDateTime = (value = new Date()) =>
  new Date(value).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

const getSubmissionCode = (fileId) => String(fileId).slice(-6).toUpperCase();

const getRoleLabel = (role) => ROLE_LABELS[role] || role;

const loadSubmissionContext = async (instance) => {
  const fileId = instance.generatedFileId?._id || instance.generatedFileId;
  const file = await GeneratedFile.findById(fileId).populate(
    'submittedBy',
    'email fullName studentId role khoaId boMonId lopId giangVienId sinhVienId',
  );

  if (!file) return null;

  const submitter = file.submittedBy;

  return {
    file,
    fileId: file._id,
    formName: file.tenDon,
    submitterName: submitter?.fullName || file.tenNguoiGui,
    submitterEmail: submitter?.email || null,
    submissionCode: getSubmissionCode(file._id),
    submittedAt: file.createdAt,
  };
};

const getApproversForStep = async (step, file) => {
  if (!step?.role) return [];
  return filterUsersBySubmissionScope(await findUsersForWorkflowStep(step, file), file, step);
};

const sendToUsers = async (users, payloadBuilder) => {
  const uniqueUsers = new Map();
  for (const user of users) {
    if (!user?.email) continue;
    uniqueUsers.set(String(user._id), user);
  }

  const results = await Promise.allSettled(
    [...uniqueUsers.values()].map(async (user) => {
      const payload = payloadBuilder(user);
      if (!payload) return;
      await sendWorkflowEmail({ to: user.email, ...payload });
    }),
  );
  for (const r of results) {
    if (r.status === 'rejected') {
      console.error('[WorkflowEmail] Gửi email tới cán bộ thất bại:', r.reason?.message || r.reason);
    }
  }
};

const sendToStudent = async (context, payload) => {
  if (!context?.submitterEmail) return;
  try {
    await sendWorkflowEmail({ to: context.submitterEmail, ...payload });
  } catch (err) {
    console.error('[WorkflowEmail] Gửi email tới sinh viên thất bại:', err?.message || err);
  }
};

const baseDetails = (context, extra = []) => [
  { label: 'Tên đơn', value: context.formName },
  { label: 'Mã hồ sơ', value: context.submissionCode },
  { label: 'Sinh viên', value: context.submitterName },
  ...extra,
];

export const notifySubmissionCreated = async (instance, workflow, submitterId, options = {}) => {
  const context = await loadSubmissionContext(instance);
  if (!context) return;

  if (!context.submitterEmail && submitterId) {
    const submitter = await User.findById(submitterId).select('email fullName studentId');
    if (submitter?.email) {
      context.submitterEmail = submitter.email;
      context.submitterName = submitter.fullName || context.submitterName;
    }
  }

  const activeStepOrder = Number(instance?.currentStepOrder) || 1;
  const activeStep = getCurrentStepDef(workflow, activeStepOrder) || getCurrentStepDef(workflow, 1);
  const activeStepLabel = activeStep?.stepName || 'Bước duyệt hiện tại';
  const isBulkIssued = Boolean(options?.isBulkIssued);

  await sendToStudent(context, {
    subject: isBulkIssued
      ? `[CTUT] Hồ sơ cấp đồng loạt đang chờ ký: ${context.formName}`
      : `[CTUT] Xác nhận đã nộp đơn: ${context.formName}`,
    heading: isBulkIssued ? 'Hồ sơ đã được lập theo đợt cấp đồng loạt' : 'Đã nộp đơn thành công',
    paragraphs: isBulkIssued
      ? [
          `Xin chào ${b(context.submitterName)},`,
          `Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp đã lập hồ sơ ${b(context.formName)} cho sinh viên.`,
          `Hồ sơ hiện đang chờ ${b(activeStepLabel)} xử lý.`,
        ]
      : [
          `Xin chào ${b(context.submitterName)},`,
          `Hệ thống đã ghi nhận đơn ${b(context.formName)} của bạn.`,
          `Đơn hiện đang chờ ${b(activeStepLabel)} xử lý.`,
        ],
    details: baseDetails(context, [
      { label: isBulkIssued ? 'Thời gian lập hồ sơ' : 'Thời gian nộp', value: formatDateTime(context.submittedAt) },
      { label: 'Bước tiếp theo', value: activeStepLabel },
    ]),
    actionUrl: getStudentPortalUrl(),
    actionLabel: 'Xem cổng sinh viên',
  });

  if (!activeStep?.role) return;

  const approvers = await getApproversForStep(activeStep, context.file);
  const stepNeedsSign =
    activeStep.allowSign !== false &&
    (activeStep.requiresSignature || activeStep.action === 'sign');
  await sendToUsers(approvers, (user) => ({
    subject: stepNeedsSign
      ? `[CTUT] Có hồ sơ cần ký xác nhận: ${context.formName}`
      : `[CTUT] Có hồ sơ chờ kiểm tra duyệt: ${context.formName}`,
    heading: stepNeedsSign ? 'Có hồ sơ chờ ký xác nhận' : 'Có hồ sơ chờ kiểm tra duyệt',
    paragraphs: isBulkIssued
      ? [
          `Kính gửi ${b(user.fullName)},`,
          `Hồ sơ ${b(context.formName)} của sinh viên ${b(context.submitterName)} đã được Chuyên viên phòng rà soát và lập trong đợt cấp đồng loạt.`,
          `Hồ sơ đang chờ xử lý ở bước ${b(activeStepLabel)}.`,
        ]
      : [
          `Kính gửi ${b(user.fullName)},`,
          `Sinh viên ${b(context.submitterName)} vừa nộp đơn ${b(context.formName)}.`,
          `Hồ sơ đang chờ xử lý ở bước ${b(activeStepLabel)}.`,
        ],
    details: baseDetails(context, [
      { label: isBulkIssued ? 'Thời gian trình duyệt' : 'Thời gian nộp', value: formatDateTime(context.submittedAt) },
      { label: 'Vai trò xử lý', value: getRoleLabel(activeStep.role) },
    ]),
    actionUrl: `${getAdminPortalUrl()}/workflows/pending`,
    actionLabel: 'Mở danh sách chờ duyệt',
  }));

  await workflowNotification.notifySubmissionCreatedInApp(instance, workflow, options);
};

export const notifyStepApproved = async ({
  instance,
  workflow,
  actor,
  completedStep,
  nextStepDef,
  isFinal,
  comment,
}) => {
  const context = await loadSubmissionContext(instance);
  if (!context) return;

  const actorName = actor.fullName || actor.email || 'Người xử lý';
  const actorRole = getRoleLabel(actor.role);
  const completedStepName = completedStep?.stepName || 'Bước duyệt';

  if (isFinal) {
    await sendToStudent(context, {
      subject: `[CTUT] Đơn đã được duyệt: ${context.formName}`,
      heading: 'Đơn đã hoàn tất quy trình',
      paragraphs: [
        `Xin chào ${b(context.submitterName)},`,
        `Đơn ${b(context.formName)} đã được duyệt hoàn tất.`,
        `Bước cuối cùng do ${b(actorName)} (${escapeHtml(actorRole)}) xử lý.`,
      ],
      details: baseDetails(context, [
        { label: 'Người duyệt cuối', value: `${actorName} (${actorRole})` },
        { label: 'Thời gian', value: formatDateTime() },
        ...(comment ? [{ label: 'Ghi chú', value: comment }] : []),
      ]),
      actionUrl: getStudentPortalUrl(),
      actionLabel: 'Xem cổng sinh viên',
    });
    await workflowNotification.notifyStepAdvancedInApp({
      instance,
      nextStepDef,
      completedStep,
      actor,
      isFinal: true,
    });
    return;
  }

  const nextStepName = nextStepDef?.stepName || 'Bước tiếp theo';
  const completedStepWasSigned =
    completedStep?.allowSign !== false &&
    (completedStep?.requiresSignature || completedStep?.action === 'sign');
  const nextStepNeedsSign =
    nextStepDef?.allowSign !== false &&
    (nextStepDef?.requiresSignature || nextStepDef?.action === 'sign');

  await sendToStudent(context, {
    subject: completedStepWasSigned
      ? `[CTUT] Hồ sơ đã được ký xác nhận: ${context.formName}`
      : `[CTUT] Hồ sơ đã được kiểm tra duyệt: ${context.formName}`,
    heading: completedStepWasSigned ? 'Hồ sơ đã được ký xác nhận' : 'Hồ sơ đã qua bước kiểm tra',
    paragraphs: [
      `Xin chào ${b(context.submitterName)},`,
      completedStepWasSigned
        ? `Hồ sơ ${b(context.formName)} đã được ${b(actorName)} (${escapeHtml(actorRole)}) ký tại bước ${b(completedStepName)}.`
        : `Hồ sơ ${b(context.formName)} đã được ${b(actorName)} (${escapeHtml(actorRole)}) rà soát duyệt tại bước ${b(completedStepName)}.`,
      `Hồ sơ hiện chuyển tới ${b(nextStepName)} để tiếp tục xử lý.`,
    ],
    details: baseDetails(context, [
      { label: completedStepWasSigned ? 'Người vừa ký' : 'Người vừa duyệt', value: `${actorName} (${actorRole})` },
      { label: 'Bước vừa hoàn thành', value: completedStepName },
      { label: 'Bước tiếp theo', value: nextStepName },
      ...(comment ? [{ label: 'Ghi chú', value: comment }] : []),
    ]),
    actionUrl: getStudentPortalUrl(),
    actionLabel: 'Xem cổng sinh viên',
  });

  if (!nextStepDef?.role) return;

  const approvers = await getApproversForStep(nextStepDef, context.file);
  await sendToUsers(approvers, (user) => ({
    subject: nextStepNeedsSign
      ? `[CTUT] Có hồ sơ cần ký xác nhận: ${context.formName}`
      : `[CTUT] Có hồ sơ chờ xử lý: ${context.formName}`,
    heading: nextStepNeedsSign ? 'Có hồ sơ chờ ký xác nhận' : 'Có hồ sơ chờ xử lý',
    paragraphs: [
      `Kính gửi ${b(user.fullName)},`,
      `Hồ sơ ${b(context.formName)} của sinh viên ${b(context.submitterName)} đã qua bước ${b(completedStepName)}.`,
      `Hồ sơ đang chờ xử lý ở bước ${b(nextStepName)}.`,
    ],
    details: baseDetails(context, [
      { label: completedStepWasSigned ? 'Người vừa ký' : 'Người vừa duyệt', value: `${actorName} (${actorRole})` },
      { label: 'Bước cần xử lý', value: nextStepName },
      { label: 'Vai trò xử lý', value: getRoleLabel(nextStepDef.role) },
    ]),
    actionUrl: `${getAdminPortalUrl()}/workflows/pending`,
    actionLabel: 'Mở danh sách chờ duyệt',
  }));

  await workflowNotification.notifyStepAdvancedInApp({
    instance,
    nextStepDef,
    completedStep,
    actor,
    isFinal: false,
  });
};

export const notifyRejected = async ({ instance, actor, completedStep, comment }) => {
  const context = await loadSubmissionContext(instance);
  if (!context) return;

  const actorName = actor.fullName || actor.email || 'Người xử lý';
  const actorRole = getRoleLabel(actor.role);
  const stepName = completedStep?.stepName || 'Bước duyệt';

  await sendToStudent(context, {
    subject: `[CTUT] Đơn bị từ chối: ${context.formName}`,
    heading: 'Đơn đã bị từ chối',
    paragraphs: [
      `Xin chào ${b(context.submitterName)},`,
      `Đơn ${b(context.formName)} đã bị từ chối tại bước ${b(stepName)}.`,
      `Người xử lý: ${b(actorName)} (${escapeHtml(actorRole)}).`,
    ],
    details: baseDetails(context, [
      { label: 'Bước từ chối', value: stepName },
      { label: 'Người từ chối', value: `${actorName} (${actorRole})` },
      { label: 'Thời gian', value: formatDateTime() },
      ...(comment ? [{ label: 'Lý do', value: comment }] : []),
    ]),
    actionUrl: getStudentPortalUrl(),
    actionLabel: 'Xem cổng sinh viên',
  });

  // Báo email cho các cán bộ đã duyệt ở bước trước (vd: Chuyên viên đã duyệt khi Trưởng phòng/BGH từ chối)
  const actorId = String(actor?.id || actor?._id || '');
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
  if (priorApproverIds.length) {
    const priorApprovers = await User.find({
      _id: { $in: priorApproverIds },
      isActive: { $ne: false },
    })
      .select('email fullName role')
      .lean();
    await sendToUsers(priorApprovers, (u) => ({
      subject: `[CTUT] Hồ sơ đã duyệt bị từ chối: ${context.formName}`,
      heading: 'Hồ sơ đã duyệt bị từ chối ở bước sau',
      paragraphs: [
        `Kính gửi ${b(u.fullName)},`,
        `Hồ sơ ${b(context.formName)} của sinh viên ${b(context.submitterName)} (đã được duyệt ở bước trước) vừa bị từ chối tại bước ${b(stepName)}.`,
        `Người từ chối: ${b(actorName)} (${escapeHtml(actorRole)}). Hồ sơ đã được trả trực tiếp về sinh viên.`,
      ],
      details: baseDetails(context, [
        { label: 'Bước từ chối', value: stepName },
        { label: 'Người từ chối', value: `${actorName} (${actorRole})` },
        { label: 'Thời gian', value: formatDateTime() },
        ...(comment ? [{ label: 'Lý do từ chối', value: comment }] : []),
      ]),
      actionUrl: `${getAdminPortalUrl()}/workflows/processed`,
      actionLabel: 'Xem trạng thái hồ sơ đã duyệt',
    }));
  }

  await workflowNotification.notifyRejectedInApp({ instance, actor, completedStep, comment });
};

export const notifyReturned = async ({ instance, actor, completedStep, comment }) => {
  const context = await loadSubmissionContext(instance);
  if (!context) return;

  const actorName = actor.fullName || actor.email || 'Người xử lý';
  const actorRole = getRoleLabel(actor.role);
  const stepName = completedStep?.stepName || 'Bước duyệt';

  await sendToStudent(context, {
    subject: `[CTUT] Đơn được trả về: ${context.formName}`,
    heading: 'Đơn được trả về để chỉnh sửa',
    paragraphs: [
      `Xin chào ${b(context.submitterName)},`,
      `Đơn ${b(context.formName)} đã được trả về tại bước ${b(stepName)}.`,
      `Vui lòng chỉnh sửa và nộp lại theo hướng dẫn.`,
    ],
    details: baseDetails(context, [
      { label: 'Bước trả về', value: stepName },
      { label: 'Người trả về', value: `${actorName} (${actorRole})` },
      { label: 'Thời gian', value: formatDateTime() },
      ...(comment ? [{ label: 'Ghi chú', value: comment }] : []),
    ]),
    actionUrl: getStudentPortalUrl(),
    actionLabel: 'Mở cổng sinh viên',
  });
};

export const notifyCancelled = async ({ instance, actor, currentStep, reason }) => {
  const context = await loadSubmissionContext(instance);
  if (!context) return;

  const stepName =
    currentStep?.stepName || getRoleLabel(currentStep?.role) || 'Bước đang xử lý';
  const studentName = actor?.fullName || context.submitterName || 'Sinh viên';

  await sendToStudent(context, {
    subject: `[CTUT] Đã rút đơn: ${context.formName}`,
    heading: 'Bạn đã rút hồ sơ thành công',
    paragraphs: [
      `Xin chào ${b(context.submitterName)},`,
      `Hệ thống đã ghi nhận việc rút đơn ${b(context.formName)}.`,
      `Nếu cần tiếp tục thủ tục, vui lòng nộp đơn mới.`,
    ],
    details: baseDetails(context, [
      { label: 'Thời gian rút', value: formatDateTime() },
      { label: 'Bước lúc rút', value: stepName },
      ...(reason ? [{ label: 'Lý do rút', value: reason }] : []),
    ]),
    actionUrl: getStudentPortalUrl(),
    actionLabel: 'Mở cổng sinh viên',
  });

  const approvers = currentStep?.role ? await getApproversForStep(currentStep, context.file) : [];
  await sendToUsers(approvers, (user) => ({
    subject: `[CTUT] Sinh viên đã rút đơn: ${context.formName}`,
    heading: 'Hồ sơ đã bị rút',
    paragraphs: [
      `Kính gửi ${b(user.fullName)},`,
      `Sinh viên ${b(studentName)} đã rút đơn ${b(context.formName)} đang chờ xử lý.`,
      `Hồ sơ này không còn nằm trong danh sách chờ xử lý.`,
    ],
    details: baseDetails(context, [
      { label: 'Bước lúc rút', value: stepName },
      { label: 'Thời gian', value: formatDateTime() },
      ...(reason ? [{ label: 'Lý do rút', value: reason }] : []),
    ]),
    actionUrl: `${getAdminPortalUrl()}/workflows/pending`,
    actionLabel: 'Mở danh sách chờ duyệt',
  }));

  await workflowNotification.notifyCancelledInApp({
    instance,
    actor,
    currentStep,
    reason,
  });
};

const safeNotify = (taskName, fn) => {
  fn().catch((error) => {
    console.error(`[WorkflowEmail] ${taskName} failed:`, error.message);
  });
};

export const queueSubmissionCreated = (instance, workflow, submitterId, options = {}) =>
  safeNotify('notifySubmissionCreated', () =>
    notifySubmissionCreated(instance, workflow, submitterId, options),
  );

export const queueStepApproved = (payload) =>
  safeNotify('notifyStepApproved', () => notifyStepApproved(payload));

export const queueRejected = (payload) =>
  safeNotify('notifyRejected', () => notifyRejected(payload));

export const notifyReturnedToPrevious = async ({
  instance,
  actor,
  completedStep,
  previousStep,
  comment,
}) => {
  const context = await loadSubmissionContext(instance);
  if (!context || !previousStep?.role) return;

  const actorName = actor.fullName || actor.email || 'Người xử lý';
  const stepName = previousStep.stepName || getRoleLabel(previousStep.role);
  const approvers = await getApproversForStep(previousStep, context.file);

  await sendToUsers(approvers, (user) => ({
    subject: `[CTUT] Hồ sơ được trả về: ${context.formName}`,
    heading: 'Có hồ sơ được trả về để kiểm tra lại',
    paragraphs: [
      `Kính gửi ${b(user.fullName)},`,
      `Đơn ${b(context.formName)} của sinh viên ${b(context.submitterName)} được trả về bước ${b(stepName)}.`,
      `Người trả: ${b(actorName)}.`,
    ],
    details: baseDetails(context, [
      { label: 'Bước cần xử lý lại', value: stepName },
      ...(comment ? [{ label: 'Lý do', value: comment }] : []),
    ]),
    actionUrl: `${getAdminPortalUrl()}/workflows/pending`,
    actionLabel: 'Mở danh sách chờ xử lý',
  }));

  await workflowNotification.notifyStaffForStep({
    step: previousStep,
    type: 'signature_required',
    title: `Hồ sơ được trả về: ${context.formName}`,
    message: `Hồ sơ mã ${context.submissionCode} của ${context.submitterName} được ${actorName} trả về bước «${stepName}»${comment ? `: ${comment}` : ''}.`,
    entityId: context.fileId,
    file: context.file,
    includeAdmins: true,
  });
};

export const queueReturned = (payload) =>
  safeNotify('notifyReturned', () => notifyReturned(payload));

export const queueReturnedToPrevious = (payload) =>
  safeNotify('notifyReturnedToPrevious', () => notifyReturnedToPrevious(payload));

export const queueCancelled = (payload) =>
  safeNotify('notifyCancelled', () => notifyCancelled(payload));
