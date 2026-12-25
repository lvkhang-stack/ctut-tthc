import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, Input, Select, Space, Tag, Tooltip, message } from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  EyeOutlined,
  QrcodeOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { ResponsiveTable } from '@/shared/components/ui/ResponsiveTable';
import { CellText } from '@/shared/components/ui/CellText';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PdfViewerModal, normalizePdfOrImageBlob } from '@/shared/components/ui/PdfViewerModal';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import {
  documentNumbersApi,
  type DocumentNumberCounterItem,
  type DocumentNumberRow,
} from '../services/documentNumbersApi';

const STATUS_TAG: Record<string, { color: string; label: string }> = {
  da_duyet: { color: 'success', label: 'Đã ban hành' },
  cho_duyet: { color: 'processing', label: 'Đang xử lý' },
  tu_choi: { color: 'error', label: 'Đã từ chối' },
  da_huy: { color: 'default', label: 'Đã thu hồi' },
};

const formatDateTime = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const csvEscape = (value: string | number | null | undefined) => {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export function DocumentNumbersPage() {
  const [rows, setRows] = useState<DocumentNumberRow[]>([]);
  const [counters, setCounters] = useState<DocumentNumberCounterItem[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [codes, setCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined);
  const [selectedCode, setSelectedCode] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);

  const [viewingId, setViewingId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewFileName, setPreviewFileName] = useState('van-ban.pdf');
  const [previewLoading, setPreviewLoading] = useState(false);
  const pdfSeqRef = useRef(0);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadData = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const res = await documentNumbersApi.list({
        year: selectedYear,
        code: selectedCode,
        search: debouncedSearch || undefined,
        page,
        limit: pageSize,
      });
      if (seq !== loadSeqRef.current) return;
      const data = res.data.data;
      setRows(data.items || []);
      setTotal(data.pagination?.total || 0);
      setCounters(data.summary?.counters || []);
      setYears(data.summary?.years || []);
      setCodes(data.summary?.codes || []);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      message.error(getErrorMessage(err) || 'Không tải được sổ quản lý số văn bản');
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [selectedYear, selectedCode, debouncedSearch, page, pageSize]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleOpenPdf = async (row: DocumentNumberRow) => {
    if (!row.fileUrl) {
      message.warning('Hồ sơ chưa có tệp PDF');
      return;
    }
    const seq = ++pdfSeqRef.current;
    setViewingId(row._id);
    setPreviewTitle(`${row.documentNumber} — ${row.studentName}`);
    setPreviewFileName(`${row.documentNumber.replace(/\s+/g, '_')}.pdf`);
    setPreviewBlob(null);
    setPreviewLoading(true);
    setPreviewOpen(true);
    try {
      const raw = await documentNumbersApi.viewPdfBlob(row.fileUrl);
      const { blob } = await normalizePdfOrImageBlob(raw);
      if (seq !== pdfSeqRef.current) return;
      setPreviewBlob(blob);
    } catch (err) {
      if (seq !== pdfSeqRef.current) return;
      setPreviewOpen(false);
      message.error(getErrorMessage(err) || 'Không mở được tệp PDF');
    } finally {
      if (seq === pdfSeqRef.current) {
        setPreviewLoading(false);
        setViewingId(null);
      }
    }
  };

  const handleClosePdf = () => {
    pdfSeqRef.current += 1;
    setPreviewOpen(false);
    setPreviewLoading(false);
    setPreviewBlob(null);
    setViewingId(null);
  };

  const handleCopyVerifyLink = async (url?: string | null) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      message.success('Đã sao chép đường dẫn xác thực QR');
    } catch {
      message.info(url);
    }
  };

  const handleExportCsv = () => {
    if (!rows.length) {
      message.warning('Không có dữ liệu để xuất');
      return;
    }
    const headers = [
      'Số văn bản',
      'Năm',
      'Mã loại',
      'Loại văn bản',
      'Họ tên sinh viên',
      'MSSV',
      'Lớp',
      'Người ký cuối',
      'Ngày ban hành',
      'Trạng thái',
      'Liên kết xác thực QR',
    ];
    const lines = [
      headers.map(csvEscape).join(','),
      ...rows.map((r) =>
        [
          r.documentNumber,
          r.year,
          r.code,
          r.formName,
          r.studentName,
          r.studentCode,
          r.studentClass,
          r.signedByName,
          formatDateTime(r.issuedAt),
          STATUS_TAG[r.trangThai]?.label || r.trangThai,
          r.verifyUrl || '',
        ]
          .map(csvEscape)
          .join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `So_So_Van_Ban_${selectedYear || 'tat_ca'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns = [
    {
      title: 'Số văn bản',
      dataIndex: 'documentNumber',
      key: 'documentNumber',
      width: 170,
      render: (num: string, row: DocumentNumberRow) => (
        <div>
          <Tag color="blue" className="!font-mono !font-semibold !text-[13px] !px-2 !py-0.5 !m-0">
            {num}
          </Tag>
          <div className="text-[11px] text-[var(--app-text-muted)] mt-1">
            Mã HS: {row.submissionCode}
          </div>
        </div>
      ),
    },
    {
      title: 'Loại văn bản',
      dataIndex: 'formName',
      key: 'formName',
      width: 240,
      ellipsis: true,
      render: (name: string) => <CellText strong>{name}</CellText>,
    },
    {
      title: 'Sinh viên',
      key: 'student',
      width: 210,
      render: (_: unknown, row: DocumentNumberRow) => (
        <div className="min-w-0">
          <div className="font-medium text-[var(--app-text)] truncate" title={row.studentName}>
            {row.studentName || '—'}
          </div>
          <div className="text-xs text-[var(--app-text-muted)] truncate">
            {[row.studentCode, row.studentClass].filter(Boolean).join(' · ') || '—'}
          </div>
        </div>
      ),
    },
    {
      title: 'Người ký ban hành',
      key: 'signer',
      width: 180,
      render: (_: unknown, row: DocumentNumberRow) => (
        <div className="min-w-0">
          <div className="text-sm text-[var(--app-text)] truncate">{row.signedByName || '—'}</div>
          {row.signedByRole && (
            <div className="text-xs text-[var(--app-text-muted)] truncate">{row.signedByRole}</div>
          )}
        </div>
      ),
    },
    {
      title: 'Ngày ban hành',
      dataIndex: 'issuedAt',
      key: 'issuedAt',
      width: 150,
      render: (val: string) => <span className="text-sm">{formatDateTime(val)}</span>,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'trangThai',
      key: 'trangThai',
      width: 120,
      render: (st: string) => {
        const info = STATUS_TAG[st] || { color: 'default', label: st };
        return <Tag color={info.color}>{info.label}</Tag>;
      },
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 170,
      fixed: 'right' as const,
      render: (_: unknown, row: DocumentNumberRow) => (
        <Space size={4}>
          <Tooltip title="Xem tệp PDF ký số">
            <Button
              size="small"
              icon={<EyeOutlined />}
              loading={viewingId === row._id}
              onClick={() => void handleOpenPdf(row)}
            >
              Xem
            </Button>
          </Tooltip>
          {row.verifyUrl && (
            <>
              <Tooltip title="Mở trang xác thực QR công khai">
                <Button
                  size="small"
                  icon={<QrcodeOutlined />}
                  href={row.verifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              </Tooltip>
              <Tooltip title="Sao chép liên kết QR xác thực">
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() => void handleCopyVerifyLink(row.verifyUrl)}
                />
              </Tooltip>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sổ quản lý số văn bản"
        subtitle="Theo dõi toàn bộ văn bản đã cấp số theo định dạng X.Y – Z (tự động đặt lại số thứ tự từ ngày 01/01 hằng năm)"
      />

      {counters.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {counters.map((c) => (
            <Card
              key={`${c.year}-${c.code}`}
              size="small"
              className="border border-[var(--app-border)] shadow-none rounded-lg"
              styles={{ body: { padding: '8px 14px' } }}
            >
              <div className="text-[11px] text-[var(--app-text-muted)]">
                Năm {c.year} · Mã <span className="font-mono font-semibold">{c.code}</span>
              </div>
              <div className="text-base font-bold text-[var(--app-accent)]">
                Đã cấp: {c.seq} văn bản
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="border border-[var(--app-border)] shadow-none rounded-xl">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Input
            prefix={<SearchOutlined />}
            placeholder="Tìm theo số văn bản, họ tên SV, loại giấy..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            allowClear
            className="w-full sm:w-[300px]"
          />
          <Select
            allowClear
            placeholder="Lọc theo năm"
            value={selectedYear}
            onChange={(val) => {
              setSelectedYear(val);
              setPage(1);
            }}
            options={years.map((y) => ({ value: y, label: `Năm ${y}` }))}
            className="w-full sm:w-[140px]"
          />
          <Select
            allowClear
            placeholder="Mã loại (Z)"
            value={selectedCode}
            onChange={(val) => {
              setSelectedCode(val);
              setPage(1);
            }}
            options={codes.map((c) => ({ value: c, label: c }))}
            className="w-full sm:w-[150px]"
          />
          {(search.trim() || selectedYear !== undefined || selectedCode !== undefined) && (
            <Button
              icon={<ClearOutlined />}
              onClick={() => {
                setSearch('');
                setDebouncedSearch('');
                setSelectedYear(undefined);
                setSelectedCode(undefined);
                setPage(1);
              }}
            >
              Xóa lọc
            </Button>
          )}
          <div className="w-full sm:w-auto sm:ml-auto flex flex-wrap items-center gap-2">
            <Button icon={<DownloadOutlined />} onClick={handleExportCsv} disabled={!rows.length}>
              Xuất CSV
            </Button>
            <Button icon={<ReloadOutlined />} onClick={() => void loadData()} loading={loading}>
              Tải lại
            </Button>
          </div>
        </div>

        {!loading && rows.length === 0 ? (
          <EmptyState description="Chưa có văn bản nào được cấp số" />
        ) : (
          <ResponsiveTable
            rowKey="_id"
            columns={columns}
            dataSource={rows}
            loading={loading}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              showTotal: (t) => `Tổng ${t} văn bản`,
              onChange: (p, ps) => {
                setPage(p);
                setPageSize(ps);
              },
            }}
          />
        )}
      </Card>

      <PdfViewerModal
        open={previewOpen}
        title={previewTitle || 'Xem văn bản đã ký số'}
        loading={previewLoading}
        blob={previewBlob}
        fileName={previewFileName}
        onClose={handleClosePdf}
      />
    </div>
  );
}
