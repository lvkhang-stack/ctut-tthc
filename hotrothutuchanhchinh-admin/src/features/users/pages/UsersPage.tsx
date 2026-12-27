import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { UserTable } from '../components/UserTable';
import { UserFormModal } from '../components/UserFormModal';
import { Input, Button, Select, message, Modal, Descriptions, Badge, Tag, Avatar } from 'antd';
import { 
  UserAddOutlined, 
  SearchOutlined, 
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  CalendarOutlined
} from '@ant-design/icons';
import { ROLE_LABELS, USER_ROLE_OPTIONS, type Role } from '@/shared/constants/roles';
import { useAppSelector } from '@/store/hooks';
import type { UserListItem } from '../types/users.types';
import { usersApi } from '../services/usersApi';
import { getErrorMessage } from '@/shared/utils/errorHandler';

const DEFAULT_PASSWORD = 'Pmtthc@123';
const PRIMARY_ADMIN_EMAIL = 'admintthc@ctuet.edu.vn';

const isPrimaryAdminAccount = (email?: string) =>
  String(email || '').trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;

const getRoleTagColor = (role: Role) => {
  switch (role) {
    case 'admin': return 'red';
    case 'principal': return 'gold';
    case 'vice_principal': return 'orange';
    case 'department_head': return 'magenta';
    case 'deputy_department_head': return 'pink';
    case 'center_director': return 'magenta';
    case 'deputy_center_director': return 'pink';
    case 'office_staff': return 'default';
    case 'faculty_manager': return 'blue';
    case 'deputy_faculty_manager': return 'geekblue';
    case 'department_chair':
    case 'faculty_assistant': return 'blue';
    case 'deputy_department_chair': return 'cyan';
    case 'academic_advisor': return 'green';
    case 'lecturer': return 'blue';
    case 'student_affairs': return 'orange';
    case 'student': return 'success';
    default: return 'default';
  }
};

export function UsersPage() {
  const [searchParams] = useSearchParams();
  const currentUserId = useAppSelector((state) => state.auth.user?._id);
  const [users, setUsers] = useState<UserListItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  
  const [searchQuery, setSearchQuery] = useState<string>(() => searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState<string>(() => searchParams.get('search') || '');
  const [selectedRole, setSelectedRole] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  const [formModalOpen, setFormModalOpen] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<UserListItem | null>(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState<boolean>(false);
  const [viewingUser, setViewingUser] = useState<UserListItem | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 400);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const fromUrl = searchParams.get('search') || '';
    setSearchQuery((prev) => (prev === fromUrl ? prev : fromUrl));
    setDebouncedSearch((prev) => (prev === fromUrl ? prev : fromUrl));
  }, [searchParams]);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { limit: 200 };
      if (debouncedSearch) params.search = debouncedSearch;
      if (selectedRole !== 'all') params.role = selectedRole;
      if (selectedStatus !== 'all') params.isActive = selectedStatus === 'active';

      const response = await usersApi.getAll(params);
      setUsers(response.data.data);
    } catch (error) {
      message.error(getErrorMessage(error) || 'Không thể tải danh sách người dùng từ máy chủ.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, selectedRole, selectedStatus]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleAddUserClick = () => {
    setEditingUser(null);
    setFormModalOpen(true);
  };

  const handleEditUserClick = (user: UserListItem) => {
    setEditingUser(user);
    setFormModalOpen(true);
  };

  const handleViewDetailsClick = (user: UserListItem) => {
    setViewingUser(user);
    setDetailsModalOpen(true);
  };


  const handleSaveUser = async (values: any) => {
    setSubmitting(true);
    try {
      if (editingUser) {
        await usersApi.update(editingUser._id, values);
        message.success(`Đã cập nhật thông tin tài khoản ${values.fullName} thành công.`);
      } else {
        await usersApi.create({ ...values, password: DEFAULT_PASSWORD });
        message.success(`Đã tạo tài khoản mới cho ${values.fullName}. Mật khẩu mặc định: ${DEFAULT_PASSWORD}`);
      }
      setFormModalOpen(false);
      setEditingUser(null);
      fetchUsers();
    } catch (error) {
      message.error(getErrorMessage(error) || 'Lỗi khi lưu thông tin người dùng.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (user: UserListItem) => {
    if (isPrimaryAdminAccount(user.email)) {
      message.warning(`Không thể khóa tài khoản quản trị gốc (${PRIMARY_ADMIN_EMAIL}).`);
      return;
    }
    if (currentUserId && user._id === currentUserId) {
      message.warning('Không thể tự khóa tài khoản đang đăng nhập.');
      return;
    }

    try {
      const nextStatus = !user.isActive;
      await usersApi.toggleStatus(user._id, nextStatus);
      if (!nextStatus) {
        message.warning(`Tài khoản ${user.fullName} đã bị khóa tạm thời.`);
      } else {
        message.success(`Tài khoản ${user.fullName} đã được kích hoạt trở lại.`);
      }
      await fetchUsers();
    } catch (error) {
      message.error(getErrorMessage(error) || 'Lỗi khi cập nhật trạng thái hoạt động.');
    }
  };

  const handleDeleteUser = (user: UserListItem) => {
    if (isPrimaryAdminAccount(user.email)) {
      message.warning(`Không thể xóa tài khoản quản trị gốc (${PRIMARY_ADMIN_EMAIL}).`);
      return;
    }
    if (currentUserId && user._id === currentUserId) {
      message.warning('Không thể tự xóa tài khoản đang đăng nhập.');
      return;
    }
    Modal.confirm({
      title: 'Xác nhận xóa tài khoản',
      icon: <ExclamationCircleOutlined className="text-rose-500" />,
      content: (
        <div className="space-y-2 text-sm">
          <p className="mb-0">
            Bạn có chắc muốn xóa vĩnh viễn tài khoản <strong>{user.fullName}</strong> (
            <span className="font-mono text-xs">{user.email}</span>)?
          </p>
          <p className="mb-0 text-xs text-[var(--app-text-muted)]">
            Chỉ áp dụng cho tài khoản tạo nhầm hoặc chưa phát sinh lịch sử nộp, duyệt, ký số hồ sơ.
            Nếu tài khoản đã có hồ sơ, hãy dùng chức năng <strong>Khóa tài khoản</strong>.
          </p>
        </div>
      ),
      okText: 'Xóa vĩnh viễn',
      cancelText: 'Hủy bỏ',
      okButtonProps: { danger: true },
      async onOk() {
        try {
          await usersApi.delete(user._id);
          message.success(`Đã xóa tài khoản ${user.fullName} thành công.`);
          await fetchUsers();
        } catch (error) {
          message.error(getErrorMessage(error) || 'Không thể xóa tài khoản.');
        }
      },
    });
  };

  const handleResetPassword = (user: UserListItem) => {
    Modal.confirm({
      title: 'Xác nhận đặt lại mật khẩu',
      icon: <CheckCircleOutlined className="text-[var(--app-accent)]" />,
      content: `Mật khẩu đăng nhập của tài khoản ${user.fullName} sẽ được thiết lập về giá trị mặc định (${DEFAULT_PASSWORD}). Xác nhận tiếp tục?`,
      okText: 'Xác nhận đặt lại',
      cancelText: 'Hủy bỏ',
      okButtonProps: { className: 'bg-[var(--app-accent)] font-semibold' },
      async onOk() {
        try {
          await usersApi.update(user._id, { password: DEFAULT_PASSWORD });
          message.success(`Đã khôi phục mật khẩu mặc định cho tài khoản ${user.fullName} thành công.`);
        } catch (error) {
          message.error(getErrorMessage(error) || 'Lỗi đặt lại mật khẩu.');
        }
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <PageHeader 
          title="Quản lý người dùng" 
          subtitle="Danh sách tài khoản và phân quyền lãnh đạo, cán bộ phòng và sinh viên" 
        />
        <Button
          type="primary"
          icon={<UserAddOutlined />}
          onClick={handleAddUserClick}
          className="h-10 rounded-lg font-semibold bg-[var(--app-accent)] border-none hover:bg-[var(--app-accent-hover)] transition-colors"
        >
          Thêm người dùng mới
        </Button>
      </div>

      <div className="p-4 bg-[var(--app-surface)] rounded-xl border border-[var(--app-border)] flex flex-col md:flex-row items-center justify-between gap-4 transition-colors">
        <div className="w-full md:w-80">
          <Input
            prefix={<SearchOutlined className="text-[var(--app-text-muted)] mr-2" />}
            placeholder="Tìm theo họ tên, email, MSSV, đơn vị..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            allowClear
            className="h-10 rounded-lg border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text)]"
          />
        </div>

        <div className="w-full md:w-auto flex flex-wrap items-center justify-start md:justify-end gap-2">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-xs text-[var(--app-text-muted)] font-semibold hidden sm:inline shrink-0">Vai trò:</span>
            <Select
              value={selectedRole}
              onChange={(val) => setSelectedRole(val)}
              className="w-full sm:w-56 h-10"
              options={[
                { value: 'all', label: 'Tất cả vai trò' },
                ...USER_ROLE_OPTIONS,
              ]}
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-xs text-[var(--app-text-muted)] font-semibold hidden sm:inline shrink-0">Trạng thái:</span>
            <Select
              value={selectedStatus}
              onChange={(val) => setSelectedStatus(val)}
              className="w-full sm:w-36 h-10"
              options={[
                { value: 'all', label: 'Tất cả trạng thái' },
                { value: 'active', label: 'Hoạt động' },
                { value: 'inactive', label: 'Đang khóa' }
              ]}
            />
          </div>
        </div>
      </div>

      <UserTable
        users={users}
        loading={loading}
        currentUserId={currentUserId}
        onEdit={handleEditUserClick}
        onViewDetails={handleViewDetailsClick}
        onToggleStatus={handleToggleStatus}
        onResetPassword={handleResetPassword}
        onDelete={handleDeleteUser}
      />

      <UserFormModal
        open={formModalOpen}
        onCancel={() => setFormModalOpen(false)}
        onSave={handleSaveUser}
        editingUser={editingUser}
        currentUserId={currentUserId}
        submitting={submitting}
      />

      <Modal
        open={detailsModalOpen}
        title={
          <span className="text-base font-semibold text-[var(--app-text)]">
            Hồ sơ người dùng chi tiết
          </span>
        }
        footer={[
          <Button
            key="close"
            type="primary"
            onClick={() => setDetailsModalOpen(false)}
            className="bg-[var(--app-accent)] font-semibold"
          >
            Đóng cửa sổ
          </Button>
        ]}
        onCancel={() => setDetailsModalOpen(false)}
        width={600}
        destroyOnClose
      >
        {viewingUser && (
          <div className="pt-4 space-y-6">
            <div className="flex items-center gap-4 bg-[var(--app-bg)] p-4 rounded-xl border border-[var(--app-border)]">
              <Avatar 
                size={56} 
                className="bg-[var(--app-accent)] text-white font-semibold text-xl shrink-0"
              >
                {viewingUser.fullName.charAt(0).toUpperCase()}
              </Avatar>
              <div className="space-y-1 min-w-0 flex-1">
                <h4 className="text-base font-semibold text-[var(--app-text)] app-break-words">{viewingUser.fullName}</h4>
                <div className="flex flex-wrap items-center gap-2">
                  <Tag color={getRoleTagColor(viewingUser.role)} className="rounded-md px-2 py-0.5 border-none font-semibold text-[10px]">
                    {ROLE_LABELS[viewingUser.role]}
                  </Tag>
                  <Badge 
                    status={viewingUser.isActive ? 'success' : 'error'} 
                    text={
                      <span className={`text-xs font-semibold ${viewingUser.isActive ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {viewingUser.isActive ? 'Tài khoản hoạt động' : 'Tài khoản đã khóa'}
                      </span>
                    } 
                  />
                </div>
              </div>
            </div>

            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Mã định danh ID</span>}>
                <span className="font-mono text-xs text-[var(--app-text)]">{viewingUser._id}</span>
              </Descriptions.Item>
              <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Họ và tên</span>}>
                <span className="text-xs font-semibold text-[var(--app-text)]">{viewingUser.fullName}</span>
              </Descriptions.Item>
              <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Địa chỉ Email</span>}>
                <span className="font-mono text-xs text-[var(--app-text)]">{viewingUser.email}</span>
              </Descriptions.Item>
              {viewingUser.studentId && (
                <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Mã sinh viên</span>}>
                  <span className="text-xs font-semibold text-[var(--app-text)]">{viewingUser.studentId}</span>
                </Descriptions.Item>
              )}
              <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Vai trò hệ thống</span>}>
                <span className="text-xs font-semibold text-[var(--app-text)]">{ROLE_LABELS[viewingUser.role]}</span>
              </Descriptions.Item>
              <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Đơn vị / Khoa</span>}>
                <span className="text-xs font-medium text-[var(--app-text)]">
                  {viewingUser.department || viewingUser.faculty || '—'}
                </span>
              </Descriptions.Item>
              {viewingUser.phone && (
                <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Số điện thoại</span>}>
                  <span className="text-xs font-semibold text-[var(--app-text)]">{viewingUser.phone}</span>
                </Descriptions.Item>
              )}
              <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Ngày khởi tạo</span>}>
                <span className="text-xs font-semibold text-[var(--app-text)] flex items-center">
                  <CalendarOutlined className="mr-1.5 text-[var(--app-text-muted)]" />
                  {new Date(viewingUser.createdAt).toLocaleString('vi-VN')}
                </span>
              </Descriptions.Item>
              {viewingUser.lastLoginAt && (
                <Descriptions.Item label={<span className="font-semibold text-[var(--app-text-muted)] text-xs">Đăng nhập gần nhất</span>}>
                  <span className="text-xs font-semibold text-[var(--app-text)]">
                    {new Date(viewingUser.lastLoginAt).toLocaleString('vi-VN')}
                  </span>
                </Descriptions.Item>
              )}
            </Descriptions>
          </div>
        )}
      </Modal>
    </div>
  );
}
