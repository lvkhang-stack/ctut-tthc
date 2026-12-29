import { Dropdown, Tag, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import {
  CheckCircleOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  DollarOutlined,
  DownOutlined,
  EditOutlined,
  EyeOutlined,
  FolderOpenOutlined,
  PaperClipOutlined,
  RollbackOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { ResponsiveTable } from '@/shared/components/ui/ResponsiveTable';
import { CellText } from '@/shared/components/ui/CellText';
import type { PendingTask, StaffProcessMode } from '../types/workflows.types';

export interface PendingDisplayRow {
  rowKey: string;
  isBatch: boolean;
  batchId?: string | null;
  items: PendingTask[];
  submissionIds: string[];
  submissionCode: string;
  formName: string;
  submittedBy: string;
  studentCode?: string;
  currentStep: string;
  currentStepFull?: string;
  currentStepAction?: PendingTask['currentStepAction'];
  requiresSignature: boolean;
  allowSign: boolean;
  allowReject: boolean;
  allowReturn: boolean;
  returnTo: 'student' | 'previous';
  attachmentsCount: number;
  deadlineAt?: string | null;
  daysRemaining?: number | null;
  isOverdue: boolean;
  submittedAt: string;
  tuitionRequired: boolean;
  tuitionPendingCount: number;
  tuitionStatus: 'not_required' | 'pending' | 'updated';
  tuitionMonthlyFeeText?: string;
  tuitionTotalPaidFeeText?: string;
  tuitionExportedAt?: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const resolveDaysRemaining = (task: Pick<PendingTask, 'daysRemaining' | 'deadlineAt'>): number | null => {
  if (typeof task.daysRemaining === 'number' && Number.isFinite(task.daysRemaining)) {
    return task.daysRemaining;
  }
  if (task.deadlineAt) {
    const deadline = new Date(task.deadlineAt).getTime();
    if (!Number.isNaN(deadline)) {
      return Math.ceil((deadline - Date.now()) / DAY_MS);
    }
  }
  return null;
};

export function groupPendingTasks(tasks: PendingTask[]): PendingDisplayRow[] {
  const batchGroups = new Map<string, PendingTask[]>();
  const singleTasks: PendingTask[] = [];

  for (const task of tasks) {
    if (task.batchId) {
      const key = `${task.batchId}::${task.currentStep}`;
      const list = batchGroups.get(key) || [];
      list.push(task);
      batchGroups.set(key, list);
    } else {
      singleTasks.push(task);
    }
  }

  const rows: PendingDisplayRow[] = [];

  const buildSingleRow = (task: PendingTask): PendingDisplayRow => ({
    rowKey: task.submissionId,
    isBatch: false,
    batchId: task.batchId || null,
    items: [task],
    submissionIds: [task.submissionId],
    submissionCode: task.submissionCode,
    formName: task.formName,
    submittedBy: task.submittedBy,
    studentCode: task.studentCode,
    currentStep: task.currentStep,
    currentStepFull: task.currentStepFull || task.currentStep,
    currentStepAction: task.currentStepAction,
    requiresSignature: task.requiresSignature === true,
    allowSign: task.allowSign !== false,
    allowReject: task.allowReject !== false,
    allowReturn: task.allowReturn !== false,
    returnTo: task.returnTo === 'previous' ? 'previous' : 'student',
    attachmentsCount: task.attachments?.length || 0,
    deadlineAt: task.deadlineAt,
    daysRemaining: resolveDaysRemaining(task),
    isOverdue: Boolean(task.isOverdue),
    submittedAt: task.submittedAt,
    tuitionRequired: Boolean(task.tuitionRequired),
    tuitionPendingCount: task.tuitionRequired && task.tuitionStatus !== 'updated' ? 1 : 0,
    tuitionStatus: task.tuitionStatus || 'not_required',
    tuitionMonthlyFeeText: task.tuitionMonthlyFeeText || '',
    tuitionTotalPaidFeeText: task.tuitionTotalPaidFeeText || '',
    tuitionExportedAt: task.tuitionExportedAt || null,
  });

  for (const [, rawItems] of batchGroups.entries()) {
    if (rawItems.length === 1) {
      rows.push(buildSingleRow(rawItems[0]));
      continue;
    }

    const items = [...rawItems].sort((a, b) =>
      String(a.studentCode || a.submittedBy || '').localeCompare(
        String(b.studentCode || b.submittedBy || ''),
        'vi',
      ),
    );
    const first = items[0];
    const uniqueForms = [...new Set(items.map((i) => i.formName).filter(Boolean))];
    const formName =
      uniqueForms.length === 1
        ? uniqueForms[0]
        : `${uniqueForms[0]} (+${uniqueForms.length - 1} loại khác)`;

    const names = items.map((i) => i.submittedBy).filter(Boolean);
    const submittedBySummary =
      names.length <= 2
        ? names.join(', ')
        : `${names.slice(0, 2).join(', ')} và ${names.length - 2} SV khác`;

    const minDays = items.reduce<number | null>((min, item) => {
      const d = resolveDaysRemaining(item);
      if (d == null) return min;
      return min == null ? d : Math.min(min, d);
    }, null);

    const latestSubmittedAt = items.reduce(
      (max, item) =>
        new Date(item.submittedAt || 0).getTime() > new Date(max || 0).getTime()
          ? item.submittedAt
          : max,
      first.submittedAt,
    );

    rows.push({
      rowKey: `batch::${first.batchId}::${first.currentStep}`,
      isBatch: true,
      batchId: first.batchId,
      items,
      submissionIds: items.map((i) => i.submissionId),
      submissionCode: `LÔ (${items.length})`,
      formName,
      submittedBy: submittedBySummary,
      currentStep: first.currentStep,
      currentStepFull: first.currentStepFull || first.currentStep,
      currentStepAction: first.currentStepAction,
      requiresSignature: items.some((i) => i.requiresSignature === true),
      allowSign: items.some((i) => i.allowSign !== false),
      allowReject: items.some((i) => i.allowReject !== false),
      allowReturn: items.some((i) => i.allowReturn !== false),
      returnTo: first.returnTo === 'previous' ? 'previous' : 'student',
      attachmentsCount: items.reduce((sum, i) => sum + (i.attachments?.length || 0), 0),
      deadlineAt: first.deadlineAt,
      daysRemaining: minDays,
      isOverdue: items.some((i) => Boolean(i.isOverdue)),
      submittedAt: latestSubmittedAt,
      tuitionRequired: items.some((i) => Boolean(i.tuitionRequired)),
      tuitionPendingCount: items.filter((i) => i.tuitionRequired && i.tuitionStatus !== 'updated').length,
      tuitionStatus: items.some((i) => i.tuitionRequired && i.tuitionStatus !== 'updated')
        ? 'pending'
        : items.some((i) => i.tuitionRequired)
          ? 'updated'
          : 'not_required',
    });
  }

  for (const task of singleTasks) {
    rows.push(buildSingleRow(task));
  }

  return rows.sort(
    (a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime(),
  );
}

interface PendingTasksTableProps {
  rows: PendingDisplayRow[];
  loading?: boolean;
  viewingId?: string | null;
  selectedRowKeys?: React.Key[];
  onSelectedRowKeysChange?: (keys: React.Key[], rows: PendingDisplayRow[]) => void;
  onView: (task: PendingTask) => void;
  onViewBatch: (row: PendingDisplayRow) => void;
  onProcess: (id: string, mode: StaffProcessMode) => void;
  onProcessBatch: (row: PendingDisplayRow, mode: StaffProcessMode | 'reject') => void;
  onReject: (id: string) => void;
  onReturn: (id: string) => void;
  onEditTuition?: (task: PendingTask) => void;
}

const renderDaysRemaining = (row: PendingDisplayRow) => {
  const days = row.daysRemaining ?? null;
  if (days == null) {
    return <span className="text-[var(--app-text-muted)]">Không giới hạn</span>;
  }
  if (row.isOverdue || days < 0) {
    const late = Math.abs(days);
    return <Tag color="error">{late === 0 ? 'Đã trễ hạn' : `Trễ ${late} ngày`}</Tag>;
  }
  if (days === 0) {
    return <Tag color="warning">Hết hạn hôm nay</Tag>;
  }
  if (days === 1) {
    return <Tag color="warning">Còn 1 ngày</Tag>;
  }
  if (days <= 3) {
    return <Tag color="orange">Còn {days} ngày</Tag>;
  }
  return <Tag color="success">Còn {days} ngày</Tag>;
};

export function PendingTasksTable({
  rows,
  loading,
  viewingId,
  selectedRowKeys,
  onSelectedRowKeysChange,
  onView,
  onViewBatch,
  onProcess,
  onProcessBatch,
  onReject,
  onReturn,
  onEditTuition,
}: PendingTasksTableProps) {
  const rowSelection: TableProps<PendingDisplayRow>['rowSelection'] | undefined =
    onSelectedRowKeysChange
      ? {
          selectedRowKeys,
          onChange: (keys, selectedRows) => onSelectedRowKeysChange(keys, selectedRows),
          preserveSelectedRowKeys: true,
        }
      : undefined;

  const columns = [
    {
      title: 'Mã / Lô',
      dataIndex: 'submissionCode',
      key: 'submissionCode',
      width: 110,
      ellipsis: true,
      render: (text: string, record: PendingDisplayRow) =>
        record.isBatch ? (
          <Tag color="geekblue" icon={<FolderOpenOutlined />} className="font-semibold m-0">
            {text}
          </Tag>
        ) : (
          <CellText mono strong>
            {text}
          </CellText>
        ),
    },
    {
      title: 'Hồ sơ',
      dataIndex: 'formName',
      key: 'formName',
      width: 240,
      ellipsis: false,
      render: (text: string, record: PendingDisplayRow) => (
        <div className="min-w-0 py-0.5">
          <CellText lines={2}>{text}</CellText>
          <div className="flex flex-wrap gap-1 mt-1 empty:hidden">
            {record.attachmentsCount > 0 && !record.isBatch && (
              <Tag
                color="gold"
                icon={<PaperClipOutlined />}
                className="m-0 text-[11px] leading-tight cursor-pointer"
                onClick={() => onView(record.items[0])}
              >
                {record.attachmentsCount} minh chứng
              </Tag>
            )}
            {record.tuitionRequired && record.tuitionPendingCount > 0 && (
              <Tooltip
                title={
                  record.isBatch
                    ? `Có ${record.tuitionPendingCount} hồ sơ trong lô đang chờ Phòng KH-TC xác nhận học phí`
                    : record.tuitionExportedAt
                      ? 'Đã xuất Excel gửi Phòng KH-TC. Bấm để nhập tay học phí nếu đã có số liệu.'
                      : 'Cần xuất Excel gửi Phòng KH-TC hoặc bấm vào đây để cập nhật 2 mục học phí trước khi duyệt.'
                }
              >
                <Tag
                  color="orange"
                  icon={<ClockCircleOutlined />}
                  className={`m-0 text-[11px] leading-tight ${!record.isBatch && onEditTuition ? 'cursor-pointer' : ''}`}
                  onClick={() => {
                    if (!record.isBatch && onEditTuition) onEditTuition(record.items[0]);
                  }}
                >
                  {record.isBatch
                    ? `Chờ học phí P.KH-TC (${record.tuitionPendingCount})`
                    : record.tuitionExportedAt
                      ? 'Đã gửi P.KH-TC · Chờ số liệu'
                      : 'Chờ P.KH-TC học phí'}
                </Tag>
              </Tooltip>
            )}
            {record.tuitionRequired && record.tuitionPendingCount === 0 && (
              <Tooltip
                title={
                  record.isBatch
                    ? 'Tất cả hồ sơ trong lô đã cập nhật học phí từ Phòng KH-TC'
                    : `Học phí/tháng: ${record.tuitionMonthlyFeeText || '—'} đ · Tổng đã nộp: ${record.tuitionTotalPaidFeeText || '—'} đ`
                }
              >
                <Tag
                  color="green"
                  icon={<CheckCircleOutlined />}
                  className={`m-0 text-[11px] leading-tight ${!record.isBatch && onEditTuition ? 'cursor-pointer' : ''}`}
                  onClick={() => {
                    if (!record.isBatch && onEditTuition) onEditTuition(record.items[0]);
                  }}
                >
                  Đã có học phí P.KH-TC
                </Tag>
              </Tooltip>
            )}
          </div>
        </div>
      ),
    },
    {
      title: 'Người nộp',
      dataIndex: 'submittedBy',
      key: 'submittedBy',
      width: 185,
      ellipsis: true,
      render: (text: string, record: PendingDisplayRow) => (
        <div className="min-w-0">
          <CellText
            title={
              record.isBatch
                ? record.items.map((i) => `${i.submittedBy}${i.studentCode ? ` (${i.studentCode})` : ''}`).join(', ')
                : text
            }
          >
            {text}
          </CellText>
          {!record.isBatch && record.studentCode ? (
            <div className="text-[11px] font-mono text-[var(--app-text-muted)]">
              {record.studentCode}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      title: 'Bước hiện tại',
      dataIndex: 'currentStep',
      key: 'currentStep',
      width: 210,
      ellipsis: true,
      render: (step: string, record: PendingDisplayRow) => (
        <Tooltip title={record.currentStepFull || step}>
          <Tag color="processing" className="max-w-full !inline-flex !m-0 align-middle">
            <span className="truncate">{step}</span>
          </Tag>
        </Tooltip>
      ),
    },
    {
      title: 'Hạn xử lý',
      key: 'daysRemaining',
      width: 135,
      render: (_: unknown, record: PendingDisplayRow) => renderDaysRemaining(record),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 145,
      fixed: 'right' as const,
      render: (_: unknown, record: PendingDisplayRow) => {
        if (record.isBatch) {
          return (
            <Dropdown.Button
              size="small"
              icon={<DownOutlined />}
              onClick={() => onViewBatch(record)}
              menu={{
                items: [
                  {
                    key: 'view-batch',
                    icon: <FolderOpenOutlined />,
                    label: `Xem danh sách (${record.items.length} SV)`,
                    onClick: () => onViewBatch(record),
                  },
                  { type: 'divider' as const },
                  ...(record.requiresSignature
                    ? []
                    : [
                        {
                          key: 'batch-approve',
                          icon: <CheckOutlined />,
                          label: 'Duyệt cả lô',
                          onClick: () => onProcessBatch(record, 'approve'),
                        },
                      ]),
                  ...(record.allowSign
                    ? [
                        {
                          key: 'batch-sign',
                          icon: <SafetyCertificateOutlined />,
                          label: 'Ký số cả lô',
                          onClick: () => onProcessBatch(record, 'sign'),
                        },
                        {
                          key: 'batch-handwritten',
                          icon: <EditOutlined />,
                          label: 'Ký tay cả lô',
                          onClick: () => onProcessBatch(record, 'handwritten'),
                        },
                      ]
                    : []),
                  ...(record.allowReject
                    ? [
                        { type: 'divider' as const },
                        {
                          key: 'batch-reject',
                          icon: <CloseOutlined />,
                          label: <span className="text-red-500">Từ chối cả lô</span>,
                          danger: true,
                          onClick: () => onProcessBatch(record, 'reject'),
                        },
                      ]
                    : []),
                ],
              }}
            >
              <FolderOpenOutlined /> <span className="hidden sm:inline">Xem lô</span>
            </Dropdown.Button>
          );
        }

        const singleTask = record.items[0];
        const waitingTuition = Boolean(
          singleTask.tuitionRequired && singleTask.tuitionStatus !== 'updated',
        );
        return (
          <Dropdown.Button
            size="small"
            loading={viewingId === singleTask.submissionId}
            icon={<DownOutlined />}
            onClick={() => onView(singleTask)}
            menu={{
              items: [
                ...(singleTask.tuitionRequired && onEditTuition
                  ? [
                      {
                        key: 'edit-tuition',
                        icon: <DollarOutlined />,
                        label: waitingTuition
                          ? 'Cập nhật học phí P.KH-TC'
                          : 'Sửa học phí P.KH-TC',
                        onClick: () => onEditTuition(singleTask),
                      },
                      { type: 'divider' as const },
                    ]
                  : []),
                ...(record.requiresSignature
                  ? []
                  : [
                      {
                        key: 'approve',
                        icon: <CheckOutlined />,
                        label: waitingTuition
                          ? 'Xác nhận duyệt (chờ học phí P.KH-TC)'
                          : 'Xác nhận duyệt',
                        disabled: waitingTuition,
                        onClick: () => onProcess(singleTask.submissionId, 'approve'),
                      },
                    ]),
                ...(record.allowSign
                  ? [
                      {
                        key: 'sign',
                        icon: <SafetyCertificateOutlined />,
                        label: 'Ký số',
                        onClick: () => onProcess(singleTask.submissionId, 'sign'),
                      },
                      {
                        key: 'handwritten',
                        icon: <EditOutlined />,
                        label: 'Ký tay',
                        onClick: () => onProcess(singleTask.submissionId, 'handwritten'),
                      },
                    ]
                  : []),
                ...(record.allowReturn
                  ? [
                      { type: 'divider' as const },
                      {
                        key: 'return',
                        icon: <RollbackOutlined />,
                        label: record.returnTo === 'previous' ? 'Trả về bước trước' : 'Trả về sinh viên',
                        onClick: () => onReturn(singleTask.submissionId),
                      },
                    ]
                  : []),
                ...(record.allowReject
                  ? [
                      { type: 'divider' as const },
                      {
                        key: 'reject',
                        icon: <CloseOutlined />,
                        label: <span className="text-red-500">Từ chối</span>,
                        danger: true,
                        onClick: () => onReject(singleTask.submissionId),
                      },
                    ]
                  : []),
              ],
            }}
          >
            <EyeOutlined /> <span className="hidden sm:inline">Xem</span>
          </Dropdown.Button>
        );
      },
    },
  ];

  return (
    <ResponsiveTable
      columns={columns}
      dataSource={rows}
      loading={loading}
      rowKey="rowKey"
      rowSelection={rowSelection}
    />
  );
}
