import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, Select, Space, Table, Tag, Tooltip, message, Modal } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckOutlined,
  ClearOutlined,
  CloseOutlined,
  EditOutlined,
  EyeOutlined,
  FilePdfOutlined,
  FolderOpenOutlined,
  PaperClipOutlined,
  ReloadOutlined,
  RollbackOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { CellText } from '@/shared/components/ui/CellText';
import { PdfViewerModal, normalizePdfOrImageBlob } from '@/shared/components/ui/PdfViewerModal';
import {
  PendingTasksTable,
  groupPendingTasks,
  type PendingDisplayRow,
} from '../components/PendingTasksTable';
import { SignApproveModal, type SignApprovePayload } from '../components/SignApproveModal';
import { BulkProcessModal } from '../components/BulkProcessModal';
import { WorkflowStepConfig } from '../components/WorkflowStepConfig';
import { workflowsApi } from '../services/workflowsApi';
import type { PendingTask, StaffProcessMode } from '../types/workflows.types';
import { useAppSelector } from '@/store/hooks';
import { ROLES } from '@/shared/constants/roles';
import { isStaff } from '@/shared/constants/roleGroups';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import { useSearchParams } from 'react-router-dom';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';

const BULK_MAX = 50;

export function PendingApprovalsPage() {
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === ROLES.ADMIN;
  const isStaffUser = isStaff(user?.role);
  const [searchParams, setSearchParams] = useSearchParams();

  const isPhongAssistant = user?.role === ROLES.PHONG_ASSISTANT;
  const pageTitle = isAdmin
    ? 'Quản lý quy trình'
    : isPhongAssistant
      ? 'Hồ sơ chờ kiểm tra'
      : 'Hồ sơ chờ ký';
  const pageSubtitle = isAdmin
    ? 'Cấu hình thứ tự các bước duyệt hồ sơ'
    : isPhongAssistant
      ? 'Bấm Xem để đối chiếu bản PDF hồ sơ và minh chứng đính kèm trước khi duyệt hoặc trả về sinh viên.'
      : 'Hồ sơ cấp đồng loạt được đóng gói theo lô để xem và ký duyệt trọn bộ, hoặc xử lý từng hồ sơ lẻ.';

  const [tasks, setTasks] = useState<PendingTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [approving, setApproving] = useState(false);
  const [signModalOpen, setSignModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<PendingTask | null>(null);
  const [processMode, setProcessMode] = useState<StaffProcessMode>('approve');
  const [filterQuery, setFilterQuery] = useState(() => searchParams.get('q') || '');
  const [formFilter, setFormFilter] = useState<string | undefined>(
    () => searchParams.get('form') || undefined,
  );
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTasksTarget, setBulkTasksTarget] = useState<PendingTask[]>([]);
  const [bulkMode, setBulkMode] = useState<StaffProcessMode | 'reject'>('approve');
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [viewingBatchKey, setViewingBatchKey] = useState<string | null>(null);
  const [batchSearch, setBatchSearch] = useState('');

  // Modal Xem hồ sơ kèm chuyển nhanh sang minh chứng & quyết định duyệt/trả về trực tiếp
  const [inspectTask, setInspectTask] = useState<PendingTask | null>(null);
  const [activeDocTab, setActiveDocTab] = useState<'main' | number>('main');
  const [pdfModal, setPdfModal] = useState<{
    open: boolean;
    loading: boolean;
    blob: Blob | null;
    isImage: boolean;
    title: string;
    fileName: string;
  }>({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
  const pdfSeqRef = useRef(0);

  useEffect(() => {
    const paramQ = searchParams.get('q') || '';
    setFilterQuery((prev) => (prev.trim() === paramQ ? prev : paramQ));
    setFormFilter(searchParams.get('form') || undefined);
  }, [searchParams]);

  const formOptions = useMemo(() => {
    const names = [...new Set(tasks.map((t) => t.formName).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'vi'),
    );
    return names.map((name) => ({ value: name, label: name }));
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    let list = tasks;
    if (formFilter) {
      list = list.filter((t) => t.formName === formFilter);
    }
    const q = filterQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((t) =>
      `${t.submissionCode} ${t.studentCode || ''} ${t.formName} ${t.submittedBy} ${t.currentStep} ${t.batchId || ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [tasks, filterQuery, formFilter]);

  const groupedRows = useMemo(() => groupPendingTasks(filteredTasks), [filteredTasks]);

  const viewingBatch = useMemo(() => {
    if (!viewingBatchKey) return null;
    return groupedRows.find((r) => r.rowKey === viewingBatchKey) || null;
  }, [groupedRows, viewingBatchKey]);

  const modalBatchItems = useMemo(() => {
    if (!viewingBatch) return [];
    const q = batchSearch.trim().toLowerCase();
    if (!q) return viewingBatch.items;
    return viewingBatch.items.filter((item) =>
      `${item.submissionCode} ${item.studentCode || ''} ${item.submittedBy} ${item.formName}`
        .toLowerCase()
        .includes(q),
    );
  }, [viewingBatch, batchSearch]);

  const selectedTasks = useMemo(() => {
    const keySet = new Set(selectedRowKeys.map(String));
    const list: PendingTask[] = [];
    const seen = new Set<string>();
    for (const row of groupedRows) {
      if (!keySet.has(String(row.rowKey))) continue;
      for (const item of row.items) {
        if (!seen.has(item.submissionId)) {
          seen.add(item.submissionId);
          list.push(item);
        }
      }
    }
    return list;
  }, [groupedRows, selectedRowKeys]);

  const fetchPending = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const response = await workflowsApi.getPending();
      setTasks(response.data.data);
    } catch (error) {
      if (!opts?.silent) {
        message.error(getErrorMessage(error) || 'Không thể tải danh sách hồ sơ chờ duyệt');
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isStaffUser) return;
    fetchPending();
  }, [fetchPending, isStaffUser]);

  useLiveRefresh(() => {
    if (!isStaffUser) return;
    return fetchPending({ silent: true });
  });

  const updateSearchParams = (q: string, form?: string) => {
    const next = new URLSearchParams(searchParams);
    if (q.trim()) next.set('q', q.trim());
    else next.delete('q');
    if (form) next.set('form', form);
    else next.delete('form');
    setSearchParams(next, { replace: true });
  };

  const promptComment = (title: string): Promise<string | null> =>
    new Promise((resolve) => {
      let comment = '';
      Modal.confirm({
        title,
        content: (
          <Input.TextArea
            rows={3}
            placeholder="Nhập ghi chú (không bắt buộc)"
            onChange={(e) => {
              comment = e.target.value;
            }}
          />
        ),
        onOk: () => resolve(comment.trim()),
        onCancel: () => resolve(null),
      });
    });

  const closePdfModal = () => {
    pdfSeqRef.current += 1;
    setViewingId(null);
    setInspectTask(null);
    setActiveDocTab('main');
    setPdfModal({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
  };

  const handleProcessClick = (fileId: string, mode: StaffProcessMode) => {
    const task = tasks.find((item) => item.submissionId === fileId) || null;
    setSelectedTask(task);
    setProcessMode(mode);
    setSignModalOpen(true);
  };

  const handleConfirmApprove = async (payload: SignApprovePayload) => {
    if (!selectedTask) return;
    try {
      setApproving(true);
      await workflowsApi.approve(selectedTask.submissionId, {
        action: payload.action,
        comment: payload.comment,
        signature: payload.signature,
      });
      message.success(
        payload.action === 'handwritten'
          ? 'Đã ký tay và duyệt hồ sơ — PDF đã được dán chữ ký'
          : payload.action === 'sign'
            ? 'Đã ký số và duyệt hồ sơ — PDF đã được dán chữ ký'
            : 'Đã duyệt hồ sơ — chuyển sang bước tiếp theo',
      );
      setSignModalOpen(false);
      setSelectedTask(null);
      fetchPending();
    } catch (error) {
      message.error(getErrorMessage(error) || 'Duyệt / ký số thất bại');
    } finally {
      setApproving(false);
    }
  };

  const handleReturn = async (fileId: string) => {
    const task = tasks.find((item) => item.submissionId === fileId);
    const title = task?.returnTo === 'previous' ? 'Trả về bước trước' : 'Trả về sinh viên';
    const comment = await new Promise<string | null>((resolve) => {
      let value = '';
      Modal.confirm({
        title,
        content: (
          <Input.TextArea
            rows={3}
            placeholder="Nhập lý do trả hồ sơ (ít nhất 5 ký tự)"
            onChange={(e) => {
              value = e.target.value;
            }}
          />
        ),
        okText: 'Trả hồ sơ',
        onOk: () => {
          const reason = value.trim();
          if (reason.length < 5) {
            message.warning('Vui lòng nhập lý do (ít nhất 5 ký tự)');
            return Promise.reject(new Error('short'));
          }
          resolve(reason);
          return undefined;
        },
        onCancel: () => resolve(null),
      });
    });
    if (!comment) return;
    try {
      await workflowsApi.returnToStudent(fileId, { comment });
      message.success(task?.returnTo === 'previous' ? 'Đã trả về bước trước' : 'Đã trả hồ sơ cho sinh viên');
      fetchPending();
    } catch (error) {
      message.error(getErrorMessage(error) || 'Trả hồ sơ thất bại');
    }
  };

  const handleReject = async (fileId: string) => {
    const comment = await promptComment('Xác nhận từ chối hồ sơ');
    if (comment === null) return;
    try {
      await workflowsApi.reject(fileId, { comment: comment || undefined });
      message.warning('Đã từ chối hồ sơ');
      fetchPending();
    } catch (error) {
      message.error(getErrorMessage(error) || 'Từ chối hồ sơ thất bại');
    }
  };

  const loadDocumentIntoModal = async (task: PendingTask, target: 'main' | number) => {
    const seq = ++pdfSeqRef.current;
    setActiveDocTab(target);
    setViewingId(task.submissionId);

    const isMain = target === 'main';
    const att = !isMain ? (task.attachments || []).find((a) => a.index === target) : null;
    const docTitle = isMain
      ? `${task.submissionCode} — ${task.formName}`
      : `${task.submissionCode} — Minh chứng: ${att?.fileName || `#${target + 1}`}`;
    const docFileName = isMain
      ? `${task.submissionCode}_${task.formName}.pdf`
      : att?.fileName || `minh-chung-${target + 1}`;

    setPdfModal({
      open: true,
      loading: true,
      blob: null,
      isImage: false,
      title: docTitle,
      fileName: docFileName,
    });

    try {
      const raw = isMain
        ? await workflowsApi.viewSubmissionFile(task.fileUrl || '')
        : await workflowsApi.viewSubmissionAttachment(task.submissionId, target);
      const { blob, isImage } = await normalizePdfOrImageBlob(raw);
      if (seq !== pdfSeqRef.current) return;
      setPdfModal((prev) => ({ ...prev, loading: false, blob, isImage }));
    } catch (error) {
      if (seq !== pdfSeqRef.current) return;
      setPdfModal((prev) => ({ ...prev, loading: false, blob: null, isImage: false }));
      message.error(
        getErrorMessage(error) || (isMain ? 'Không thể mở tệp hồ sơ' : 'Không thể mở tệp minh chứng'),
      );
    } finally {
      if (seq === pdfSeqRef.current) setViewingId(null);
    }
  };

  const handleView = async (task: PendingTask) => {
    if (!task.fileUrl && !(task.attachments && task.attachments.length > 0)) {
      message.warning('Hồ sơ này chưa có tệp để xem');
      return;
    }
    setInspectTask(task);
    await loadDocumentIntoModal(task, task.fileUrl ? 'main' : task.attachments![0].index);
  };

  const openBulkForTasks = (targetList: PendingTask[], mode: StaffProcessMode | 'reject') => {
    if (!targetList.length) {
      message.warning('Vui lòng chọn ít nhất một hồ sơ');
      return;
    }
    if (targetList.length > BULK_MAX) {
      message.warning(`Mỗi lần xử lý tối đa ${BULK_MAX} hồ sơ`);
      return;
    }
    if ((mode === 'sign' || mode === 'handwritten') && new Set(targetList.map((t) => t.formName)).size > 1) {
      message.error('Ký hàng loạt yêu cầu các hồ sơ cùng một loại biểu mẫu. Hãy lọc theo loại hồ sơ trước.');
      return;
    }
    setBulkTasksTarget(targetList);
    setBulkMode(mode);
    setBulkProgress(null);
    setBulkOpen(true);
  };

  const handleProcessBatchRow = (row: PendingDisplayRow, mode: StaffProcessMode | 'reject') => {
    setViewingBatchKey(null);
    openBulkForTasks(row.items, mode);
  };

  const handleBulkConfirm = async (
    payload: Omit<SignApprovePayload, 'action'> & { action: StaffProcessMode | 'reject' },
  ) => {
    const ids = bulkTasksTarget.map((t) => t.submissionId);
    let tick: number | undefined;
    try {
      setApproving(true);
      setBulkProgress({ done: 0, total: ids.length });
      tick = window.setInterval(() => {
        setBulkProgress((prev) => {
          if (!prev || prev.done >= prev.total - 1) return prev;
          return { ...prev, done: prev.done + 1 };
        });
      }, 400);

      const res = await workflowsApi.bulkProcess({
        submissionIds: ids,
        action: payload.action,
        comment: payload.comment,
        signature: payload.signature,
      });
      if (tick !== undefined) {
        window.clearInterval(tick);
        tick = undefined;
      }
      const data = res.data.data;
      setBulkProgress({ done: data.total, total: data.total });

      if (data.failedCount === 0) {
        message.success(res.data.message || `Đã xử lý ${data.successCount} hồ sơ`);
      } else {
        Modal.warning({
          title: 'Kết quả xử lý hàng loạt',
          content: (
            <div>
              <p>
                Thành công: <strong>{data.successCount}</strong> / {data.total}. Lỗi:{' '}
                <strong>{data.failedCount}</strong>
              </p>
              <ul className="max-h-40 overflow-y-auto overflow-x-hidden pl-4 space-y-1">
                {data.failed.slice(0, 15).map((f) => {
                  const matchedTask = bulkTasksTarget.find((t) => t.submissionId === f.submissionId);
                  const displayLabel = matchedTask
                    ? `${matchedTask.submissionCode}${matchedTask.submittedBy ? ` (${matchedTask.submittedBy})` : ''}`
                    : f.submissionId.slice(-6).toUpperCase();
                  return (
                    <li key={f.submissionId} className="break-words">
                      <span className="font-mono font-semibold">{displayLabel}</span>: {f.message}
                    </li>
                  );
                })}
              </ul>
            </div>
          ),
        });
      }
      setBulkOpen(false);
      setBulkTasksTarget([]);
      setSelectedRowKeys([]);
      setViewingBatchKey(null);
      fetchPending();
    } catch (error) {
      message.error(getErrorMessage(error) || 'Xử lý hàng loạt thất bại');
    } finally {
      if (tick !== undefined) window.clearInterval(tick);
      setApproving(false);
      setBulkProgress(null);
    }
  };

  const batchChildColumns: ColumnsType<PendingTask> = [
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
      width: 125,
      render: (text?: string) => <CellText mono>{text || '—'}</CellText>,
    },
    {
      title: 'Sinh viên',
      dataIndex: 'submittedBy',
      key: 'submittedBy',
      render: (text: string, item: PendingTask) => (
        <div className="min-w-0">
          <div className="font-medium text-xs text-[var(--app-text)]">{text}</div>
          {item.attachments && item.attachments.length > 0 && (
            <Tag color="gold" icon={<PaperClipOutlined />} className="m-0 mt-0.5 text-[11px]">
              {item.attachments.length} minh chứng
            </Tag>
          )}
        </div>
      ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 175,
      align: 'right',
      render: (_: unknown, item: PendingTask) => (
        <Space size="small">
          <Button
            size="small"
            icon={<EyeOutlined />}
            loading={viewingId === item.submissionId}
            onClick={() => void handleView(item)}
          >
            Xem
          </Button>
          {item.allowReturn !== false && (
            <Button
              size="small"
              icon={<RollbackOutlined />}
              onClick={() => void handleReturn(item.submissionId)}
            >
              Trả
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const inspectTopContent = inspectTask ? (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--app-text-muted)] bg-[var(--app-bg)] border border-[var(--app-border)] rounded-lg px-3 py-2">
        <span>
          Sinh viên: <strong className="text-[var(--app-text)]">{inspectTask.submittedBy}</strong>
          {inspectTask.studentCode ? ` (${inspectTask.studentCode})` : ''}
        </span>
        <Tooltip title={inspectTask.currentStepFull || inspectTask.currentStep}>
          <Tag color="processing" className="m-0">
            {inspectTask.currentStep}
          </Tag>
        </Tooltip>
      </div>
      {inspectTask.attachments && inspectTask.attachments.length > 0 && (
        <div className="p-2.5 rounded-lg border border-amber-300/70 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-700/60">
          <div className="text-xs font-semibold text-amber-900 dark:text-amber-200 mb-2">
            Tài liệu đối chiếu — Hồ sơ &amp; Minh chứng đính kèm ({inspectTask.attachments.length} tệp):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {inspectTask.fileUrl && (
              <Button
                size="small"
                type={activeDocTab === 'main' ? 'primary' : 'default'}
                icon={<FilePdfOutlined />}
                onClick={() => void loadDocumentIntoModal(inspectTask, 'main')}
              >
                Bản PDF hồ sơ
              </Button>
            )}
            {inspectTask.attachments.map((att) => (
              <Tooltip key={`${att.index}-${att.fileName}`} title={att.fileName}>
                <Button
                  size="small"
                  type={activeDocTab === att.index ? 'primary' : 'default'}
                  icon={<PaperClipOutlined />}
                  onClick={() => void loadDocumentIntoModal(inspectTask, att.index)}
                  className="max-w-[240px]"
                >
                  <span className="truncate max-w-[190px] inline-block align-bottom">
                    {att.fileName}
                  </span>
                </Button>
              </Tooltip>
            ))}
          </div>
        </div>
      )}
    </div>
  ) : null;

  const inspectFooterActions = inspectTask ? (
    <Space wrap>
      {!inspectTask.requiresSignature && (
        <Button
          type="primary"
          icon={<CheckOutlined />}
          onClick={() => {
            const id = inspectTask.submissionId;
            closePdfModal();
            handleProcessClick(id, 'approve');
          }}
        >
          Xác nhận duyệt
        </Button>
      )}
      {inspectTask.allowSign !== false && (
        <>
          <Button
            type={inspectTask.requiresSignature ? 'primary' : 'default'}
            icon={<SafetyCertificateOutlined />}
            onClick={() => {
              const id = inspectTask.submissionId;
              closePdfModal();
              handleProcessClick(id, 'sign');
            }}
          >
            Ký số
          </Button>
          <Button
            icon={<EditOutlined />}
            onClick={() => {
              const id = inspectTask.submissionId;
              closePdfModal();
              handleProcessClick(id, 'handwritten');
            }}
          >
            Ký tay
          </Button>
        </>
      )}
      {inspectTask.allowReturn !== false && (
        <Button
          icon={<RollbackOutlined />}
          onClick={() => {
            const id = inspectTask.submissionId;
            closePdfModal();
            void handleReturn(id);
          }}
        >
          {inspectTask.returnTo === 'previous' ? 'Trả về bước trước' : 'Trả về sinh viên'}
        </Button>
      )}
      {inspectTask.allowReject !== false && (
        <Button
          danger
          icon={<CloseOutlined />}
          onClick={() => {
            const id = inspectTask.submissionId;
            closePdfModal();
            void handleReject(id);
          }}
        >
          Từ chối
        </Button>
      )}
    </Space>
  ) : null;

  return (
    <div className="space-y-6">
      <PageHeader title={pageTitle} subtitle={pageSubtitle} />

      {isAdmin && <WorkflowStepConfig />}

      {isStaffUser ? (
        <>
          <div className="flex flex-wrap gap-2 items-center">
            <Select
              allowClear
              placeholder="Lọc theo loại hồ sơ"
              options={formOptions}
              value={formFilter}
              onChange={(value) => {
                setFormFilter(value);
                setSelectedRowKeys([]);
                updateSearchParams(filterQuery, value);
              }}
              className="w-full sm:w-[220px]"
              showSearch
              optionFilterProp="label"
            />
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Tìm mã hồ sơ, MSSV, họ tên sinh viên…"
              value={filterQuery}
              onChange={(e) => {
                const value = e.target.value;
                setFilterQuery(value);
                updateSearchParams(value, formFilter);
              }}
              className="w-full sm:w-[300px]"
            />
            {(filterQuery.trim() || formFilter) && (
              <Button
                icon={<ClearOutlined />}
                onClick={() => {
                  setFilterQuery('');
                  setFormFilter(undefined);
                  setSelectedRowKeys([]);
                  updateSearchParams('', undefined);
                }}
              >
                Xóa lọc
              </Button>
            )}
            <Button
              icon={<ReloadOutlined />}
              loading={loading}
              onClick={() => void fetchPending()}
            >
              Tải lại
            </Button>
          </div>

          {selectedTasks.length > 0 && (
            <Space wrap className="w-full p-3 rounded-md border border-[var(--app-border)] bg-[var(--app-accent-soft)]">
              <span className="font-medium">Đã chọn {selectedTasks.length} hồ sơ</span>
              {selectedTasks.some((task) => !task.requiresSignature) && (
                <Button icon={<CheckOutlined />} type="primary" onClick={() => openBulkForTasks(selectedTasks, 'approve')}>
                  Duyệt hàng loạt
                </Button>
              )}
              {selectedTasks.some((task) => task.allowSign !== false) && (
                <>
                  <Button icon={<SafetyCertificateOutlined />} onClick={() => openBulkForTasks(selectedTasks, 'sign')}>
                    Ký số hàng loạt
                  </Button>
                  <Button icon={<EditOutlined />} onClick={() => openBulkForTasks(selectedTasks, 'handwritten')}>
                    Ký tay hàng loạt
                  </Button>
                </>
              )}
              {selectedTasks.some((task) => task.allowReject !== false) && (
                <Button danger icon={<CloseOutlined />} onClick={() => openBulkForTasks(selectedTasks, 'reject')}>
                  Từ chối hàng loạt
                </Button>
              )}
              <Button type="link" onClick={() => setSelectedRowKeys([])}>
                Bỏ chọn
              </Button>
            </Space>
          )}

          <PendingTasksTable
            rows={groupedRows}
            loading={loading}
            viewingId={viewingId}
            selectedRowKeys={selectedRowKeys}
            onSelectedRowKeysChange={(keys) => setSelectedRowKeys(keys)}
            onView={handleView}
            onViewBatch={(row) => {
              setBatchSearch('');
              setViewingBatchKey(row.rowKey);
            }}
            onProcess={handleProcessClick}
            onProcessBatch={handleProcessBatchRow}
            onReject={handleReject}
            onReturn={handleReturn}
          />
        </>
      ) : null}

      <Modal
        open={Boolean(viewingBatch)}
        onCancel={() => setViewingBatchKey(null)}
        width={860}
        title={
          viewingBatch ? (
            <div className="flex flex-wrap items-center gap-2 pr-6">
              <FolderOpenOutlined className="text-[var(--app-accent)]" />
              <span>Chi tiết lô chờ xử lý ({viewingBatch.items.length} hồ sơ)</span>
              <Tag color="processing" className="m-0">
                {viewingBatch.currentStep}
              </Tag>
            </div>
          ) : null
        }
        footer={
          viewingBatch ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Space wrap>
                {!viewingBatch.requiresSignature && (
                  <Button
                    type="primary"
                    icon={<CheckOutlined />}
                    onClick={() => handleProcessBatchRow(viewingBatch, 'approve')}
                  >
                    Duyệt cả lô ({viewingBatch.items.length})
                  </Button>
                )}
                {viewingBatch.allowSign && (
                  <>
                    <Button
                      type={viewingBatch.requiresSignature ? 'primary' : 'default'}
                      icon={<SafetyCertificateOutlined />}
                      onClick={() => handleProcessBatchRow(viewingBatch, 'sign')}
                    >
                      Ký số cả lô ({viewingBatch.items.length})
                    </Button>
                    <Button
                      icon={<EditOutlined />}
                      onClick={() => handleProcessBatchRow(viewingBatch, 'handwritten')}
                    >
                      Ký tay cả lô
                    </Button>
                  </>
                )}
                {viewingBatch.allowReject && (
                  <Button
                    danger
                    icon={<CloseOutlined />}
                    onClick={() => handleProcessBatchRow(viewingBatch, 'reject')}
                  >
                    Từ chối cả lô
                  </Button>
                )}
              </Space>
              <Button onClick={() => setViewingBatchKey(null)}>Đóng</Button>
            </div>
          ) : null
        }
      >
        {viewingBatch && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm text-[var(--app-text-muted)]">
                <TeamOutlined className="mr-1.5" />
                Loại hồ sơ: <strong className="text-[var(--app-text)]">{viewingBatch.formName}</strong>
              </div>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Tìm sinh viên, MSSV, mã hồ sơ..."
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                className="w-full sm:w-[260px]"
              />
            </div>

            <Table<PendingTask>
              size="small"
              rowKey="submissionId"
              columns={batchChildColumns}
              dataSource={modalBatchItems}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              scroll={{ x: 520 }}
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
        topContent={inspectTopContent}
        footerActions={inspectFooterActions}
        onClose={closePdfModal}
      />

      <SignApproveModal
        open={signModalOpen}
        task={selectedTask}
        mode={processMode}
        loading={approving}
        onCancel={() => {
          if (approving) return;
          setSignModalOpen(false);
          setSelectedTask(null);
        }}
        onConfirm={handleConfirmApprove}
      />

      <BulkProcessModal
        open={bulkOpen}
        tasks={bulkTasksTarget}
        mode={bulkMode}
        loading={approving}
        progress={bulkProgress}
        onCancel={() => {
          if (approving) return;
          setBulkOpen(false);
        }}
        onConfirm={handleBulkConfirm}
      />
    </div>
  );
}
