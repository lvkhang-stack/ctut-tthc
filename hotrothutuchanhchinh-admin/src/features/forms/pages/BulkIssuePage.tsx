import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Empty,
  Input,
  Modal,
  Result,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircleOutlined,
  FilterOutlined,
  ManOutlined,
  ReloadOutlined,
  SendOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { useTheme } from '@/app/providers/ThemeProvider';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import { useAppSelector } from '@/store/hooks';
import { isAssistant } from '@/shared/constants/roleGroups';
import { ROLES } from '@/shared/constants/roles';
import {
  bulkIssueApi,
  type BulkIssueExecuteResult,
  type BulkIssueFiltersData,
  type BulkIssuePreviewResult,
  type BulkIssueStudentRow,
} from '../services/bulkIssueApi';

const SPECIALIST_STEP1_ROLES = new Set<string>([
  ROLES.PHONG_ASSISTANT,
  ROLES.STUDENT_AFFAIRS,
  ROLES.OFFICE_STAFF,
]);

const EXISTING_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  cho_duyet: { label: 'Đang chờ duyệt', color: 'processing' },
  da_duyet: { label: 'Đã cấp & duyệt', color: 'success' },
  tre_han: { label: 'Đang xử lý (trễ hạn)', color: 'warning' },
};

export function BulkIssuePage() {
  const { isDark } = useTheme();
  const navigate = useNavigate();
  const currentUser = useAppSelector((s) => s.auth.user);
  const currentUserIsAssistant = isAssistant(currentUser?.role);

  const [filtersMeta, setFiltersMeta] = useState<BulkIssueFiltersData | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(false);

  const [loaiDonId, setLoaiDonId] = useState<string>('');
  const [khoaHoc, setKhoaHoc] = useState<string>('all');
  const [gender, setGender] = useState<'all' | 'male' | 'female' | 'other'>('all');
  const [khoaId, setKhoaId] = useState<string>('all');
  const [lopId, setLopId] = useState<string>('all');
  const [nganh, setNganh] = useState<string>('all');
  const [status, setStatus] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [skipExisting, setSkipExisting] = useState<boolean>(true);
  const [checkNvqsEligibility, setCheckNvqsEligibility] = useState<boolean>(true);
  const [commonFields, setCommonFields] = useState<Record<string, string>>({});

  const [preview, setPreview] = useState<BulkIssuePreviewResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);

  const [executing, setExecuting] = useState(false);
  const [executeResult, setExecuteResult] = useState<BulkIssueExecuteResult | null>(null);

  const loadFiltersMeta = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const res = await bulkIssueApi.getFilters();
      const data = res.data.data;
      setFiltersMeta(data);

      // Mặc định chọn mẫu NVQS đầu tiên nếu có, hoặc mẫu đầu tiên trong danh sách
      if (data?.loaiDons?.length) {
        const nvqsForm =
          data.loaiDons.find((f) => f.eligibility === 'nvqs_before_grad') ||
          data.loaiDons.find((f) => f.isNvqs) ||
          data.loaiDons[0];
        setLoaiDonId((prev) => prev || nvqsForm._id);
      }
    } catch (err) {
      message.error(getErrorMessage(err));
    } finally {
      setLoadingMeta(false);
    }
  }, []);

  useEffect(() => {
    void loadFiltersMeta();
  }, [loadFiltersMeta]);

  const selectedForm = useMemo(
    () => filtersMeta?.loaiDons?.find((f) => f._id === loaiDonId) || null,
    [filtersMeta, loaiDonId],
  );

  const expectedRouting = useMemo(() => {
    const steps = selectedForm?.workflowSteps || [];
    if (!steps.length) return null;
    const step1 = steps[0];
    const step2 = steps[1] || null;
    const willAutoAdvance =
      Boolean(step1) &&
      Boolean(step2) &&
      SPECIALIST_STEP1_ROLES.has(step1.role) &&
      !step1.requiresSignature;
    return {
      steps,
      willAutoAdvance,
      completedStepName: willAutoAdvance ? step1.stepName : null,
      targetStepName: willAutoAdvance ? step2.stepName : step1.stepName,
    };
  }, [selectedForm]);

  useEffect(() => {
    if (!selectedForm) {
      setCommonFields({});
      return;
    }
    const defaults: Record<string, string> = {};
    for (const field of selectedForm.editableCommonFields || []) {
      defaults[field.placeHolder] = field.defaultValue || '';
    }
    setCommonFields(defaults);
  }, [selectedForm]);

  const filteredLops = useMemo(() => {
    const allLops = filtersMeta?.lops || [];
    if (!khoaId || khoaId === 'all') return allLops;
    return allLops.filter((l) => String(l.khoaId || '') === khoaId);
  }, [filtersMeta, khoaId]);

  const maxBatchSize = filtersMeta?.maxBatchSize || 200;

  const runPreview = useCallback(
    async (overrides?: {
      loaiDonId?: string;
      khoaHoc?: string;
      gender?: 'all' | 'male' | 'female' | 'other';
      khoaId?: string;
      lopId?: string;
      nganh?: string;
      status?: string;
      search?: string;
      skipExisting?: boolean;
      checkNvqsEligibility?: boolean;
    }) => {
      const targetLoaiDonId = overrides?.loaiDonId ?? loaiDonId;
      if (!targetLoaiDonId) {
        message.warning('Vui lòng chọn biểu mẫu cần cấp');
        return;
      }
      setLoadingPreview(true);
      setExecuteResult(null);
      try {
        const res = await bulkIssueApi.preview({
          loaiDonId: targetLoaiDonId,
          khoaHoc: overrides?.khoaHoc ?? khoaHoc,
          gender: overrides?.gender ?? gender,
          khoaId: overrides?.khoaId ?? khoaId,
          lopId: overrides?.lopId ?? lopId,
          nganh: overrides?.nganh ?? nganh,
          status: overrides?.status ?? status,
          search: overrides?.search ?? search,
          skipExisting: overrides?.skipExisting ?? skipExisting,
          checkNvqsEligibility: overrides?.checkNvqsEligibility ?? checkNvqsEligibility,
        });
        const data = res.data.data;
        setPreview(data);

        // Tự động chọn sẵn tất cả sinh viên đủ điều kiện (tối đa maxBatchSize)
        const autoSelected = (data?.students || [])
          .filter((s) => s.selectable)
          .slice(0, data?.maxBatchSize || maxBatchSize)
          .map((s) => s._id);
        setSelectedRowKeys(autoSelected);
      } catch (err) {
        message.error(getErrorMessage(err));
      } finally {
        setLoadingPreview(false);
      }
    },
    [
      loaiDonId,
      khoaHoc,
      gender,
      khoaId,
      lopId,
      nganh,
      status,
      search,
      skipExisting,
      checkNvqsEligibility,
      maxBatchSize,
    ],
  );

  const initialPreviewFormRef = useRef<string | null>(null);

  // Tự tải danh sách lần đầu khi đã chọn mẫu đơn (chỉ chạy 1 lần cho mỗi mẫu đơn, tránh lặp vô hạn khi lỗi)
  useEffect(() => {
    if (loaiDonId && filtersMeta && initialPreviewFormRef.current !== loaiDonId && !loadingPreview) {
      initialPreviewFormRef.current = loaiDonId;
      void runPreview({ loaiDonId });
    }
  }, [loaiDonId, filtersMeta, loadingPreview, runPreview]);

  /** Nút preset 1 click cho nghiệp vụ đầu năm: Tân sinh viên Nam — Giấy xác nhận NVQS */
  const handleQuickNvqsFreshmenMale = () => {
    if (!filtersMeta) return;
    const nvqsForm =
      filtersMeta.loaiDons.find((f) => f.eligibility === 'nvqs_before_grad') ||
      filtersMeta.loaiDons.find((f) => f.isNvqs);
    const targetFormId = nvqsForm?._id || loaiDonId;
    const newestKhoa = filtersMeta.khoaHocs[0] || 'all';

    setLoaiDonId(targetFormId);
    setKhoaHoc(newestKhoa);
    setGender('male');
    setKhoaId('all');
    setLopId('all');
    setNganh('all');
    setStatus('all');
    setSearch('');
    setSkipExisting(true);
    setCheckNvqsEligibility(true);

    void runPreview({
      loaiDonId: targetFormId,
      khoaHoc: newestKhoa,
      gender: 'male',
      khoaId: 'all',
      lopId: 'all',
      nganh: 'all',
      status: 'all',
      search: '',
      skipExisting: true,
      checkNvqsEligibility: true,
    });
  };

  const handleSelectAllEligible = () => {
    const eligibleIds = (preview?.students || [])
      .filter((s) => s.selectable)
      .slice(0, maxBatchSize)
      .map((s) => s._id);
    setSelectedRowKeys(eligibleIds);
  };

  const handleExecute = () => {
    if (!loaiDonId) {
      message.warning('Vui lòng chọn biểu mẫu');
      return;
    }
    if (!selectedRowKeys.length) {
      message.warning('Vui lòng chọn ít nhất 1 sinh viên trong danh sách');
      return;
    }
    if (selectedRowKeys.length > maxBatchSize) {
      message.warning(`Mỗi đợt chỉ cấp tối đa ${maxBatchSize} sinh viên`);
      return;
    }

    Modal.confirm({
      title: `Xác nhận cấp đồng loạt ${selectedRowKeys.length} hồ sơ?`,
      icon: <SendOutlined style={{ color: '#1677ff' }} />,
      okText: `Cấp & trình duyệt (${selectedRowKeys.length} SV)`,
      cancelText: 'Hủy',
      content: (
        <div className="space-y-1.5 text-sm">
          <div>
            <strong>Biểu mẫu:</strong> {selectedForm?.tenDon}
          </div>
          <div>
            <strong>Số sinh viên được chọn:</strong> {selectedRowKeys.length} sinh viên
          </div>
          {gender === 'male' && (
            <div>
              <strong>Đối tượng:</strong> Sinh viên Nam
              {khoaHoc !== 'all' ? ` — Khóa ${khoaHoc}` : ''}
            </div>
          )}
          {expectedRouting && (
            <div>
              <strong>Trình duyệt tới bước:</strong> {expectedRouting.targetStepName}
            </div>
          )}
          <div className="text-[var(--app-text-muted)] text-xs pt-1">
            {expectedRouting?.willAutoAdvance
              ? `Hệ thống sẽ tự động điền dữ liệu sinh viên, xuất tệp PDF, ghi nhận hoàn tất bước rà soát của Chuyên viên và chuyển thẳng toàn bộ lô hồ sơ sang bước «${expectedRouting.targetStepName}» để lãnh đạo ký số đồng loạt.`
              : 'Hệ thống sẽ tự động điền dữ liệu từ hồ sơ sinh viên, xuất tệp PDF và đưa toàn bộ lô hồ sơ vào quy trình để lãnh đạo ký số đồng loạt (1 lần xác nhận trên VNPT SmartCA).'}
          </div>
        </div>
      ),
      onOk: async () => {
        setExecuting(true);
        try {
          const res = await bulkIssueApi.execute({
            loaiDonId,
            studentIds: selectedRowKeys,
            commonFields,
            skipExisting,
            checkNvqsEligibility,
          });
          const data = res.data.data;
          setExecuteResult(data);
          message.success(res.data.message || `Đã cấp đồng loạt ${data.createdCount} hồ sơ`);
          // Tải lại danh sách preview để cập nhật trạng thái Đã cấp
          void runPreview();
        } catch (err) {
          message.error(getErrorMessage(err));
        } finally {
          setExecuting(false);
        }
      },
    });
  };

  const columns: ColumnsType<BulkIssueStudentRow> = [
    {
      title: 'MSSV',
      dataIndex: 'maSV',
      key: 'maSV',
      width: 115,
      render: (v: string) => <Typography.Text code>{v}</Typography.Text>,
    },
    {
      title: 'Họ và tên',
      dataIndex: 'fullName',
      key: 'fullName',
      width: 190,
      render: (v: string, row) => (
        <div>
          <div className="font-medium text-[var(--app-text)]">{v}</div>
          <div className="text-xs text-[var(--app-text-muted)]">{row.email}</div>
        </div>
      ),
    },
    {
      title: 'Giới tính',
      dataIndex: 'gender',
      key: 'gender',
      width: 95,
      render: (val: string, row) => {
        if (val === 'male') return <Tag color="blue">Nam</Tag>;
        if (val === 'female') return <Tag color="magenta">Nữ</Tag>;
        return <Tag>{row.genderDisplay || 'Khác'}</Tag>;
      },
    },
    {
      title: 'Khóa',
      dataIndex: 'khoaHoc',
      key: 'khoaHoc',
      width: 80,
      render: (v: string) => (v ? <Tag color="geekblue">{v}</Tag> : '—'),
    },
    {
      title: 'Lớp / Ngành',
      key: 'lopNganh',
      render: (_: unknown, row) => (
        <div className="text-xs leading-snug">
          <div className="font-medium text-[var(--app-text)]">{row.lopName || '—'}</div>
          <div className="text-[var(--app-text-muted)]">{row.nganh || row.khoaName || '—'}</div>
        </div>
      ),
    },
    {
      title: 'Trạng thái cấp',
      key: 'issueStatus',
      width: 185,
      render: (_: unknown, row) => {
        if (row.alreadyIssued) {
          const st = EXISTING_STATUS_LABELS[row.existingStatus || ''] || {
            label: 'Đã có hồ sơ',
            color: 'default',
          };
          return <Tag color={st.color}>{st.label}</Tag>;
        }
        if (!row.eligible) {
          return (
            <Tooltip title={row.ineligibleReason || 'Không đủ điều kiện'}>
              <Tag color="error">Không đủ ĐK</Tag>
            </Tooltip>
          );
        }
        return (
          <Tag color="green" icon={<CheckCircleOutlined />}>
            Sẵn sàng cấp
          </Tag>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1 min-w-[260px]">
          <PageHeader
            title="Cấp hồ sơ đồng loạt cho sinh viên"
            subtitle="Chuyên viên phòng rà soát danh sách sinh viên đủ điều kiện (như tạm hoãn NVQS cho tân sinh viên Nam đầu khóa), lập đợt cấp và trình thẳng lãnh đạo ký số đồng loạt."
          />
        </div>
        <Space wrap className="pt-1">
          <Button
            type="primary"
            ghost
            icon={<ManOutlined />}
            onClick={handleQuickNvqsFreshmenMale}
            disabled={!filtersMeta || loadingMeta}
          >
            Lọc nhanh: Tân SV Nam (NVQS)
          </Button>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => void runPreview()}
            loading={loadingPreview}
          >
            Tải lại danh sách
          </Button>
        </Space>
      </div>

      {executeResult && (
        <Card className="border-emerald-200">
          <Result
            status={executeResult.failedCount === 0 ? 'success' : 'warning'}
            title={`Đã cấp đồng loạt ${executeResult.createdCount}/${executeResult.total} hồ sơ «${executeResult.formName}»`}
            subTitle={
              <div className="space-y-1">
                <div>
                  {`Xuất PDF thành công: ${executeResult.pdfGeneratedCount} • Bỏ qua (đã có/không đủ ĐK): ${executeResult.skippedCount} • Lỗi: ${executeResult.failedCount}`}
                </div>
                {executeResult.workflowRouting?.nextStepName && (
                  <div className="text-[var(--app-text)] font-medium">
                    {executeResult.workflowRouting.autoAdvancedFirstStep
                      ? `Đã tự động ghi nhận bước rà soát của Chuyên viên và chuyển thẳng lô hồ sơ lên bước «${executeResult.workflowRouting.nextStepName}».`
                      : `Lô hồ sơ đã được đưa vào bước «${executeResult.workflowRouting.nextStepName}».`}
                  </div>
                )}
              </div>
            }
            extra={[
              <Button
                key="pending"
                type="primary"
                icon={<ThunderboltOutlined />}
                onClick={() =>
                  navigate(
                    currentUserIsAssistant
                      ? '/workflows/assistant-monitor'
                      : currentUser?.role === ROLES.ADMIN
                        ? '/reports'
                        : '/workflows/pending',
                  )
                }
              >
                {currentUserIsAssistant
                  ? 'Theo dõi tiến độ lô hồ sơ'
                  : currentUser?.role === ROLES.ADMIN
                    ? 'Xem báo cáo & thống kê'
                    : 'Xem hồ sơ chờ ký'}
              </Button>,
              <Button key="close" onClick={() => setExecuteResult(null)}>
                Đóng thông báo
              </Button>,
            ]}
          />
          {executeResult.failed.length > 0 && (
            <Alert
              type="error"
              showIcon
              className="mt-2"
              message={`Chi tiết ${executeResult.failed.length} hồ sơ lỗi`}
              description={
                <ul className="list-disc pl-5 mb-0 text-xs max-h-36 overflow-y-auto overflow-x-hidden space-y-1">
                  {executeResult.failed.map((f) => (
                    <li key={f.sinhVienId} className="break-words">
                      <strong>{f.maSV}</strong> ({f.fullName}): {f.message}
                    </li>
                  ))}
                </ul>
              }
            />
          )}
        </Card>
      )}

      <Card
        loading={loadingMeta}
        title={
          <Space>
            <FilterOutlined />
            <span>1. Chọn biểu mẫu và bộ lọc đối tượng sinh viên</span>
          </Space>
        }
      >
        <Row gutter={[12, 12]}>
          <Col xs={24} lg={10}>
            <div className="text-xs font-medium text-[var(--app-text-muted)] mb-1">
              Biểu mẫu cần cấp *
            </div>
            <Select
              className="w-full"
              placeholder="Chọn mẫu biểu mẫu"
              value={loaiDonId || undefined}
              onChange={(val) => {
                setLoaiDonId(val);
                void runPreview({ loaiDonId: val });
              }}
              showSearch
              optionFilterProp="label"
              options={(filtersMeta?.loaiDons || []).map((f) => ({
                value: f._id,
                label: f.tenDon,
                isNvqs: f.isNvqs,
                hasWorkflow: f.hasWorkflow,
              }))}
              optionRender={(opt) => (
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{opt.data.label}</span>
                  <Space size={4}>
                    {opt.data.isNvqs && <Tag color="blue">NVQS</Tag>}
                    {!opt.data.hasWorkflow && <Tag color="orange">Chưa gắn QT</Tag>}
                  </Space>
                </div>
              )}
            />
          </Col>

          <Col xs={12} sm={8} lg={4}>
            <div className="text-xs font-medium text-[var(--app-text-muted)] mb-1">Khóa học</div>
            <Select
              className="w-full"
              value={khoaHoc}
              onChange={(val) => {
                setKhoaHoc(val);
                void runPreview({ khoaHoc: val });
              }}
              options={[
                { value: 'all', label: 'Tất cả khóa' },
                ...(filtersMeta?.khoaHocs || []).map((k) => ({ value: k, label: k })),
              ]}
            />
          </Col>

          <Col xs={12} sm={8} lg={4}>
            <div className="text-xs font-medium text-[var(--app-text-muted)] mb-1">Giới tính</div>
            <Select
              className="w-full"
              value={gender}
              onChange={(val) => {
                setGender(val);
                void runPreview({ gender: val });
              }}
              options={[
                { value: 'all', label: 'Tất cả giới tính' },
                { value: 'male', label: 'Chỉ Nam' },
                { value: 'female', label: 'Chỉ Nữ' },
              ]}
            />
          </Col>

          <Col xs={24} sm={8} lg={6}>
            <div className="text-xs font-medium text-[var(--app-text-muted)] mb-1">Khoa</div>
            <Select
              className="w-full"
              value={khoaId}
              showSearch
              optionFilterProp="label"
              onChange={(val) => {
                setKhoaId(val);
                setLopId('all');
                void runPreview({ khoaId: val, lopId: 'all' });
              }}
              options={[
                { value: 'all', label: 'Tất cả khoa' },
                ...(filtersMeta?.khoas || []).map((k) => ({ value: k._id, label: k.name })),
              ]}
            />
          </Col>

          <Col xs={12} sm={8} lg={6}>
            <div className="text-xs font-medium text-[var(--app-text-muted)] mb-1">Lớp</div>
            <Select
              className="w-full"
              value={lopId}
              showSearch
              optionFilterProp="label"
              onChange={(val) => {
                setLopId(val);
                void runPreview({ lopId: val });
              }}
              options={[
                { value: 'all', label: 'Tất cả lớp' },
                ...filteredLops.map((l) => ({ value: l._id, label: l.name })),
              ]}
            />
          </Col>

          <Col xs={12} sm={8} lg={6}>
            <div className="text-xs font-medium text-[var(--app-text-muted)] mb-1">Ngành</div>
            <Select
              className="w-full"
              value={nganh}
              showSearch
              optionFilterProp="label"
              onChange={(val) => {
                setNganh(val);
                void runPreview({ nganh: val });
              }}
              options={[
                { value: 'all', label: 'Tất cả ngành' },
                ...(filtersMeta?.nganhs || []).map((n) => ({ value: n, label: n })),
              ]}
            />
          </Col>

          <Col xs={24} sm={8} lg={6}>
            <div className="text-xs font-medium text-[var(--app-text-muted)] mb-1">
              Trạng thái SV
            </div>
            <Select
              className="w-full"
              value={status}
              onChange={(val) => {
                setStatus(val);
                void runPreview({ status: val });
              }}
              options={[
                { value: 'all', label: 'Tất cả trạng thái' },
                ...(filtersMeta?.statuses || []).map((s) => ({ value: s, label: s })),
              ]}
            />
          </Col>

          <Col xs={24} lg={6}>
            <div className="text-xs font-medium text-[var(--app-text-muted)] mb-1">
              Tìm theo MSSV / Họ tên
            </div>
            <Input.Search
              allowClear
              placeholder="Nhập MSSV, họ tên, lớp..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onSearch={(val) => void runPreview({ search: val })}
            />
          </Col>
        </Row>

        {selectedForm && selectedForm.editableCommonFields?.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[var(--app-border)]">
            <div className="text-xs font-semibold text-[var(--app-text)] mb-2">
              Giá trị chung điền vào tất cả hồ sơ trong đợt này
            </div>
            <Row gutter={[12, 8]}>
              {selectedForm.editableCommonFields.map((field) => (
                <Col xs={12} sm={6} key={field.placeHolder}>
                  <div className="text-xs text-[var(--app-text-muted)] mb-1">{field.moTa}</div>
                  <Input
                    value={commonFields[field.placeHolder] ?? ''}
                    onChange={(e) =>
                      setCommonFields((prev) => ({
                        ...prev,
                        [field.placeHolder]: e.target.value,
                      }))
                    }
                    placeholder={field.defaultValue || field.placeHolder}
                  />
                </Col>
              ))}
            </Row>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-[var(--app-border)] flex flex-wrap items-center justify-between gap-3">
          <Space wrap size="large">
            <Checkbox
              checked={skipExisting}
              onChange={(e) => {
                const checked = e.target.checked;
                setSkipExisting(checked);
                void runPreview({ skipExisting: checked });
              }}
            >
              Tự động bỏ qua sinh viên đã có hồ sơ cùng loại
            </Checkbox>
            {selectedForm?.isNvqs && (
              <Checkbox
                checked={checkNvqsEligibility}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setCheckNvqsEligibility(checked);
                  void runPreview({ checkNvqsEligibility: checked });
                }}
              >
                Kiểm tra mốc tốt nghiệp dự kiến NVQS
              </Checkbox>
            )}
          </Space>

          <Button
            type="default"
            icon={<FilterOutlined />}
            loading={loadingPreview}
            onClick={() => void runPreview()}
          >
            Lọc danh sách
          </Button>
        </div>
      </Card>

      {selectedForm && expectedRouting && expectedRouting.steps.length > 0 && (
        <div className="rounded-lg border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/20 px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--app-text)]">Luồng trình duyệt của mẫu:</span>
          {expectedRouting.steps.map((st, idx) => (
            <span key={`${st.stepOrder}-${st.role}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && <span className="text-[var(--app-text-muted)]">→</span>}
              <Tag
                color={
                  idx === 0 && expectedRouting.willAutoAdvance
                    ? 'green'
                    : st.stepOrder === (expectedRouting.willAutoAdvance ? 2 : 1)
                      ? 'blue'
                      : 'default'
                }
                className="m-0 max-w-full !whitespace-normal break-words"
              >
                {st.stepOrder}. {st.stepName}
                {idx === 0 && expectedRouting.willAutoAdvance ? ' (tự động hoàn tất khi cấp)' : ''}
              </Tag>
            </span>
          ))}
        </div>
      )}

      {selectedForm && !selectedForm.hasWorkflow && (
        <Alert
          type="warning"
          showIcon
          message="Biểu mẫu này chưa được gắn quy trình phê duyệt"
          description="Vui lòng cấu hình quy trình duyệt cho biểu mẫu này tại mục Quản lý quy trình trước khi cấp hồ sơ đồng loạt."
        />
      )}

      <Row gutter={[12, 12]}>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Tổng khớp bộ lọc"
              value={preview?.totalMatched ?? 0}
              prefix={<TeamOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Sẵn sàng cấp"
              value={preview?.eligibleCount ?? 0}
              valueStyle={{ color: isDark ? '#4ade80' : '#16a34a' }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Đã chọn để cấp"
              value={selectedRowKeys.length}
              suffix={`/ ${maxBatchSize}`}
              valueStyle={{ color: isDark ? '#60a5fa' : '#2563eb' }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Đã cấp / Không đủ ĐK"
              value={(preview?.skippedExistingCount ?? 0) + (preview?.skippedIneligibleCount ?? 0)}
              valueStyle={{ color: isDark ? '#fbbf24' : '#d97706' }}
            />
          </Card>
        </Col>
      </Row>

      <Card
        className="org-card-stack-header"
        title={
          <Space wrap>
            <TeamOutlined />
            <span>2. Danh sách sinh viên dự kiến cấp ({preview?.loadedCount ?? 0})</span>
          </Space>
        }
        extra={
          <Space wrap>
            <Button
              size="small"
              onClick={handleSelectAllEligible}
              disabled={!preview?.eligibleCount}
            >
              Chọn tất cả sẵn sàng ({Math.min(preview?.eligibleCount ?? 0, maxBatchSize)})
            </Button>
            <Button
              size="small"
              onClick={() => setSelectedRowKeys([])}
              disabled={!selectedRowKeys.length}
            >
              Bỏ chọn
            </Button>
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={executing}
              disabled={!selectedRowKeys.length || !loaiDonId}
              onClick={handleExecute}
            >
              Cấp & trình duyệt ({selectedRowKeys.length} SV)
            </Button>
          </Space>
        }
      >
        <Table<BulkIssueStudentRow>
          rowKey="_id"
          size="small"
          loading={loadingPreview}
          columns={columns}
          dataSource={preview?.students || []}
          locale={{
            emptyText: (
              <Empty description="Không có sinh viên nào khớp điều kiện lọc hiện tại" />
            ),
          }}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => {
              if (keys.length > maxBatchSize) {
                message.warning(`Mỗi đợt cấp tối đa ${maxBatchSize} sinh viên`);
                setSelectedRowKeys(keys.slice(0, maxBatchSize).map(String));
                return;
              }
              setSelectedRowKeys(keys.map(String));
            },
            getCheckboxProps: (record) => ({
              disabled: !record.selectable,
            }),
          }}
          pagination={{
            pageSize: 20,
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100', '200'],
            showTotal: (total, range) => `${range[0]}-${range[1]} / ${total} sinh viên`,
          }}
          scroll={{ x: 760 }}
        />
      </Card>
    </div>
  );
}
