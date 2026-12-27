import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  message,
  Row,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
} from 'antd';
import {
  ApiOutlined,
  CloudOutlined,
  CustomerServiceOutlined,
  DatabaseOutlined,
  DollarOutlined,
  FilePdfOutlined,
  GoogleOutlined,
  MailOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import { standardEmailRule } from '@/shared/utils/ctutEmail';
import { useAppSelector } from '@/store/hooks';
import { ROLES } from '@/shared/constants/roles';
import {
  settingsApi,
  type StemLoanConfig,
  type SupportContactConfig,
  type SupportContactPayload,
  type SystemOverview,
} from '../services/settingsApi';

const statusColor = (ok: boolean) => (ok ? 'success' : 'error');

function IntegrationCard({
  title,
  ok,
  icon,
  description,
  extra,
}: {
  title: string;
  ok: boolean;
  icon: ReactNode;
  description: string;
  extra?: ReactNode;
}) {
  return (
    <Card className="h-full border border-[var(--app-border)] shadow-none rounded-xl bg-[var(--app-surface)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--app-bg)] flex items-center justify-center text-lg shrink-0">
            {icon}
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-[var(--app-text)]">{title}</div>
            <div className="text-xs text-[var(--app-text-muted)] mt-1 break-words">{description}</div>
            {extra}
          </div>
        </div>
        <Badge className="shrink-0" status={statusColor(ok)} text={ok ? 'OK' : 'Thiếu'} />
      </div>
    </Card>
  );
}

function OverviewPanel() {
  const [data, setData] = useState<SystemOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await settingsApi.getOverview();
      setData(res.data.data);
    } catch (err) {
      setData(null);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="py-16 flex justify-center">
        <Spin size="large" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <Alert
        type="error"
        showIcon
        message="Không tải được tổng quan hệ thống"
        description={error}
        action={
          <Button size="small" onClick={() => void load()}>
            Thử lại
          </Button>
        }
      />
    );
  }

  if (!data) return null;

  const serverTimeLabel = new Date(data.system.serverTime).toLocaleString('vi-VN');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Typography.Text className="text-sm text-[var(--app-text-muted)]">
          Trạng thái tích hợp lấy trực tiếp từ cấu hình server đang chạy.
        </Typography.Text>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
          Làm mới
        </Button>
      </div>

      {error && (
        <Alert type="warning" showIcon closable message={error} onClose={() => setError(null)} />
      )}

      {data.readiness && (data.readiness.errors.length > 0 || data.readiness.warnings.length > 0) && (
        <Alert
          type={data.readiness.errors.length > 0 ? 'error' : 'warning'}
          showIcon
          message={
            data.readiness.errors.length > 0
              ? `Có ${data.readiness.errors.length} lỗi cấu hình cần xử lý trước khi vận hành`
              : `Có ${data.readiness.warnings.length} hạng mục tích hợp chưa cấu hình đầy đủ cho môi trường thật`
          }
          description={
            <ul className="m-0 pl-4 space-y-1 text-xs">
              {data.readiness.errors.map((item) => (
                <li key={item} className="text-rose-600 dark:text-rose-400 font-medium">
                  {item}
                </li>
              ))}
              {data.readiness.warnings.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          }
        />
      )}

      <Card className="border border-[var(--app-border)] rounded-xl bg-[var(--app-surface)]">
        <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small" title="Hệ thống">
          <Descriptions.Item label="Trạng thái API">
            <Tag color="green">Đang chạy</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="Môi trường">
            <Tag color={data.system.nodeEnv === 'production' ? 'blue' : 'default'}>
              {data.system.nodeEnv}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="Version deploy">{data.system.version}</Descriptions.Item>
          <Descriptions.Item label="Thời gian server">{serverTimeLabel}</Descriptions.Item>
          <Descriptions.Item label="Giới hạn upload">{data.upload.maxFileSizeMb} MB</Descriptions.Item>
        </Descriptions>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} md={12} xl={8}>
          <IntegrationCard
            title="Cơ sở dữ liệu"
            ok={data.database.connected}
            icon={<DatabaseOutlined className="text-[var(--app-accent)]" />}
            description={data.database.label}
            extra={
              data.database.host ? (
                <div className="text-[11px] text-[var(--app-text-muted)] mt-1 font-mono truncate">
                  host: {data.database.host}
                </div>
              ) : null
            }
          />
        </Col>
        <Col xs={24} md={12} xl={8}>
          <IntegrationCard
            title="Email"
            ok={data.integrations.email.configured}
            icon={<MailOutlined className="text-amber-600" />}
            description={data.integrations.email.label}
            extra={
              data.integrations.email.from ? (
                <div className="text-[11px] text-[var(--app-text-muted)] mt-1">
                  From: {data.integrations.email.from}
                </div>
              ) : null
            }
          />
        </Col>
        <Col xs={24} md={12} xl={8}>
          <IntegrationCard
            title="Google OAuth"
            ok={data.integrations.google.configured}
            icon={<GoogleOutlined className="text-red-500" />}
            description={data.integrations.google.label}
          />
        </Col>
        <Col xs={24} md={12} xl={8}>
          <IntegrationCard
            title="Lưu trữ tệp"
            ok={data.integrations.cloudinary.configured}
            icon={<CloudOutlined className="text-sky-500" />}
            description={data.integrations.cloudinary.label}
            extra={
              data.integrations.cloudinary.cloudName ? (
                <div className="text-[11px] text-[var(--app-text-muted)] mt-1 font-mono">
                  {data.integrations.cloudinary.cloudName}
                </div>
              ) : null
            }
          />
        </Col>
        <Col xs={24} md={12} xl={8}>
          <IntegrationCard
            title="Chữ ký số CA"
            ok={data.integrations.ca.configured}
            icon={<SafetyCertificateOutlined className="text-emerald-500" />}
            description={data.integrations.ca.label}
            extra={
              <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                <Tag
                  color={
                    data.integrations.ca.mode === 'live'
                      ? 'green'
                      : data.integrations.ca.mode === 'disabled'
                        ? 'red'
                        : 'orange'
                  }
                >
                  {data.integrations.ca.mode}
                </Tag>
                {data.integrations.ca.apiBase ? (
                  <span className="text-[11px] font-mono text-[var(--app-text-muted)] break-all">
                    {data.integrations.ca.apiBase}
                  </span>
                ) : null}
              </div>
            }
          />
        </Col>
        <Col xs={24} md={12} xl={8}>
          <IntegrationCard
            title="LibreOffice (DOCX → PDF)"
            ok={Boolean(data.integrations.libreOffice?.available)}
            icon={<FilePdfOutlined className="text-rose-500" />}
            description={data.integrations.libreOffice?.label || 'Chưa kiểm tra'}
            extra={
              data.integrations.libreOffice?.command ? (
                <div className="text-[11px] text-[var(--app-text-muted)] mt-1 font-mono truncate">
                  {data.integrations.libreOffice.command}
                </div>
              ) : null
            }
          />
        </Col>
        <Col xs={24} md={12} xl={8}>
          <IntegrationCard
            title="API Backend"
            ok
            icon={<ApiOutlined className="text-[var(--app-accent)]" />}
            description={`Version ${data.system.version}`}
          />
        </Col>
      </Row>

      <Card className="border border-[var(--app-border)] rounded-xl bg-[var(--app-surface)]" title="Cổng giao diện">
        <Space direction="vertical" size="middle" className="w-full">
          <div>
            <div className="text-xs font-semibold text-[var(--app-text-muted)] mb-1">Admin portal</div>
            <Typography.Link href={data.portals.adminPortalUrl} target="_blank" rel="noreferrer">
              {data.portals.adminPortalUrl}
            </Typography.Link>
          </div>
          <div>
            <div className="text-xs font-semibold text-[var(--app-text-muted)] mb-1">Student portal</div>
            <Typography.Link href={data.portals.studentPortalUrl} target="_blank" rel="noreferrer">
              {data.portals.studentPortalUrl}
            </Typography.Link>
          </div>
          {data.portals.clientUrls.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-[var(--app-text-muted)] mb-1">CLIENT_URL list</div>
              <div className="flex flex-wrap gap-2">
                {data.portals.clientUrls.map((url) => (
                  <Tag key={url} className="whitespace-normal break-all m-0">
                    {url}
                  </Tag>
                ))}
              </div>
            </div>
          )}
        </Space>
      </Card>
    </div>
  );
}

function StemLoanConfigCard() {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState<StemLoanConfig | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await settingsApi.getStemLoanConfig();
      const cfg = res.data.data;
      setMeta(cfg);
      form.setFieldsValue({
        academicYear: cfg.academicYear,
        defaultTuitionPerMonth: cfg.defaultTuitionPerMonth,
        allowStudentEditTuition: cfg.allowStudentEditTuition,
        note: cfg.note || '',
      });
    } catch (err) {
      message.error(getErrorMessage(err) || 'Không tải được cấu hình học phí Vay vốn STEM');
    } finally {
      setLoading(false);
    }
  }, [form]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async (values: {
    academicYear: string;
    defaultTuitionPerMonth: number;
    allowStudentEditTuition: boolean;
    note?: string;
  }) => {
    setSaving(true);
    try {
      const res = await settingsApi.updateStemLoanConfig(values);
      setMeta(res.data.data);
      message.success('Đã cập nhật mức học phí Vay vốn STEM');
    } catch (err) {
      message.error(getErrorMessage(err) || 'Không thể lưu cấu hình học phí');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      className="org-card-stack-header border border-[var(--app-border)] rounded-xl shadow-none bg-[var(--app-surface)] mb-6"
      title={
        <Space wrap>
          <DollarOutlined className="text-emerald-600 dark:text-emerald-400" />
          <span>Cấu hình mức học phí Vay vốn STEM hằng năm (QĐ 29/2025/QĐ-TTg)</span>
        </Space>
      }
      extra={
        meta?.updatedAt ? (
          <Typography.Text type="secondary" className="text-xs">
            Cập nhật: {new Date(meta.updatedAt).toLocaleString('vi-VN')}
            {meta.updatedBy?.fullName ? ` (${meta.updatedBy.fullName})` : ''}
          </Typography.Text>
        ) : null
      }
    >
      <Spin spinning={loading}>
        {meta?.needsAnnualUpdate && (
          <Alert
            type="warning"
            showIcon
            className="mb-4"
            message={`Đã sang năm học mới (${meta.currentAcademicYear})`}
            description={`Mức học phí hiện tại đang áp dụng cho năm học ${meta.academicYear}. Phòng CTCT-QLSV-KN vui lòng rà soát và cập nhật mức học phí mới (định kỳ tháng 8 hằng năm).`}
          />
        )}
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Row gutter={16}>
            <Col xs={24} md={6}>
              <Form.Item
                name="academicYear"
                label="Năm học áp dụng"
                rules={[{ required: true, message: 'Vui lòng nhập năm học (VD: 2026-2027)' }]}
              >
                <Input placeholder="VD: 2026-2027" maxLength={30} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                name="defaultTuitionPerMonth"
                label="Học phí quy định (đồng/tháng)"
                extra="Cập nhật định kỳ vào khoảng tháng 8 hằng năm."
                rules={[{ required: true, message: 'Vui lòng nhập mức học phí' }]}
              >
                <InputNumber
                  className="w-full"
                  min={100000}
                  max={50000000}
                  step={100000}
                  formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                  parser={(v) => Number(String(v || '').replace(/[^\d]/g, '')) as never}
                  addonAfter="đ/tháng"
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={10}>
              <Form.Item
                name="allowStudentEditTuition"
                label="Quyền chỉnh sửa học phí phía sinh viên"
                valuePropName="checked"
                extra="Tắt nếu muốn khóa cố định mức học phí theo thông báo của Phòng."
              >
                <Switch checkedChildren="Cho phép SV sửa" unCheckedChildren="Khóa cố định" />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item name="note" label="Ghi chú áp dụng (tuỳ chọn)">
                <Input placeholder="VD: Áp dụng theo Thông báo thu học phí năm học 2026-2027" maxLength={500} />
              </Form.Item>
            </Col>
          </Row>
          <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving}>
            Lưu cấu hình học phí STEM
          </Button>
        </Form>
      </Spin>
    </Card>
  );
}

function SupportContactConfigCard() {
  const [form] = Form.useForm<SupportContactPayload>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState<SupportContactConfig | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await settingsApi.getSupportContactConfig();
      const cfg = res.data.data;
      setMeta(cfg);
      form.setFieldsValue({
        unitFull: cfg.unitFull,
        unitShort: cfg.unitShort,
        university: cfg.university,
        email: cfg.email,
        phone: cfg.phone,
        address: cfg.address,
        workingHours: cfg.workingHours,
        studentForgotPasswordNote: cfg.studentForgotPasswordNote,
      });
    } catch (err) {
      message.error(getErrorMessage(err) || 'Không tải được cấu hình thông tin liên hệ hỗ trợ');
    } finally {
      setLoading(false);
    }
  }, [form]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async (values: SupportContactPayload) => {
    setSaving(true);
    try {
      const res = await settingsApi.updateSupportContactConfig(values);
      setMeta(res.data.data);
      message.success('Đã cập nhật thông tin đơn vị và liên hệ hỗ trợ');
    } catch (err) {
      message.error(getErrorMessage(err) || 'Không thể lưu thông tin liên hệ hỗ trợ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      className="org-card-stack-header border border-[var(--app-border)] rounded-xl shadow-none bg-[var(--app-surface)] mb-6"
      title={
        <Space wrap>
          <CustomerServiceOutlined className="text-blue-600 dark:text-blue-400" />
          <span>Thông tin đơn vị & Liên hệ hỗ trợ (đồng bộ cả 2 cổng)</span>
        </Space>
      }
      extra={
        meta?.updatedAt ? (
          <Typography.Text type="secondary" className="text-xs">
            Cập nhật: {new Date(meta.updatedAt).toLocaleString('vi-VN')}
            {meta.updatedBy?.fullName ? ` (${meta.updatedBy.fullName})` : ''}
          </Typography.Text>
        ) : null
      }
    >
      <Spin spinning={loading}>
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Row gutter={16}>
            <Col xs={24} md={14}>
              <Form.Item
                name="unitFull"
                label="Tên đơn vị đầy đủ"
                rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên đơn vị đầy đủ' }]}
              >
                <Input placeholder="Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp" maxLength={200} />
              </Form.Item>
            </Col>
            <Col xs={24} md={10}>
              <Form.Item name="unitShort" label="Tên đơn vị viết tắt">
                <Input placeholder="Phòng CTCT - QLSV - KN" maxLength={80} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="university" label="Tên trường">
                <Input placeholder="Trường Đại học Kỹ thuật - Công nghệ Cần Thơ" maxLength={200} />
              </Form.Item>
            </Col>
            <Col xs={24} md={6}>
              <Form.Item
                name="email"
                label="Email hỗ trợ"
                validateFirst
                rules={[standardEmailRule]}
              >
                <Input placeholder="Nhập email hỗ trợ" maxLength={120} />
              </Form.Item>
            </Col>
            <Col xs={24} md={6}>
              <Form.Item name="phone" label="Số điện thoại hỗ trợ">
                <Input placeholder="Nhập số điện thoại hỗ trợ" maxLength={60} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="address" label="Địa chỉ / Phòng làm việc">
                <Input placeholder="Nhập địa chỉ hoặc phòng làm việc" maxLength={300} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="workingHours" label="Giờ làm việc / tiếp sinh viên">
                <Input placeholder="Nhập khung giờ làm việc" maxLength={200} />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item
                name="studentForgotPasswordNote"
                label="Nội dung hướng dẫn khi sinh viên bấm «Quên mật khẩu?»"
                extra="Hiển thị trong hộp thoại Quên mật khẩu trên màn hình đăng nhập Sinh viên (kèm email & số điện thoại hỗ trợ phía trên)."
              >
                <Input.TextArea rows={2} maxLength={600} showCount />
              </Form.Item>
            </Col>
          </Row>
          <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving}>
            Lưu thông tin liên hệ hỗ trợ
          </Button>
        </Form>
      </Spin>
    </Card>
  );
}

export function SettingsPage() {
  const { user } = useAppSelector((state) => state.auth);
  const canManageSystemSettings =
    user?.role === ROLES.ADMIN || user?.role === ROLES.PHONG_ASSISTANT;

  return (
    <div>
      <PageHeader
        title={canManageSystemSettings ? 'Cài đặt hệ thống' : 'Cài đặt đơn vị'}
        subtitle={
          canManageSystemSettings
            ? 'Cấu hình thông tin liên hệ hỗ trợ, mức học phí STEM hằng năm và theo dõi trạng thái tích hợp'
            : 'Cập nhật mức học phí Vay vốn STEM hằng năm và thông tin liên hệ hỗ trợ hiển thị trên hệ thống'
        }
      />
      <SupportContactConfigCard />
      <StemLoanConfigCard />
      {canManageSystemSettings && (
        <Card className="border border-[var(--app-border)] rounded-xl shadow-none bg-[var(--app-surface)]">
          <OverviewPanel />
        </Card>
      )}
    </div>
  );
}
