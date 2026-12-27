import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Dropdown, Form, Input, Modal, Select, Tag, Tooltip, message } from 'antd';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  LinkOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { ResponsiveTable } from '@/shared/components/ui/ResponsiveTable';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { getApiErrorMessage } from '@/shared/utils/getApiErrorMessage';
import { organizationApi } from '../services/organizationApi';
import { ActivityStatusTag } from '../components/ActivityStatusTag';
import type { PhongBan } from '../types/organization.types';

const kindLabel = (kind?: string) => (kind === 'trung_tam' ? 'Trung tâm' : 'Phòng chức năng');

interface PhongBanPanelProps {
  /** Nếu truyền 'phong' hoặc 'trung_tam' thì cố định loại đơn vị (dùng trong tab của trang Đơn vị) */
  fixedKind?: 'phong' | 'trung_tam';
  onCountChange?: (counts: { phong: number; trungTam: number }) => void;
}

export function PhongBanPanel({ fixedKind, onCountChange }: PhongBanPanelProps) {
  const [units, setUnits] = useState<PhongBan[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<string>(fixedKind || 'all');
  const [modal, setModal] = useState<{ open: boolean; editing?: PhongBan }>({ open: false });
  const [detail, setDetail] = useState<PhongBan | null>(null);
  const [form] = Form.useForm();

  useEffect(() => {
    if (fixedKind) setKindFilter(fixedKind);
  }, [fixedKind]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await organizationApi.phongBans.all({ isActive: 'all' });
      const data = res.data.data || [];
      setUnits(data);
      if (onCountChange) {
        onCountChange({
          phong: data.filter((u) => u.kind === 'phong' && u.isActive !== false).length,
          trungTam: data.filter((u) => u.kind === 'trung_tam' && u.isActive !== false).length,
        });
      }
    } catch (err) {
      message.error(getApiErrorMessage(err, 'Không tải được danh mục đơn vị'));
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const effectiveKind = fixedKind || kindFilter;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((item) => {
      if (effectiveKind !== 'all' && item.kind !== effectiveKind) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.code.toLowerCase().includes(q);
    });
  }, [units, search, effectiveKind]);

  const openCreate = () => {
    form.resetFields();
    form.setFieldsValue({ kind: fixedKind || 'phong' });
    setModal({ open: true });
  };

  const openEdit = (row: PhongBan) => {
    form.setFieldsValue({
      name: row.name,
      kind: row.kind,
      description: row.description || '',
    });
    setModal({ open: true, editing: row });
  };

  const save = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        name: String(values.name || '').trim(),
        kind: fixedKind || values.kind,
        description: String(values.description || '').trim(),
      };
      if (modal.editing) {
        await organizationApi.phongBans.update(modal.editing._id, payload);
        message.success('Cập nhật đơn vị thành công');
      } else {
        await organizationApi.phongBans.create(payload);
        message.success('Thêm đơn vị thành công');
      }
      setModal({ open: false });
      await load();
    } catch (err) {
      if ((err as { errorFields?: unknown }).errorFields) return;
      message.error(getApiErrorMessage(err, 'Không thể lưu đơn vị'));
    }
  };

  const toggleActive = (row: PhongBan) => {
    const isOn = row.isActive !== false;
    Modal.confirm({
      title: isOn ? 'Ngừng hoạt động đơn vị?' : 'Kích hoạt lại đơn vị?',
      content: isOn
        ? 'Chỉ ngừng được khi không còn tài khoản đang hoạt động và không còn bước quy trình dùng đơn vị này.'
        : 'Đơn vị sẽ trở lại trạng thái đang hoạt động và chọn được khi gán vai trò.',
      okText: isOn ? 'Ngừng hoạt động' : 'Kích hoạt lại',
      okButtonProps: isOn ? { danger: true } : undefined,
      onOk: async () => {
        try {
          if (isOn) await organizationApi.phongBans.remove(row._id);
          else await organizationApi.phongBans.update(row._id, { isActive: true });
          message.success(isOn ? 'Đã chuyển sang ngừng hoạt động' : 'Đã kích hoạt lại');
          await load();
        } catch (err) {
          message.error(getApiErrorMessage(err, 'Không thể cập nhật trạng thái đơn vị'));
          throw err;
        }
      },
    });
  };

  const addButtonLabel =
    fixedKind === 'trung_tam'
      ? 'Thêm trung tâm'
      : fixedKind === 'phong'
        ? 'Thêm phòng chức năng'
        : 'Thêm đơn vị';

  return (
    <>
      <Card className="border border-[var(--app-border)] shadow-none rounded-xl">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {!fixedKind && (
            <Select
              value={kindFilter}
              onChange={setKindFilter}
              className="w-full sm:w-[180px]"
              options={[
                { value: 'all', label: 'Tất cả loại' },
                { value: 'phong', label: 'Phòng chức năng' },
                { value: 'trung_tam', label: 'Trung tâm' },
              ]}
            />
          )}
          <Input
            prefix={<SearchOutlined />}
            placeholder={fixedKind === 'trung_tam' ? 'Tìm trung tâm...' : 'Tìm phòng chức năng...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:w-[260px]"
            allowClear
          />
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate} className="w-full sm:w-auto">
            {addButtonLabel}
          </Button>
        </div>
        <p className="text-xs text-[var(--app-text-muted)] mb-3">
          Tên đơn vị được gắn vào tài khoản cán bộ và các bước phê duyệt quy trình. Khi đổi tên,
          hệ thống tự động đồng bộ các tài khoản và quy trình đang liên kết.
        </p>
        <ResponsiveTable
          rowKey="_id"
          loading={loading}
          dataSource={filtered}
          pagination={false}
          locale={{
            emptyText:
              fixedKind === 'trung_tam'
                ? 'Chưa có trung tâm nào'
                : 'Chưa có phòng chức năng nào',
          }}
          columns={[
            { title: 'Mã', dataIndex: 'code', width: 120 },
            {
              title: fixedKind === 'trung_tam' ? 'Tên trung tâm' : 'Tên đơn vị',
              dataIndex: 'name',
              render: (name: string, row: PhongBan) => {
                const portalUrl =
                  row.website ||
                  (row.description && /^https?:\/\//i.test(row.description) ? row.description : '');
                return (
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-[var(--app-text)]">{name}</span>
                    {portalUrl && (
                      <Tooltip title={portalUrl}>
                        <a
                          href={portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--app-accent)] shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <LinkOutlined />
                        </a>
                      </Tooltip>
                    )}
                  </div>
                );
              },
            },
            ...(!fixedKind
              ? [
                  {
                    title: 'Loại',
                    width: 145,
                    render: (_: unknown, row: PhongBan) => <Tag>{kindLabel(row.kind)}</Tag>,
                  },
                ]
              : []),
            {
              title: 'Nhân sự gán vai trò',
              width: 150,
              align: 'center' as const,
              render: (_: unknown, row: PhongBan) => row.holderCount ?? 0,
            },
            {
              title: 'Bước quy trình',
              width: 130,
              align: 'center' as const,
              render: (_: unknown, row: PhongBan) => row.workflowStepCount ?? 0,
            },
            {
              title: 'Trạng thái',
              width: 145,
              render: (_: unknown, row: PhongBan) => <ActivityStatusTag active={row.isActive} />,
            },
            {
              title: 'Thao tác',
              width: 145,
              render: (_: unknown, row: PhongBan) => (
                <Dropdown.Button
                  size="small"
                  icon={<DownOutlined />}
                  onClick={() => openEdit(row)}
                  menu={{
                    items: [
                      {
                        key: 'holders',
                        label: 'Xem người giữ vai trò',
                        onClick: () => setDetail(row),
                      },
                      row.isActive !== false
                        ? {
                            key: 'deactivate',
                            icon: <DeleteOutlined className="text-red-500" />,
                            danger: true,
                            label: <span className="text-red-500">Ngừng hoạt động</span>,
                            onClick: () => toggleActive(row),
                          }
                        : {
                            key: 'activate',
                            icon: <CheckCircleOutlined className="text-emerald-500" />,
                            label: <span className="text-emerald-600 dark:text-emerald-400">Kích hoạt lại</span>,
                            onClick: () => toggleActive(row),
                          },
                    ],
                  }}
                >
                  <EditOutlined /> Sửa
                </Dropdown.Button>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={modal.open}
        title={
          modal.editing
            ? 'Sửa đơn vị'
            : fixedKind === 'trung_tam'
              ? 'Thêm trung tâm'
              : 'Thêm phòng chức năng'
        }
        onCancel={() => setModal({ open: false })}
        onOk={() => void save()}
        okText={modal.editing ? 'Cập nhật' : 'Thêm mới'}
        destroyOnClose
      >
        <Form form={form} layout="vertical" className="pt-2">
          <Form.Item
            name="name"
            label="Tên đơn vị"
            rules={[{ required: true, message: 'Nhập tên phòng chức năng hoặc trung tâm' }]}
          >
            <Input
              placeholder={
                fixedKind === 'trung_tam'
                  ? 'Ví dụ: Trung tâm Chuyển đổi số'
                  : 'Ví dụ: Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp'
              }
              maxLength={120}
            />
          </Form.Item>
          {!fixedKind && (
            <Form.Item
              name="kind"
              label="Loại"
              rules={[{ required: true, message: 'Chọn loại đơn vị' }]}
            >
              <Select
                options={[
                  { value: 'phong', label: 'Phòng chức năng' },
                  { value: 'trung_tam', label: 'Trung tâm' },
                ]}
              />
            </Form.Item>
          )}
          <Form.Item name="description" label="Mô tả / Cổng thông tin">
            <Input.TextArea rows={2} placeholder="Mô tả ngắn hoặc địa chỉ website đơn vị" maxLength={300} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(detail)}
        title={detail ? `Người giữ vai trò — ${detail.name}` : 'Người giữ vai trò'}
        onCancel={() => setDetail(null)}
        footer={null}
        width={720}
      >
        <ResponsiveTable
          rowKey="_id"
          size="small"
          pagination={false}
          dataSource={detail?.holders || []}
          locale={{ emptyText: 'Chưa có tài khoản gắn đơn vị này' }}
          columns={[
            { title: 'Họ tên', dataIndex: 'fullName' },
            { title: 'Email', dataIndex: 'email' },
            { title: 'Vai trò', render: (_: unknown, row) => row.roleLabel || row.role },
            {
              title: 'Giảng viên',
              render: (_: unknown, row) => (row.linkedLecturer ? 'Kiêm nhiệm' : '—'),
            },
            {
              title: 'Trạng thái',
              render: (_: unknown, row) => <ActivityStatusTag active={row.isActive} />,
            },
          ]}
        />
      </Modal>
    </>
  );
}

export function PhongBanPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản lý Phòng ban"
        subtitle="Danh mục phòng chức năng và trung tâm dùng khi gán vai trò và cấu hình quy trình đơn"
      />
      <PhongBanPanel />
    </div>
  );
}
