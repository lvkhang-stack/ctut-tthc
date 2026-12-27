import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, Modal, Segmented, Select, Space, Table, Tag, Tooltip, message } from 'antd';
import {
  ClearOutlined,
  DownloadOutlined,
  EyeOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  SearchOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import type { ColumnsType } from 'antd/es/table';
import { ResponsiveTable } from '@/shared/components/ui/ResponsiveTable';
import { CellText } from '@/shared/components/ui/CellText';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { PdfViewerModal, normalizePdfOrImageBlob } from '@/shared/components/ui/PdfViewerModal';
import { workflowsApi } from '../services/workflowsApi';
import type { ProcessedTask } from '../types/workflows.types';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';

const statusColor: Record<string, string> = {
  in_progress: 'processing',
  completed: 'success',
  rejected: 'error',
  cancelled: 'default',
  overdue: 'warning',
  pending: 'default',
};

const statusLabel: Record<string, string> = {
  in_progress: 'Đang xử lý',
  completed: 'Hoàn tất',
  rejected: 'Từ chối',
  cancelled: 'SV đã hủy',
  overdue: 'Trễ hạn',
  pending: 'Chờ gửi lại',
};

interface ProcessedDisplayRow {
  rowKey: string;
  isBatch: boolean;
  batchId?: string | null;
  items: ProcessedTask[];
  submissionIds: string[];
  submissionCode: string;
  formName: string;
  submittedBy: string;
  studentCode?: string;
  myAction: string;
  myActionAt: string;
  instanceStatus: string;
  fileUrl?: string;
  downloadFileName?: string;
  documentNumber?: string | null;
  currentStepName?: string | null;
  rejectedStepName?: string | null;
  rejectedByName?: string | null;
  rejectedReason?: string | null;
}

const AUTO_BATCH_WINDOW_MS = 15_000;

function groupProcessedTasks(tasks: ProcessedTask[]): ProcessedDisplayRow[] {
  const sorted = [...tasks].sort(
    (a, b) => new Date(b.myActionAt || 0).getTime() - new Date(a.myActionAt || 0).getTime(),
  );

  const explicitGroups = new Map<string, ProcessedTask[]>();
  const legacyTasks: ProcessedTask[] = [];

  for (const task of sorted) {
    if (task.batchId) {
      const list = explicitGroups.get(task.batchId) || [];
      list.push(task);
      explicitGroups.set(task.batchId, list);
    } else {
      legacyTasks.push(task);
    }
  }

  // Gộp tự động các hồ sơ đã ký cùng lô trước khi có trường batchId (cùng hành động, trong vòng 15 giây)
  const legacyBuckets: ProcessedTask[][] = [];
  for (const task of legacyTasks) {
    const ts = new Date(task.myActionAt || 0).getTime();
    const matched = legacyBuckets.find((bucket) => {
      const head = bucket[0];
      const headTs = new Date(head.myActionAt || 0).getTime();
      return (
        head.myAction === task.myAction &&
        !Number.isNaN(ts) &&
        !Number.isNaN(headTs) &&
        Math.abs(headTs - ts) <= AUTO_BATCH_WINDOW_MS
      );
    });
    if (matched) {
      matched.push(task);
    } else {
      legacyBuckets.push([task]);
    }
  }

  const allGroups: Array<{ batchId?: string | null; items: ProcessedTask[] }> = [
    ...[...explicitGroups.entries()].map(([batchId, items]) => ({ batchId, items })),
    ...legacyBuckets.map((items) => ({ batchId: null, items })),
  ];

  const rows: ProcessedDisplayRow[] = allGroups.map((group, idx) => {
    const items = [...group.items].sort((a, b) =>
      String(a.studentCode || a.submittedBy || '').localeCompare(
        String(b.studentCode || b.submittedBy || ''),
        'vi',
      ),
    );
    const first = items[0];
    const latestAt = items.reduce(
      (max, item) =>
        new Date(item.myActionAt || 0).getTime() > new Date(max || 0).getTime()
          ? item.myActionAt
          : max,
      first.myActionAt,
    );

    if (items.length === 1) {
      return {
        rowKey: first._id || first.submissionId,
        isBatch: false,
        batchId: null,
        items,
        submissionIds: [first.submissionId],
        submissionCode: first.submissionCode,
        formName: first.formName,
        submittedBy: first.submittedBy,
        studentCode: first.studentCode,
        myAction: first.myAction,
        myActionAt: first.myActionAt,
        instanceStatus: first.instanceStatus,
        fileUrl: first.fileUrl,
        downloadFileName: first.downloadFileName,
        documentNumber: first.documentNumber,
        currentStepName: first.currentStepName,
        rejectedStepName: first.rejectedStepName,
        rejectedByName: first.rejectedByName,
        rejectedReason: first.rejectedReason,
      };
    }

    const uniqueForms = [...new Set(items.map((i) => i.formName).filter(Boolean))];
    const formName =
      uniqueForms.length === 1 ? uniqueForms[0] : `${uniqueForms[0]} (+${uniqueForms.length - 1} loại khác)`;

    const names = items.map((i) => i.submittedBy).filter(Boolean);
    const submittedBySummary =
      names.length <= 2
        ? names.join(', ')
        : `${names.slice(0, 2).join(', ')} và ${names.length - 2} SV khác`;

    const uniqueStatuses = new Set(items.map((i) => i.instanceStatus));
    const instanceStatus = uniqueStatuses.size === 1 ? first.instanceStatus : 'in_progress';

    return {
      rowKey: group.batchId || `auto-batch-${latestAt}-${idx}`,
      isBatch: true,
      batchId: group.batchId,
      items,
      submissionIds: items.map((i) => i.submissionId),
      submissionCode: `LÔ (${items.length})`,
      formName,
      submittedBy: submittedBySummary,
      myAction: first.myAction,
      myActionAt: latestAt,
      instanceStatus,
    };
  });

  return rows.sort(
    (a, b) => new Date(b.myActionAt || 0).getTime() - new Date(a.myActionAt || 0).getTime(),
  );
}

function triggerBrowserDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

type ProcessedActionFilter = 'all' | 'approved' | 'rejected';
const POSITIVE_RAW = new Set(['sign', 'signed', 'hand_signed', 'approve', 'approved', 'review', 'forward']);
const NEGATIVE_RAW = new Set(['reject', 'rejected', 'returned']);

const parseActionFilter = (val: string | null): ProcessedActionFilter =>
  val === 'approved' || val === 'rejected' ? val : 'all';

export function ProcessedApprovalsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tasks, setTasks] = useState<ProcessedTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState(() => searchParams.get('q') || '');
  const [formFilter, setFormFilter] = useState<string | undefined>(
    () => searchParams.get('form') || undefined,
  );
  const [actionFilter, setActionFilter] = useState<ProcessedActionFilter>(() =>
    parseActionFilter(searchParams.get('filter')),
  );
  const [viewingKey, setViewingKey] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [pdfModal, setPdfModal] = useState<{
    open: boolean;
    loading: boolean;
    blob: Blob | null;
    isImage: boolean;
    title: string;
    fileName: string;
  }>({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
  const pdfSeqRef = useRef(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [viewingBatch, setViewingBatch] = useState<ProcessedDisplayRow | null>(null);
  const [batchSearch, setBatchSearch] = useState('');

  useEffect(() => {
    setActionFilter(parseActionFilter(searchParams.get('filter')));
    const paramQ = searchParams.get('q') || '';
    setSearchText((prev) => (prev.trim() === paramQ ? prev : paramQ));
    setFormFilter(searchParams.get('form') || undefined);
  }, [searchParams]);

  const syncParams = (nextFilter: ProcessedActionFilter, nextQ: string, nextForm?: string) => {
    const params = new URLSearchParams();
    if (nextFilter !== 'all') params.set('filter', nextFilter);
    if (nextQ.trim()) params.set('q', nextQ.trim());
    if (nextForm) params.set('form', nextForm);
    setSearchParams(params, { replace: true });
  };

  const formOptions = useMemo(() => {
    const names = [...new Set(tasks.map((t) => t.formName).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'vi'),
    );
    return names.map((name) => ({ value: name, label: name }));
  }, [tasks]);

  const fetchProcessed = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const response = await workflowsApi.getProcessed();
      setTasks(response.data.data);
    } catch (error) {
      if (!opts?.silent) {
        message.error(getErrorMessage(error) || 'Không thể tải danh sách hồ sơ đã xử lý');
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProcessed();
  }, [fetchProcessed]);

  useLiveRefresh(() => fetchProcessed({ silent: true }));

  const filteredTasks = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return tasks.filter((t) => {
      if (formFilter && t.formName !== formFilter) return false;
      if (actionFilter === 'approved') {
        const isPos = t.myActionRaw
          ? POSITIVE_RAW.has(t.myActionRaw)
          : /ký|duyệt|xem xét|chuyển/i.test(t.myAction || '');
        if (!isPos) return false;
      } else if (actionFilter === 'rejected') {
        const isNeg = t.myActionRaw
          ? NEGATIVE_RAW.has(t.myActionRaw)
          : /từ chối|trả về/i.test(t.myAction || '');
        if (!isNeg) return false;
      }
      if (!q) return true;
      return [t.submissionCode, t.formName, t.submittedBy, t.studentCode, t.myAction, t.documentNumber]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [tasks, searchText, actionFilter, formFilter]);

  const groupedRows = useMemo(() => groupProcessedTasks(filteredTasks), [filteredTasks]);

  const modalBatchItems = useMemo(() => {
    if (!viewingBatch) return [];
    const q = batchSearch.trim().toLowerCase();
    if (!q) return viewingBatch.items;
    return viewingBatch.items.filter((i) =>
      [i.submissionCode, i.studentCode, i.submittedBy, i.formName, i.downloadFileName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [viewingBatch, batchSearch]);

  const selectedSubmissionIds = useMemo(() => {
    const keySet = new Set(selectedRowKeys.map(String));
    const ids: string[] = [];
    for (const row of groupedRows) {
      if (keySet.has(String(row.rowKey))) {
        ids.push(...row.submissionIds);
      }
    }
    return [...new Set(ids)];
  }, [groupedRows, selectedRowKeys]);

  const handleView = async (
    task: Pick<ProcessedTask, 'fileUrl' | 'submissionCode' | 'formName' | 'downloadFileName'>,
    key: string,
  ) => {
    if (!task.fileUrl) {
      message.warning('Hồ sơ này chưa có tệp PDF để xem');
      return;
    }
    const seq = ++pdfSeqRef.current;
    setViewingKey(key);
    setPdfModal({
      open: true,
      loading: true,
      blob: null,
      isImage: false,
      title: `${task.submissionCode || 'Hồ sơ'} — ${task.formName || ''}`,
      fileName: task.downloadFileName || `${task.submissionCode || 'Ho_So'}.pdf`,
    });
    try {
      const raw = await workflowsApi.viewSubmissionFile(task.fileUrl);
      const { blob, isImage } = await normalizePdfOrImageBlob(raw);
      if (seq !== pdfSeqRef.current) return;
      setPdfModal((prev) => ({ ...prev, loading: false, blob, isImage }));
    } catch (error) {
      if (seq !== pdfSeqRef.current) return;
      setPdfModal({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
      message.error(getErrorMessage(error) || 'Không thể mở tệp hồ sơ');
    } finally {
      if (seq === pdfSeqRef.current) setViewingKey(null);
    }
  };

  const closePdfModal = () => {
    pdfSeqRef.current += 1;
    setViewingKey(null);
    setPdfModal({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
  };

  const handleDownloadSingle = async (task: ProcessedTask) => {
    if (!task.fileUrl) {
      message.warning('Hồ sơ này chưa có tệp để tải');
      return;
    }
    setDownloadingKey(task.submissionId);
    try {
      const blob = await workflowsApi.viewSubmissionFile(task.fileUrl);
      const fileName = task.downloadFileName || `${task.submissionCode || 'Ho_So'}.pdf`;
      triggerBrowserDownload(blob, fileName);
    } catch (error) {
      message.error(getErrorMessage(error) || 'Không thể tải tệp hồ sơ');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadZip = async (
    submissionIds: string[],
    loadingKey: string,
    prefix = 'Lo_Ky_So',
  ) => {
    if (!submissionIds.length) {
      message.warning('Vui lòng chọn ít nhất một hồ sơ để tải về');
      return;
    }
    setDownloadingKey(loadingKey);
    try {
      const { blob, fileName } = await workflowsApi.downloadProcessedZip(submissionIds, prefix);
      triggerBrowserDownload(blob, fileName);
      message.success(`Đã tải xuống ${submissionIds.length} hồ sơ (${fileName})`);
    } catch (error) {
      message.error(getErrorMessage(error) || 'Không thể tạo gói ZIP tải xuống');
    } finally {
      setDownloadingKey(null);
    }
  };

  const childColumns: ColumnsType<ProcessedTask> = [
    {
      title: 'Mã hồ sơ',
      dataIndex: 'submissionCode',
      key: 'submissionCode',
      width: 96,
      render: (text: string) => (
        <CellText mono strong>
          {text}
        </CellText>
      ),
    },
    {
      title: 'MSSV',
      dataIndex: 'studentCode',
      key: 'studentCode',
      width: 130,
      render: (text?: string) => <CellText mono>{text || '—'}</CellText>,
    },
    {
      title: 'Sinh viên',
      dataIndex: 'submittedBy',
      key: 'submittedBy',
      render: (text: string, item: ProcessedTask) => (
        <div className="min-w-0">
          <div className="font-medium text-[var(--app-text)] text-xs leading-snug">{text}</div>
          {item.downloadFileName && (
            <div
              className="text-[11px] font-mono text-[var(--app-text-muted)] truncate max-w-[360px]"
              title={item.downloadFileName}
            >
              {item.downloadFileName}
            </div>
          )}
        </div>
      ),
    },
    {
      title: <span className="whitespace-nowrap">Trạng thái hiện tại</span>,
      dataIndex: 'instanceStatus',
      key: 'instanceStatus',
      width: 190,
      render: (status: string, item: ProcessedTask) => {
        const rejectDetail = [
          item.rejectedStepName ? `Tại: ${item.rejectedStepName}` : '',
          item.rejectedByName ? `(${item.rejectedByName})` : '',
          item.rejectedReason ? `— ${item.rejectedReason}` : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <div className="min-w-0">
            <Tag color={statusColor[status] || 'default'} className="m-0">
              {statusLabel[status] || status}
            </Tag>
            {status === 'completed' && item.documentNumber && (
              <div className="text-[11px] font-mono text-[var(--app-accent)] mt-0.5 truncate" title={`Số văn bản: ${item.documentNumber}`}>
                Số: {item.documentNumber}
              </div>
            )}
            {(status === 'in_progress' || status === 'overdue') && item.currentStepName && (
              <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5 truncate" title={`Đang chờ: ${item.currentStepName}`}>
                Chờ: {item.currentStepName}
              </div>
            )}
            {status === 'rejected' && rejectDetail && (
              <Tooltip title={rejectDetail}>
                <div className="text-[11px] text-red-600 dark:text-red-400 mt-0.5 truncate max-w-[180px]">
                  {rejectDetail}
                </div>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 150,
      align: 'right',
      render: (_: unknown, item: ProcessedTask) => (
        <Space size="small">
          <Button
            size="small"
            icon={<EyeOutlined />}
            loading={viewingKey === item.submissionId}
            onClick={() => void handleView(item, item.submissionId)}
            disabled={!item.fileUrl}
          >
            Xem
          </Button>
          <Tooltip title={item.downloadFileName || 'Tải PDF'}>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              loading={downloadingKey === item.submissionId}
              onClick={() => handleDownloadSingle(item)}
              disabled={!item.fileUrl}
            >
              Tải
            </Button>
          </Tooltip>
        </Space>
      ),
    },
  ];

  const columns: ColumnsType<ProcessedDisplayRow> = [
    {
      title: 'Mã / Lô',
      dataIndex: 'submissionCode',
      key: 'submissionCode',
      width: 102,
      render: (text: string, row: ProcessedDisplayRow) =>
        row.isBatch ? (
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
      title: 'Hồ sơ & Người nộp',
      dataIndex: 'formName',
      key: 'formName',
      ellipsis: false,
      render: (text: string, row: ProcessedDisplayRow) => (
        <div className="min-w-0 py-0.5">
          <div className="text-[13px] font-medium text-[var(--app-text)] leading-snug">
            {text}
          </div>
          <div
            className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate"
            title={row.items.map((i) => i.submittedBy).join(', ')}
          >
            {row.submittedBy}
            {!row.isBatch && row.studentCode ? ` (${row.studentCode})` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Hành động',
      dataIndex: 'myAction',
      key: 'myAction',
      width: 112,
      render: (action: string) => (
        <Tag color="blue" title={action} className="m-0">
          {action}
        </Tag>
      ),
    },
    {
      title: 'Thời gian xử lý',
      dataIndex: 'myActionAt',
      key: 'myActionAt',
      width: 152,
      render: (date: string) => {
        const label = date ? new Date(date).toLocaleString('vi-VN') : '—';
        return <span className="text-xs text-[var(--app-text-muted)] whitespace-nowrap">{label}</span>;
      },
    },
    {
      title: 'Trạng thái hiện tại',
      dataIndex: 'instanceStatus',
      key: 'instanceStatus',
      width: 210,
      render: (status: string, row: ProcessedDisplayRow) => {
        if (row.isBatch) {
          const doneCount = row.items.filter((i) => i.instanceStatus === 'completed').length;
          const rejectedCount = row.items.filter((i) => i.instanceStatus === 'rejected').length;
          if (doneCount === row.items.length) {
            return (
              <Tag color="success" className="m-0">
                Hoàn tất ({doneCount}/{row.items.length})
              </Tag>
            );
          }
          return (
            <div className="flex flex-wrap gap-1">
              {doneCount > 0 && (
                <Tag color="processing" className="m-0">
                  Hoàn tất {doneCount}/{row.items.length}
                </Tag>
              )}
              {rejectedCount > 0 && (
                <Tag color="error" className="m-0">
                  Từ chối {rejectedCount}/{row.items.length}
                </Tag>
              )}
              {doneCount === 0 && rejectedCount === 0 && (
                <Tag color={statusColor[status] || 'default'} className="m-0">
                  {statusLabel[status] || status}
                </Tag>
              )}
            </div>
          );
        }
        const rejectDetail = [
          row.rejectedStepName ? `Tại: ${row.rejectedStepName}` : '',
          row.rejectedByName ? `(${row.rejectedByName})` : '',
          row.rejectedReason ? `— ${row.rejectedReason}` : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <div className="min-w-0">
            <Tag color={statusColor[status] || 'default'} className="m-0">
              {statusLabel[status] || status}
            </Tag>
            {status === 'completed' && row.documentNumber && (
              <div
                className="text-[11px] font-mono text-[var(--app-accent)] mt-0.5 truncate"
                title={`Số văn bản: ${row.documentNumber}`}
              >
                Số: {row.documentNumber}
              </div>
            )}
            {(status === 'in_progress' || status === 'overdue') && row.currentStepName && (
              <div
                className="text-[11px] text-[var(--app-text-muted)] mt-0.5 truncate"
                title={`Đang chờ: ${row.currentStepName}`}
              >
                Chờ: {row.currentStepName}
              </div>
            )}
            {status === 'rejected' && rejectDetail && (
              <Tooltip title={rejectDetail}>
                <div className="text-[11px] text-red-600 dark:text-red-400 mt-0.5 truncate max-w-[195px]">
                  {rejectDetail}
                </div>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 145,
      align: 'right',
      render: (_: unknown, record: ProcessedDisplayRow) =>
        record.isBatch ? (
          <Button
            size="small"
            type="primary"
            ghost
            icon={<TeamOutlined />}
            onClick={() => {
              setBatchSearch('');
              setViewingBatch(record);
            }}
          >
            Xem DS
          </Button>
        ) : (
          <Space size="small">
            <Button
              size="small"
              icon={<EyeOutlined />}
              loading={viewingKey === record.rowKey}
              onClick={() => void handleView(record, record.rowKey)}
              disabled={!record.fileUrl}
            >
              Xem
            </Button>
            <Tooltip title={record.downloadFileName || 'Tải PDF'}>
              <Button
                size="small"
                icon={<DownloadOutlined />}
                loading={downloadingKey === record.items[0]?.submissionId}
                onClick={() => record.items[0] && handleDownloadSingle(record.items[0])}
                disabled={!record.fileUrl}
              >
                Tải
              </Button>
            </Tooltip>
          </Space>
        ),
    },
  ];

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Hồ sơ đã xử lý"
        subtitle="Các hồ sơ ký cùng lô được tự động gộp nhóm để dễ quản lý và tải đồng loạt về 1 tệp ZIP theo tên chuẩn"
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="w-full sm:w-auto max-w-full overflow-x-auto overflow-y-hidden">
            <Segmented
              value={actionFilter}
              onChange={(val) => {
                const next = val as ProcessedActionFilter;
                setActionFilter(next);
                syncParams(next, searchText, formFilter);
              }}
              options={[
                { label: 'Tất cả', value: 'all' },
                { label: 'Đã ký / duyệt', value: 'approved' },
                { label: 'Từ chối / trả về', value: 'rejected' },
              ]}
            />
          </div>
          <Select
            allowClear
            placeholder="Lọc theo biểu mẫu"
            options={formOptions}
            value={formFilter}
            onChange={(val) => {
              setFormFilter(val);
              syncParams(actionFilter, searchText, val);
            }}
            className="w-full sm:w-[210px]"
            showSearch
            optionFilterProp="label"
          />
          <Input
            allowClear
            prefix={<SearchOutlined className="text-[var(--app-text-muted)]" />}
            placeholder="Tìm mã hồ sơ, số VB, MSSV, họ tên..."
            value={searchText}
            onChange={(e) => {
              const val = e.target.value;
              setSearchText(val);
              syncParams(actionFilter, val, formFilter);
            }}
            className="w-full sm:max-w-xs"
          />
          {(searchText.trim() || formFilter || actionFilter !== 'all') && (
            <Button
              icon={<ClearOutlined />}
              onClick={() => {
                setSearchText('');
                setFormFilter(undefined);
                setActionFilter('all');
                syncParams('all', '', undefined);
              }}
            >
              Xóa lọc
            </Button>
          )}
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void fetchProcessed()}>
            Tải lại
          </Button>
        </div>
        {selectedSubmissionIds.length > 0 && (
          <Space wrap className="w-full md:w-auto">
            <Button
              type="primary"
              icon={<DownloadOutlined />}
              loading={downloadingKey === '__selected__'}
              onClick={() =>
                handleDownloadZip(selectedSubmissionIds, '__selected__', 'Ho_So_Da_Xu_Ly')
              }
            >
              Tải đồng loạt ({selectedSubmissionIds.length} hồ sơ .zip)
            </Button>
            <Button onClick={() => setSelectedRowKeys([])}>Bỏ chọn</Button>
          </Space>
        )}
      </div>

      <ResponsiveTable
        columns={columns}
        dataSource={groupedRows}
        loading={loading}
        rowKey="rowKey"
        topScrollbar={false}
        scroll={{ x: 'max-content' }}
        rowSelection={{
          columnWidth: 40,
          selectedRowKeys,
          onChange: (keys) => setSelectedRowKeys(keys),
        }}
      />

      <Modal
        open={Boolean(viewingBatch)}
        onCancel={() => setViewingBatch(null)}
        width={900}
        title={
          viewingBatch ? (
            <div className="flex flex-wrap items-center gap-2 pr-6">
              <FolderOpenOutlined className="text-[var(--app-accent)]" />
              <span>Danh sách sinh viên trong lô ({viewingBatch.items.length} hồ sơ)</span>
              <Tag color="blue" className="m-0">
                {viewingBatch.myAction}
              </Tag>
            </div>
          ) : null
        }
        footer={
          viewingBatch ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[var(--app-text-muted)]">
                Thời gian xử lý:{' '}
                {viewingBatch.myActionAt
                  ? new Date(viewingBatch.myActionAt).toLocaleString('vi-VN')
                  : '—'}
              </span>
              <Space wrap className="w-full sm:w-auto justify-end">
                <Button onClick={() => setViewingBatch(null)}>Đóng</Button>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  loading={downloadingKey === viewingBatch.rowKey}
                  onClick={() =>
                    handleDownloadZip(viewingBatch.submissionIds, viewingBatch.rowKey, 'Lo_Ky_So')
                  }
                >
                  Tải cả lô (.zip)
                </Button>
              </Space>
            </div>
          ) : null
        }
      >
        {viewingBatch && (
          <div className="space-y-3 mt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-[var(--app-text-muted)]">
                Loại hồ sơ: <strong className="text-[var(--app-text)]">{viewingBatch.formName}</strong>
              </div>
              <Input
                allowClear
                size="small"
                prefix={<SearchOutlined className="text-[var(--app-text-muted)]" />}
                placeholder="Tìm sinh viên, MSSV, mã hồ sơ..."
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                className="sm:w-64"
              />
            </div>
            <Table
              columns={[
                {
                  title: <span className="whitespace-nowrap">STT</span>,
                  key: 'stt',
                  width: 60,
                  align: 'center',
                  render: (_: unknown, __: ProcessedTask, index: number) => index + 1,
                },
                ...childColumns,
              ]}
              dataSource={modalBatchItems}
              rowKey="_id"
              size="small"
              scroll={{ x: 760 }}
              pagination={modalBatchItems.length > 10 ? { pageSize: 10, showSizeChanger: false } : false}
            />
          </div>
        )}
      </Modal>

      <PdfViewerModal
        open={pdfModal.open}
        title={pdfModal.title}
        loading={pdfModal.loading}
        blob={pdfModal.blob}
        isImage={pdfModal.isImage}
        fileName={pdfModal.fileName}
        onClose={closePdfModal}
      />
    </div>
  );
}
