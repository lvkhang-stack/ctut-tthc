import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import LoaiDon from '../importForms/LoaiDon.model.js';
import User from '../users/user.model.js';
import { Workflow, WorkflowInstance } from '../workflows/workflow.model.js';
import { isAssistantRole, ROLES, ROLE_LABELS } from '../../config/roles.js';
import { formatConciseStepLabel } from '../../shared/utils/unitDisplay.js';
import * as workflowService from '../workflows/workflow.service.js';

const PROCEDURE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];
const POSITIVE_ACTIONS = new Set(['sign', 'signed', 'hand_signed', 'approve', 'approved', 'review', 'forward']);
const NEGATIVE_ACTIONS = new Set(['reject', 'rejected', 'returned']);

const completedActionLabel = (action) => {
  if (action === 'sign' || action === 'signed') return 'Đã ký số';
  if (action === 'hand_signed') return 'Đã ký tay';
  if (action === 'approve' || action === 'approved') return 'Đã phê duyệt';
  return 'Đã hoàn tất';
};

const formatWaitingStepLabel = (stepName) => {
  const clean = formatConciseStepLabel(String(stepName || '').trim());
  if (!clean) return 'Đang chờ xử lý';
  if (/^chờ\s+/i.test(clean)) return clean;
  return `Chờ ${clean}`;
};

/**
 * Chuẩn hóa trạng thái + nhãn phụ cho danh sách hoạt động gần đây,
 * tránh mâu thuẫn kiểu "Chờ duyệt" đi kèm "Đã phê duyệt" từ bước trước.
 */
export const resolveRecentStatusView = (inst) => {
  const status = inst?.status;
  if (status === 'completed') {
    const handled = [...(inst.steps || [])].reverse().find((step) => step?.action);
    return {
      status: 'approved',
      authType: completedActionLabel(handled?.action),
    };
  }

  if (status === 'rejected') {
    return {
      status: 'rejected',
      authType: 'Đã từ chối',
    };
  }

  if (status === 'cancelled') {
    return {
      status: 'cancelled',
      authType: '',
    };
  }

  if (status === 'pending' && Number(inst?.currentStepOrder || 0) === 0) {
    return {
      status: 'returned',
      authType: 'Chờ sinh viên chỉnh sửa',
    };
  }

  const wfSteps = Array.isArray(inst?.workflowId?.steps) ? inst.workflowId.steps : [];
  const currentStep = wfSteps.find((s) => s.stepOrder === inst?.currentStepOrder);
  const stepName =
    currentStep?.stepName ||
    (currentStep?.role ? ROLE_LABELS[currentStep.role] || currentStep.role : '');

  return {
    status: 'pending',
    authType: formatWaitingStepLabel(stepName),
  };
};

const buildLastSixMonths = () => {
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      label: `T${d.getMonth() + 1}`,
    });
  }
  return months;
};

const getMonthlyStats = async () => {
  const months = buildLastSixMonths();
  const rangeStart = new Date(months[0].year, months[0].month - 1, 1);

  const [createdAgg, approvedAgg] = await Promise.all([
    WorkflowInstance.aggregate([
      { $match: { createdAt: { $gte: rangeStart } } },
      {
        $group: {
          _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
    ]),
    WorkflowInstance.aggregate([
      {
        $match: {
          status: 'completed',
          $or: [
            { completedAt: { $gte: rangeStart } },
            { completedAt: null, updatedAt: { $gte: rangeStart } },
          ],
        },
      },
      {
        $addFields: {
          approvedAt: { $ifNull: ['$completedAt', '$updatedAt'] },
        },
      },
      {
        $group: {
          _id: { year: { $year: '$approvedAt' }, month: { $month: '$approvedAt' } },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const createdMap = new Map(
    createdAgg.map((row) => [`${row._id.year}-${row._id.month}`, row.count]),
  );
  const approvedMap = new Map(
    approvedAgg.map((row) => [`${row._id.year}-${row._id.month}`, row.count]),
  );

  return months.map(({ year, month, label }) => {
    const key = `${year}-${month}`;
    return {
      month: label,
      requests: createdMap.get(key) || 0,
      approved: approvedMap.get(key) || 0,
    };
  });
};

const getByProcedure = async (totalAll = 0) => {
  const rows = await WorkflowInstance.aggregate([
    {
      $lookup: {
        from: Workflow.collection.name,
        localField: 'workflowId',
        foreignField: '_id',
        as: 'workflow',
      },
    },
    { $unwind: { path: '$workflow', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: LoaiDon.collection.name,
        localField: 'workflow.loaiDonId',
        foreignField: '_id',
        as: 'loaiDon',
      },
    },
    { $unwind: { path: '$loaiDon', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: { $ifNull: ['$loaiDon.tenDon', 'Không xác định'] },
        value: { $sum: 1 },
      },
    },
    { $sort: { value: -1 } },
    { $limit: 6 },
  ]);

  const denominator = totalAll > 0 ? totalAll : rows.reduce((sum, row) => sum + row.value, 0) || 1;

  return rows.map((row, index) => ({
    name: row._id,
    value: row.value,
    percentage: Math.round((row.value / denominator) * 1000) / 10,
    color: PROCEDURE_COLORS[index % PROCEDURE_COLORS.length],
  }));
};

const getRecentActivities = async (limit = 8) => {
  const rows = await WorkflowInstance.find()
    .sort({ updatedAt: -1 })
    .limit(limit)
    .populate({ path: 'workflowId', model: Workflow, select: 'steps' })
    .populate({
      path: 'generatedFileId',
      model: GeneratedFile,
      select: 'tenDon tenNguoiGui submittedBy trangThai',
      populate: { path: 'submittedBy', model: User, select: 'fullName studentId' },
    })
    .lean();

  return rows.map((inst) => {
    const file = inst.generatedFileId;
    const submitter = file?.submittedBy;
    const view = resolveRecentStatusView(inst);
    return {
      id: String(inst._id),
      studentName: submitter?.fullName || file?.tenNguoiGui || 'Không rõ',
      studentId: submitter?.studentId || '',
      formName: file?.tenDon || 'Hồ sơ hành chính',
      status: view.status,
      authType: view.authType,
      updatedAt: inst.updatedAt || inst.createdAt,
    };
  });
};

const buildStaffStats = async (user) => {
  const [pendingTasks, processedTasks] = await Promise.all([
    workflowService.getPendingTasks(user),
    workflowService.getProcessedTasks(user),
  ]);

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const pendingIds = new Set(pendingTasks.map((t) => String(t.submissionId)));
  const uniqueScope = [
    ...pendingTasks.map((t) => ({ ...t, _scopeType: 'pending' })),
    ...processedTasks
      .filter((t) => !pendingIds.has(String(t.submissionId)))
      .map((t) => ({ ...t, _scopeType: 'processed' })),
  ];

  const completedThisMonth = processedTasks.filter((t) => {
    if (!POSITIVE_ACTIONS.has(t.myActionRaw)) return false;
    const at = t.myActionAt ? new Date(t.myActionAt) : null;
    return at && !Number.isNaN(at.getTime()) && at >= startOfMonth;
  }).length;

  const rejectedCount = processedTasks.filter((t) => NEGATIVE_ACTIONS.has(t.myActionRaw)).length;
  const overdueCount = pendingTasks.filter((t) => t.isOverdue).length;

  // Biểu đồ 6 tháng gần nhất theo phạm vi hồ sơ của cán bộ này
  const months = buildLastSixMonths();
  const createdMap = new Map();
  const approvedMap = new Map();
  const addToMonth = (map, dateValue) => {
    if (!dateValue) return;
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return;
    const key = `${d.getFullYear()}-${d.getMonth() + 1}`;
    map.set(key, (map.get(key) || 0) + 1);
  };

  for (const item of uniqueScope) {
    addToMonth(createdMap, item.submittedAt || item.myActionAt);
  }
  for (const item of processedTasks) {
    if (POSITIVE_ACTIONS.has(item.myActionRaw)) {
      addToMonth(approvedMap, item.myActionAt);
    }
  }

  const monthly = months.map(({ year, month, label }) => {
    const key = `${year}-${month}`;
    return {
      month: label,
      requests: createdMap.get(key) || 0,
      approved: approvedMap.get(key) || 0,
    };
  });

  // Phân loại thủ tục trong phạm vi cán bộ
  const procCount = new Map();
  for (const item of uniqueScope) {
    const name = item.formName || 'Không xác định';
    procCount.set(name, (procCount.get(name) || 0) + 1);
  }
  const denom = uniqueScope.length || 1;
  const byProcedure = [...procCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, value], index) => ({
      name,
      value,
      percentage: Math.round((value / denom) * 1000) / 10,
      color: PROCEDURE_COLORS[index % PROCEDURE_COLORS.length],
    }));

  // Hoạt động gần đây: hồ sơ chờ mình xử lý + hồ sơ mình vừa xử lý
  const recentCombined = [
    ...pendingTasks.map((t) => ({
      id: String(t._id || t.submissionId),
      studentName: t.submittedBy || 'Không rõ',
      studentId: '',
      formName: t.formName || 'Hồ sơ hành chính',
      status: 'pending',
      authType: formatWaitingStepLabel(t.currentStep),
      updatedAt: t.submittedAt || new Date().toISOString(),
    })),
    ...processedTasks
      .filter((t) => !pendingIds.has(String(t.submissionId)))
      .map((t) => {
        let status = 'approved';
        if (t.instanceStatus === 'cancelled') status = 'cancelled';
        else if (t.instanceStatus === 'rejected' || t.myActionRaw === 'reject' || t.myActionRaw === 'rejected') {
          status = 'rejected';
        } else if (t.myActionRaw === 'returned') {
          status = 'returned';
        }
        return {
          id: String(t._id || t.submissionId),
          studentName: t.submittedBy || 'Không rõ',
          studentId: '',
          formName: t.formName || 'Hồ sơ hành chính',
          status,
          authType: status === 'cancelled' ? '' : t.myAction || 'Đã xử lý',
          updatedAt: t.myActionAt || t.submittedAt || new Date().toISOString(),
        };
      }),
  ]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 8);

  return {
    mode: 'staff',
    totalSubmissions: uniqueScope.length,
    pendingApprovals: pendingTasks.length,
    completedThisMonth,
    rejectedCount,
    overdueCount,
    totalUsers: 0,
    monthly,
    byProcedure,
    recent: recentCombined,
  };
};

export const getStats = async (user) => {
  if (user && isAssistantRole(user.role)) {
    const assistant = await workflowService.getAssistantDashboardStats(user);
    return {
      mode: 'assistant',
      totalSubmissions: assistant.totalInScope,
      pendingApprovals: assistant.waitingLeader,
      myPendingCount: assistant.myPendingCount ?? 0,
      completedThisMonth: assistant.completedThisMonth,
      rejectedCount: 0,
      totalUsers: 0,
      overdueCount: assistant.overdue,
      dueSoonCount: assistant.dueSoon,
      waitingLeader: assistant.waitingLeader,
      monthly: [],
      byProcedure: [],
      recent: (assistant.remindList || []).map((item) => ({
        id: item.submissionId,
        studentName: item.submittedBy,
        studentId: '',
        formName: item.formName,
        status: item.isOverdue ? 'rejected' : 'pending',
        authType: item.isOverdue
          ? 'Quá hạn — cần nhắc'
          : item.isDueSoon
            ? 'Sắp quá hạn — cần nhắc'
            : 'Chờ lãnh đạo ký',
        updatedAt: item.updatedAt,
        kind: item.kind,
        submissionCode: item.submissionCode,
      })),
      remindList: assistant.remindList,
    };
  }

  // Cán bộ / Lãnh đạo (Phó Hiệu trưởng, Trưởng phòng, Trưởng khoa, CVHT...):
  // chỉ thống kê đúng hồ sơ thuộc thẩm quyền xử lý của tài khoản, khớp 100% với trang "Hồ sơ chờ ký"
  if (user && user.role !== ROLES.ADMIN) {
    return buildStaffStats(user);
  }

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const [total, pending, completedThisMonth, rejected, totalUsers, monthly, recent] =
    await Promise.all([
      WorkflowInstance.countDocuments(),
      WorkflowInstance.countDocuments({
        $or: [
          { status: { $in: ['in_progress', 'overdue'] } },
          { status: 'pending', currentStepOrder: { $gt: 0 } },
        ],
      }),
      WorkflowInstance.countDocuments({
        status: 'completed',
        $or: [
          { completedAt: { $gte: startOfMonth } },
          { completedAt: null, updatedAt: { $gte: startOfMonth } },
        ],
      }),
      WorkflowInstance.countDocuments({ status: 'rejected' }),
      User.countDocuments({ isActive: { $ne: false } }),
      getMonthlyStats(),
      getRecentActivities(8),
    ]);

  const byProcedure = await getByProcedure(total);

  return {
    mode: 'default',
    totalSubmissions: total,
    pendingApprovals: pending,
    completedThisMonth,
    rejectedCount: rejected,
    totalUsers,
    monthly,
    byProcedure,
    recent,
  };
};
