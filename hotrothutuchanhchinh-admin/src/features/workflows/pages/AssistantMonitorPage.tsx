import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Input, Select, Space, Tabs, Tag, message } from 'antd';
import { useSearchParams } from 'react-router-dom';
import {
  EyeOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { ResponsiveTable } from '@/shared/components/ui/ResponsiveTable';
import { CellText } from '@/shared/components/ui/CellText';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { PdfViewerModal, normalizePdfOrImageBlob } from '@/shared/components/ui/PdfViewerModal';
import { workflowsApi } from '../services/workflowsApi';
import type { AssistantMonitorItem } from '../types/workflows.types';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';
import { useAppSelector } from '@/store/hooks';
import { ROLES, ROLE_LABELS, type Role } from '@/shared/constants/roles';

const kindColor: Record<string, string> = {
  overdue: 'error',
  due_soon: 'warning',
  waiting_leader: 'processing',
  in_progress: 'blue',
  completed: 'success',
  cancelled: 'default',
};

const kindLabel: Record<string, string> = {
  overdue: 'Quá hạn',
  due_soon: 'Sắp quá hạn',
  waiting_leader: 'Chờ lãnh đạo ký',
  in_progress: 'Đang xử lý',
  completed: 'Đã hoàn tất',
  cancelled: 'Đã hủy',
};

type MonitorFilter = 'all' | 'waiting_leader' | 'overdue' | 'due_soon' | 'completed';

async function openOrPrintPdf(fileUrl: string, mode: 'view' | 'print') {
  const blob = await workflowsApi.viewSubmissionFile(fileUrl);
  const pdfBlob =
    blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
  const objectUrl = URL.createObjectURL(pdfBlob);

  if (mode === 'view') {
    window.open(objectUrl, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    return;
  }

  // Dùng iframe ẩn để in trực tiếp PDF (tránh window.open + noopener luôn trả null)
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.src = objectUrl;
  document.body.appendChild(iframe);

  let printed = false;
  const cleanup = () => {
    setTimeout(() => {
      iframe.remove();
      URL.revokeObjectURL(objectUrl);
    }, 60_000);
  };
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      window.open(objectUrl, '_blank');
    } finally {
      cleanup();
    }
  };

  iframe.onload = () => setTimeout(triggerPrint, 350);
  setTimeout(triggerPrint, 1500);
}

function matchesTab(item: AssistantMonitorItem, filter: MonitorFilter) {
  if (filter === 'all') return true;
  if (filter === 'waiting_leader') {
    return Boolean(
      item.waitingLeader ||
        item.kind === 'waiting_leader' ||
        item.kind === 'due_soon' ||
        item.kind === 'overdue',
    );
  }
  if (filter === 'overdue') return Boolean(item.isOverdue || item.kind === 'overdue');
  if (filter === 'due_soon') return Boolean(item.isDueSoon || item.kind === 'due_soon');
  if (filter === 'completed') return item.kind === 'completed';
  return true;
}

const VALID_MONITOR_FILTERS: ReadonlySet<string> = new Set([
  'all',
  'waiting_leader',
  'overdue',
  'due_soon',
  'completed',
]);

const parseMonitorFilter = (val: string | null): MonitorFilter =>
  val && VALID_MONITOR_FILTERS.has(val) ? (val as MonitorFilter) : 'all';

export function AssistantMonitorPage() {
  const { user } = useAppSelector((state) => state.auth);
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<AssistantMonitorItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<MonitorFilter>(() =>
    parseMonitorFilter(searchParams.get('filter')),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [formNameFilter, setFormNameFilter] = useState<string | undefined>();
  const [stepFilter, setStepFilter] = useState<string | undefined>();
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [pdfModal, setPdfModal] = useState<{
    open: boolean;
    loading: boolean;
    blob: Blob | null;
    title: string;
    fileName: string;
  }>({ open: false, loading: false, blob: null, title: '', fileName: '' });
  const pdfSeqRef = useRef(0);

  useEffect(() => {
    setFilter(parseMonitorFilter(searchParams.get('filter')));
  }, [searchParams]);

  const scopeLabel = useMemo(() => {
    if (!user?.role) return '';
    if (user.role === ROLES.KHOA_ASSISTANT) {
      return user.faculty ? `Phạm vi: ${user.faculty}` : 'Phạm vi: theo khoa được gán';
    }
    if (
      user.role === ROLES.PHONG_ASSISTANT ||
      user.role === ROLES.TRUNG_TAM_ASSISTANT
    ) {
      return user.department
        ? `Phạm vi: ${user.department}`
        : 'Phạm vi: theo phòng/trung tâm được gán';
    }
    return ROLE_LABELS[user.role as Role] || '';
  }, [user]);

  const fetchItems = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const response = await workflowsApi.getAssistantMonitor('all');
      setItems(response.data.data || []);
    } catch (error) {
      if (!opts?.silent) {
        message.error(getErrorMessage(error) || 'Không thể tải danh sách theo dõi đơn vị');
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems]);

  useLiveRefresh(() => fetchItems({ silent: true }));

  const formNameOptions = useMemo(() => {
    const names = [...new Set(items.map((i) => i.formName).filter(Boolean))];
    return names
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((name) => ({ value: name, label: name }));
  }, [items]);

  const stepOptions = useMemo(() => {
    const steps = [...new Set(items.map((i) => i.currentStep).filter(Boolean) as string[])];
    return steps
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((step) => ({ value: step, label: step }));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!matchesTab(item, filter)) return false;
      if (formNameFilter && item.formName !== formNameFilter) return false;
      if (stepFilter && item.currentStep !== stepFilter) return false;
      if (!q) return true;
      return `${item.submissionCode} ${item.formName} ${item.submittedBy} ${item.currentStep || ''} ${
        kindLabel[item.kind] || item.kind
      }`
        .toLowerCase()
        .includes(q);
    });
  }, [filter, formNameFilter, items, searchQuery, stepFilter]);

  const counts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const narrowed = items.filter((item) => {
      if (formNameFilter && item.formName !== formNameFilter) return false;
      if (stepFilter && item.currentStep !== stepFilter) return false;
      if (!q) return true;
      return `${item.submissionCode} ${item.formName} ${item.submittedBy} ${item.currentStep || ''} ${
        kindLabel[item.kind] || item.kind
      }`
        .toLowerCase()
        .includes(q);
    });

    return {
      all: narrowed.length,
      waiting_leader: narrowed.filter((i) => matchesTab(i, 'waiting_leader')).length,
      overdue: narrowed.filter((i) => matchesTab(i, 'overdue')).length,
      due_soon: narrowed.filter((i) => matchesTab(i, 'due_soon')).length,
      completed: narrowed.filter((i) => matchesTab(i, 'completed')).length,
    };
  }, [formNameFilter, items, searchQuery, stepFilter]);

  const hasExtraFilters = Boolean(searchQuery.trim() || formNameFilter || stepFilter);

  const clearExtraFilters = () => {
    setSearchQuery('');
    setFormNameFilter(undefined);
    setStepFilter(undefined);
  };

  const handleView = async (row: AssistantMonitorItem) => {
    if (!row.fileUrl) {
      message.warning('Hồ sơ chưa có tệp để xem');
      return;
    }
    const seq = ++pdfSeqRef.current;
    setViewingId(row.submissionId);
    setPdfModal({
      open: true,
      loading: true,
      blob: null,
      title: `${row.submissionCode} — ${row.formName}`,
      fileName: `${row.submissionCode}_${row.formName}.pdf`,
    });
    try {
      const raw = await workflowsApi.viewSubmissionFile(row.fileUrl);
      const { blob } = await normalizePdfOrImageBlob(raw);
      if (seq !== pdfSeqRef.current) return;
      setPdfModal((prev) => ({ ...prev, loading: false, blob }));
    } catch (error) {
      if (seq !== pdfSeqRef.current) return;
      setPdfModal({ open: false, loading: false, blob: null, title: '', fileName: '' });
      message.error(getErrorMessage(error) || 'Không thể mở tệp hồ sơ');
    } finally {
      if (seq === pdfSeqRef.current) setViewingId(null);
    }
  };

  const closePdfModal = () => {
    pdfSeqRef.current += 1;
    setViewingId(null);
    setPdfModal({ open: false, loading: false, blob: null, title: '', fileName: '' });
  };

  const handlePrint = async (row: AssistantMonitorItem) => {
    if (!row.fileUrl) {
      message.warning('Hồ sơ chưa có tệp để in');
      return;
    }
    setPrintingId(row.submissionId);
    try {
      await openOrPrintPdf(row.fileUrl, 'print');
    } catch (error) {
      message.error(getErrorMessage(error) || 'Không thể in tệp hồ sơ');
    } finally {
      setPrintingId(null);
    }
  };

  const columns = [
    {
      title: 'Mã hồ sơ',
      dataIndex: 'submissionCode',
      key: 'submissionCode',
      width: 100,
      render: (text: string) => (
        <CellText mono strong>
          {text}
        </CellText>
      ),
    },
    {
      title: 'Hồ sơ',
      dataIndex: 'formName',
      key: 'formName',
      width: 220,
      render: (text: string) => <CellText lines={2}>{text}</CellText>,
    },
    {
      title: 'Người nộp',
      dataIndex: 'submittedBy',
      key: 'submittedBy',
      width: 150,
      render: (text: string) => <CellText>{text}</CellText>,
    },
    {
      title: 'Bước / trạng thái',
      dataIndex: 'currentStep',
      key: 'currentStep',
      width: 160,
      render: (text: string, row: AssistantMonitorItem) => (
        <Space direction="vertical" size={2}>
          <CellText>{text || '—'}</CellText>
          <Tag color={kindColor[row.kind] || 'default'}>{kindLabel[row.kind] || row.kind}</Tag>
        </Space>
      ),
    },
    {
      title: 'Hạn xử lý',
      dataIndex: 'deadlineAt',
      key: 'deadlineAt',
      width: 130,
      render: (value?: string | null) =>
        value ? new Date(value).toLocaleDateString('vi-VN') : '—',
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 180,
      fixed: 'right' as const,
      render: (_: unknown, row: AssistantMonitorItem) => (
        <Space wrap>
          <Button
            size="small"
            icon={<EyeOutlined />}
            loading={viewingId === row.submissionId}
            disabled={!row.fileUrl}
            onClick={() => void handleView(row)}
          >
            Xem
          </Button>
          <Button
            size="small"
            type="primary"
            icon={<PrinterOutlined />}
            loading={printingId === row.submissionId}
            disabled={!row.canPrint || !row.fileUrl}
            onClick={() => void handlePrint(row)}
          >
            In
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Theo dõi đơn đơn vị"
        subtitle={`${scopeLabel}. Theo dõi tiến độ xử lý và nhắc lãnh đạo đơn vị ký duyệt.`}
      />

      <Card className="border border-[var(--app-border)] shadow-none rounded-xl bg-[var(--app-surface)]">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 flex-wrap">
          <Input
            allowClear
            prefix={<SearchOutlined className="text-[var(--app-text-muted)]" />}
            placeholder="Tìm mã hồ sơ, biểu mẫu, người nộp, bước…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full lg:max-w-sm"
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Biểu mẫu"
            value={formNameFilter}
            onChange={(value) => setFormNameFilter(value)}
            options={formNameOptions}
            className="w-full sm:w-56"
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Bước hiện tại"
            value={stepFilter}
            onChange={(value) => setStepFilter(value)}
            options={stepOptions}
            className="w-full sm:w-52"
          />
          <Space wrap>
            {hasExtraFilters ? (
              <Button onClick={clearExtraFilters}>Xóa lọc</Button>
            ) : null}
            <Button icon={<ReloadOutlined />} onClick={() => void fetchItems()} loading={loading}>
              Tải lại
            </Button>
          </Space>
        </div>
      </Card>

      <Tabs
        activeKey={filter}
        onChange={(key) => {
          const next = key as MonitorFilter;
          setFilter(next);
          setSearchParams(next === 'all' ? {} : { filter: next }, { replace: true });
        }}
        items={[
          { key: 'all', label: `Tất cả (${counts.all})` },
          { key: 'waiting_leader', label: `Chờ lãnh đạo ký (${counts.waiting_leader})` },
          { key: 'overdue', label: `Quá hạn (${counts.overdue})` },
          { key: 'due_soon', label: `Sắp quá hạn (${counts.due_soon})` },
          { key: 'completed', label: `Đã hoàn tất (${counts.completed})` },
        ]}
      />

      <ResponsiveTable
        rowKey="submissionId"
        loading={loading}
        columns={columns}
        dataSource={filteredItems}
        pagination={{
          pageSize: 20,
          showSizeChanger: true,
          showTotal: (total) => `${total} hồ sơ`,
        }}
      />

      <PdfViewerModal
        open={pdfModal.open}
        title={pdfModal.title}
        loading={pdfModal.loading}
        blob={pdfModal.blob}
        fileName={pdfModal.fileName}
        onClose={closePdfModal}
      />
    </div>
  );
}
