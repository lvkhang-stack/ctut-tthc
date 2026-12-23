import Notification from './notification.model.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import { Workflow, WorkflowInstance } from '../workflows/workflow.model.js';
import { ROLE_LABELS } from '../../config/roles.js';
import { sendEmailNotification } from './channels/emailChannel.js';

const DEDUPE_TTL_MS = 5 * 60 * 1000;
const lastDedupedByUser = new Map();

const ACTION_WAITING_TYPES = new Set(['signature_required', 'deadline_warning']);

const STEP_ACTION_VERB = {
  signed: 'đã ký số',
  sign: 'đã ký số',
  hand_signed: 'đã ký tay',
  approved: 'đã duyệt',
  approve: 'đã duyệt',
  rejected: 'đã từ chối',
  reject: 'đã từ chối',
  returned: 'đã trả về chỉnh sửa',
  review: 'đã xem xét',
  forward: 'đã chuyển tiếp',
};

const replacePendingTitlePrefix = (title, nextPrefix) => {
  const raw = String(title || '').trim();
  if (!raw) return nextPrefix;
  if (/^hồ sơ chờ xử lý\s*:/i.test(raw)) {
    return raw.replace(/^hồ sơ chờ xử lý\s*:/i, `${nextPrefix}:`);
  }
  if (/^nhắc nhở quá hạn\s*:/i.test(raw) || /^hồ sơ quá hạn\s*:/i.test(raw)) {
    return raw.replace(/^(nhắc nhở|hồ sơ) quá hạn\s*:/i, `${nextPrefix}:`);
  }
  return raw;
};

const sanitizePendingMessage = (message) =>
  String(message || '')
    .replace(/đang chờ bạn ở bước/gi, 'đang chờ xử lý ở bước')
    .replace(/Bạn cần xử lý bước/gi, 'Cần xử lý bước');

const summarizeHandledMessage = (message, statusSummary) => {
  const raw = String(message || '').trim();
  if (!raw) return statusSummary;
  const cleaned = raw
    .replace(/\s*đang chờ (?:bạn |xử lý )?ở bước[^.]*\.?/i, '')
    .replace(/\s*(?:Bạn )?cần xử lý bước[^.]*\.?/i, '')
    .replace(/\s*đang chờ xử lý[^.]*\.?/i, '')
    .replace(/\s*đã quá hạn[^.]*\.?/i, '')
    .trim()
    .replace(/[.,;:\-–—]+$/g, '')
    .trim();
  return cleaned ? `${cleaned} — ${statusSummary}` : statusSummary;
};

/**
 * Tính trạng thái hiển thị thực tế của 1 thông báo dựa trên trạng thái hiện hành
 * của hồ sơ (GeneratedFile + WorkflowInstance) để tránh hiện "Chờ xử lý" cho đơn đã ký/từ chối.
 */
export const resolveNotificationLiveState = (notification, { file = null, instance = null, userId = null } = {}) => {
  const type = notification?.type || 'system';
  const defaultMeta = {
    isHandled: false,
    resolvedStatus: 'active',
    displayType: type,
    displayTitle: notification?.title || '',
    displayMessage: sanitizePendingMessage(notification?.message || ''),
    targetPath: ACTION_WAITING_TYPES.has(type) || type === 'submission_in_progress'
      ? '/workflows/pending'
      : type === 'submission_cancelled'
        ? '/workflows/processed'
        : '/notifications',
  };

  if (!ACTION_WAITING_TYPES.has(type) || (!file && !instance)) {
    return defaultMeta;
  }

  const instStatus = instance?.status || '';
  const fileStatus = file?.trangThai || '';
  const steps = Array.isArray(instance?.steps) ? instance.steps : [];
  const uid = userId ? String(userId) : '';
  const myLatestStep = uid
    ? [...steps]
        .filter((s) => s?.handledBy && String(s.handledBy) === uid && s.action)
        .sort((a, b) => new Date(b.handledAt || 0) - new Date(a.handledAt || 0))[0]
    : null;
  const myVerb = myLatestStep?.action ? STEP_ACTION_VERB[myLatestStep.action] : '';

  if (instStatus === 'completed' || fileStatus === 'da_duyet') {
    const suffix = myVerb ? `Đã hoàn tất (${myVerb}).` : 'Hồ sơ đã hoàn tất.';
    return {
      isHandled: true,
      resolvedStatus: 'completed',
      displayType: 'submission_approved',
      displayTitle: replacePendingTitlePrefix(notification.title, 'Hồ sơ đã hoàn tất'),
      displayMessage: summarizeHandledMessage(notification.message, suffix),
      targetPath: '/workflows/processed',
    };
  }

  if (instStatus === 'rejected' || fileStatus === 'tu_choi') {
    const suffix = myVerb ? `Đã từ chối (${myVerb}).` : 'Hồ sơ đã bị từ chối.';
    return {
      isHandled: true,
      resolvedStatus: 'rejected',
      displayType: 'submission_rejected',
      displayTitle: replacePendingTitlePrefix(notification.title, 'Hồ sơ đã từ chối'),
      displayMessage: summarizeHandledMessage(notification.message, suffix),
      targetPath: '/workflows/processed',
    };
  }

  if (instStatus === 'cancelled' || fileStatus === 'da_huy') {
    return {
      isHandled: true,
      resolvedStatus: 'cancelled',
      displayType: 'submission_cancelled',
      displayTitle: replacePendingTitlePrefix(notification.title, 'Hồ sơ SV đã rút'),
      displayMessage: summarizeHandledMessage(notification.message, 'Sinh viên đã rút hồ sơ này.'),
      targetPath: '/workflows/processed',
    };
  }

  if ((instStatus === 'pending' && Number(instance?.currentStepOrder || 0) === 0) || fileStatus === 'nhap') {
    return {
      isHandled: true,
      resolvedStatus: 'returned',
      displayType: 'submission_returned',
      displayTitle: replacePendingTitlePrefix(notification.title, 'Hồ sơ đã trả về SV'),
      displayMessage: summarizeHandledMessage(notification.message, 'Đã trả về sinh viên chỉnh sửa.'),
      targetPath: '/workflows/processed',
    };
  }

  // Hồ sơ vẫn đang trong quy trình, nhưng người dùng này đã xử lý xong bước của mình và chuyển sang bước khác
  if (
    myLatestStep &&
    instance &&
    Number(myLatestStep.stepOrder) !== Number(instance.currentStepOrder)
  ) {
    const wfSteps = Array.isArray(instance.workflowId?.steps) ? instance.workflowId.steps : [];
    const currentStepDef = wfSteps.find((s) => s.stepOrder === instance.currentStepOrder);
    const nextStepName =
      currentStepDef?.stepName ||
      (currentStepDef?.role ? ROLE_LABELS[currentStepDef.role] || currentStepDef.role : '');
    const actionText = myVerb ? `${myVerb.charAt(0).toUpperCase()}${myVerb.slice(1)}` : 'Đã xử lý';
    const suffix = nextStepName
      ? `${actionText} — hiện chuyển sang bước «${nextStepName}».`
      : `${actionText} và chuyển bước tiếp theo.`;
    return {
      isHandled: true,
      resolvedStatus: 'forwarded',
      displayType: 'submission_in_progress',
      displayTitle: replacePendingTitlePrefix(notification.title, 'Hồ sơ đã chuyển bước'),
      displayMessage: summarizeHandledMessage(notification.message, suffix),
      targetPath: '/workflows/processed',
    };
  }

  return defaultMeta;
};

/** Giữ bản mới nhất theo (entityId, type); xóa bản trùng (giới hạn tần suất để tránh quét toàn bộ mỗi lần poll) */
export const dedupeEntityNotificationsForUser = async (userId, { force = false } = {}) => {
  const key = String(userId || '');
  if (!key) return 0;
  const now = Date.now();
  if (!force && now - (lastDedupedByUser.get(key) || 0) < DEDUPE_TTL_MS) {
    return 0;
  }
  lastDedupedByUser.set(key, now);

  const rows = await Notification.find({
    recipientId: userId,
    entityId: { $ne: null },
  })
    .sort({ createdAt: -1 })
    .limit(500)
    .select('_id entityId type createdAt')
    .lean();

  const seen = new Set();
  const toDelete = [];
  for (const row of rows) {
    const key = `${String(row.entityId)}:${row.type}`;
    if (seen.has(key)) {
      toDelete.push(row._id);
    } else {
      seen.add(key);
    }
  }
  if (toDelete.length) {
    await Notification.deleteMany({ _id: { $in: toDelete } });
  }
  return toDelete.length;
};

const enrichWithSubmissionFiles = async (notifications = [], userId = null) => {
  const ids = [
    ...new Set(
      notifications
        .filter((n) => (n.entityType === 'GeneratedFile' || !n.entityType) && n.entityId)
        .map((n) => String(n.entityId)),
    ),
  ];
  if (!ids.length) {
    return notifications.map((n) => {
      const obj = typeof n.toObject === 'function' ? n.toObject() : { ...n };
      const live = resolveNotificationLiveState(obj, { userId });
      return { ...obj, ...live, fileUrl: null, formName: null, canViewFile: false };
    });
  }

  const [files, instances] = await Promise.all([
    GeneratedFile.find({ _id: { $in: ids } })
      .select('_id duongDanFile tenDon trangThai')
      .lean(),
    WorkflowInstance.find({ generatedFileId: { $in: ids } })
      .populate({ path: 'workflowId', model: Workflow, select: 'steps' })
      .select('_id generatedFileId workflowId status currentStepOrder steps')
      .lean(),
  ]);
  const fileMap = new Map(files.map((f) => [String(f._id), f]));
  const instanceMap = new Map(instances.map((inst) => [String(inst.generatedFileId), inst]));
  const staleUnreadIds = [];

  const enriched = notifications.map((n) => {
    const obj = typeof n.toObject === 'function' ? n.toObject() : { ...n };
    const key = n.entityId ? String(n.entityId) : '';
    const file = key ? fileMap.get(key) : null;
    const instance = key ? instanceMap.get(key) : null;
    const live = resolveNotificationLiveState(obj, { file, instance, userId });

    if (live.isHandled && !obj.isRead) {
      staleUnreadIds.push(obj._id);
      obj.isRead = true;
    }

    return {
      ...obj,
      ...live,
      fileUrl: file?.duongDanFile || null,
      formName: file?.tenDon || null,
      canViewFile: Boolean(file?.duongDanFile),
    };
  });

  if (staleUnreadIds.length) {
    await Notification.updateMany(
      { _id: { $in: staleUnreadIds }, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
    ).catch(() => {});
  }

  return enriched;
};

export const markEntityActionNotificationsRead = async (entityId, recipientId = null) => {
  if (!entityId) return;
  const filter = {
    entityId,
    type: { $in: ['signature_required', 'deadline_warning'] },
    isRead: false,
  };
  if (recipientId) filter.recipientId = recipientId;
  await Notification.updateMany(filter, { $set: { isRead: true, readAt: new Date() } }).catch(
    () => {},
  );
};

export const getByUser = async (userId, query = {}) => {
  await dedupeEntityNotificationsForUser(userId);
  const filter = { recipientId: userId };
  if (query.isRead !== undefined) filter.isRead = query.isRead === 'true';
  const limit = Math.min(Number(query.limit) || 80, 100);
  const rows = await Notification.find(filter).sort({ createdAt: -1 }).limit(limit);
  return enrichWithSubmissionFiles(rows, userId);
};

export const getUnreadCount = async (userId) => {
  await dedupeEntityNotificationsForUser(userId);
  const unreadActionRows = await Notification.find({
    recipientId: userId,
    isRead: false,
    type: { $in: ['signature_required', 'deadline_warning'] },
    entityId: { $ne: null },
  })
    .limit(50)
    .lean();
  if (unreadActionRows.length) {
    await enrichWithSubmissionFiles(unreadActionRows, userId);
  }
  return Notification.countDocuments({ recipientId: userId, isRead: false });
};

export const markAsRead = (id, userId) =>
  Notification.findOneAndUpdate(
    { _id: id, recipientId: userId },
    { isRead: true, readAt: new Date() },
  );

export const markAllAsRead = (userId) =>
  Notification.updateMany(
    { recipientId: userId, isRead: false },
    { isRead: true, readAt: new Date() },
  );

export const create = async (data) => {
  const notification = await Notification.create(data);
  if (data.channels?.includes('email')) {
    await sendEmailNotification(notification);
  }
  return notification;
};

export const findUnreadByEntity = (recipientId, entityId, type) =>
  Notification.findOne({
    recipientId,
    entityId,
    type,
    isRead: false,
  }).select('_id');

/** Bản ghi gần nhất theo entity + type (đã đọc hoặc chưa) — dùng sync overview */
export const findLatestByEntity = (recipientId, entityId, type) =>
  Notification.findOne({
    recipientId,
    entityId,
    type,
  }).sort({ createdAt: -1 });

/**
 * Upsert 1 thông báo / (user + entity + type) — tránh double khi sync song song
 * hoặc notify nhiều đường (bước hiện tại + lãnh đạo).
 */
export const upsertEntityNotification = async ({
  recipientId,
  type,
  title,
  message,
  entityId,
  entityType = 'GeneratedFile',
  markUnreadOnChange = false,
}) => {
  if (!recipientId || !entityId || !type) {
    return create({
      recipientId,
      type,
      title,
      message,
      entityType,
      entityId,
      channels: ['in_app'],
    });
  }

  try {
    const existing = await Notification.findOne({ recipientId, entityId, type }).sort({
      createdAt: -1,
    });

    if (existing) {
      const changed = existing.title !== title || existing.message !== message;
      if (!changed) {
        await Notification.deleteMany({
          recipientId,
          entityId,
          type,
          _id: { $ne: existing._id },
        });
        return existing;
      }
      existing.title = title;
      existing.message = message;
      if (markUnreadOnChange || type === 'deadline_warning') {
        existing.isRead = false;
        existing.readAt = undefined;
      }
      await existing.save();
      await Notification.deleteMany({
        recipientId,
        entityId,
        type,
        _id: { $ne: existing._id },
      });
      return existing;
    }

    return await create({
      recipientId,
      type,
      title,
      message,
      entityType,
      entityId,
      channels: ['in_app'],
    });
  } catch (err) {
    // Race: bản ghi vừa được tạo bởi request song song
    if (err?.code === 11000) {
      const latest = await findLatestByEntity(recipientId, entityId, type);
      if (latest) {
        await Notification.deleteMany({
          recipientId,
          entityId,
          type,
          _id: { $ne: latest._id },
        });
      }
      return latest;
    }
    throw err;
  }
};
