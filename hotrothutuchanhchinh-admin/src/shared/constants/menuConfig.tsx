import type { ReactNode } from 'react';
import {
  DashboardOutlined,
  UserOutlined,
  FileTextOutlined,
  FileExcelOutlined,
  PartitionOutlined,
  CheckCircleOutlined,
  BellOutlined,
  AreaChartOutlined,
  ApartmentOutlined,
  TeamOutlined,
  SafetyOutlined,
  IdcardOutlined,
  SettingOutlined,
  SendOutlined,
  BookOutlined,
} from '@ant-design/icons';
import { ROLES, type Role } from './roles';
import { isAdmin, isAssistant, isStaff, isStudent } from './roleGroups';

export type SidebarMenuItem = {
  key: string;
  icon: ReactNode;
  label: string;
};

/** Tạm khóa mục «Nhập đơn từ Excel». Đổi thành true để mở lại. */
export const BULK_FORM_IMPORT_ENABLED = false;

const bulkImportMenuItem: SidebarMenuItem = {
  key: '/forms/bulk-import',
  icon: <FileExcelOutlined />,
  label: 'Nhập hồ sơ từ Excel',
};

const pendingLabel = (role?: string) => {
  if (isAdmin(role)) return 'Quản lý quy trình';
  return 'Hồ sơ chờ ký';
};

const portalSubtitle = (role?: string) => {
  if (isAdmin(role)) return 'Quản trị hệ thống';
  if (isStudent(role)) return 'Cổng sinh viên';
  if (isAssistant(role)) return 'Chuyên viên xử lý';
  return 'Cổng cán bộ & lãnh đạo';
};

export const getPortalSubtitle = portalSubtitle;

/** [ADMIN-PORTAL] Sidebar — sinh viên dùng repo hotrothutuchanhchinh-fe, không dùng portal này */
const STEM_SETTINGS_ROLES = new Set<string>([
  ROLES.ADMIN,
  ROLES.DEPARTMENT_HEAD,
  ROLES.DEPUTY_DEPARTMENT_HEAD,
  ROLES.STUDENT_AFFAIRS,
  ROLES.PHONG_ASSISTANT,
  ROLES.OFFICE_STAFF,
]);

/** Phương án 1: Chỉ Chuyên viên phòng + Admin được cấp đơn đồng loạt (Lãnh đạo chỉ ký duyệt) */
const BULK_ISSUE_ROLES = new Set<string>([
  ROLES.ADMIN,
  ROLES.PHONG_ASSISTANT,
  ROLES.STUDENT_AFFAIRS,
  ROLES.OFFICE_STAFF,
]);

const bulkIssueMenuItem: SidebarMenuItem = {
  key: '/forms/bulk-issue',
  icon: <SendOutlined />,
  label: 'Cấp hồ sơ đồng loạt',
};

const documentNumbersMenuItem: SidebarMenuItem = {
  key: '/document-numbers',
  icon: <BookOutlined />,
  label: 'Sổ số văn bản',
};

export function getSidebarMenuItems(role?: Role | string): SidebarMenuItem[] {
  const r = role as Role | undefined;

  if (isAdmin(r)) {
    return [
      { key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan' },
      { key: '/users', icon: <UserOutlined />, label: 'Quản lý người dùng' },
      { key: '/organization/don-vi', icon: <ApartmentOutlined />, label: 'Đơn vị' },
      { key: '/organization/lop-sinh-vien', icon: <TeamOutlined />, label: 'Lớp & Sinh viên' },
      { key: '/organization/quyen', icon: <SafetyOutlined />, label: 'Quản lý quyền' },
      { key: '/forms', icon: <FileTextOutlined />, label: 'Mẫu Word gốc' },
      bulkIssueMenuItem,
      ...(BULK_FORM_IMPORT_ENABLED ? [bulkImportMenuItem] : []),
      { key: '/workflows/pending', icon: <PartitionOutlined />, label: pendingLabel(r) },
      documentNumbersMenuItem,
      { key: '/notifications', icon: <BellOutlined />, label: 'Thông báo' },
      { key: '/reports', icon: <AreaChartOutlined />, label: 'Báo cáo & Thống kê' },
      { key: '/settings', icon: <SettingOutlined />, label: 'Cài đặt hệ thống' },
    ];
  }

  if (isStudent(r)) {
    return [{ key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan' }];
  }

  if (isAssistant(r)) {
    return [
      { key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan' },
      ...(r && BULK_ISSUE_ROLES.has(r) ? [bulkIssueMenuItem] : []),
      ...(r === ROLES.PHONG_ASSISTANT
        ? [
            { key: '/organization/lop-sinh-vien', icon: <TeamOutlined />, label: 'Lớp & Sinh viên' },
            { key: '/workflows/pending', icon: <PartitionOutlined />, label: 'Hồ sơ chờ kiểm tra' },
            { key: '/workflows/processed', icon: <CheckCircleOutlined />, label: 'Hồ sơ đã duyệt' },
            documentNumbersMenuItem,
            { key: '/settings', icon: <SettingOutlined />, label: 'Cài đặt hệ thống' },
          ]
        : []),
      {
        key: '/workflows/assistant-monitor',
        icon: <PartitionOutlined />,
        label: 'Theo dõi hồ sơ đơn vị',
      },
      { key: '/reports/assistant', icon: <AreaChartOutlined />, label: 'Thống kê đơn vị' },
      { key: '/notifications', icon: <BellOutlined />, label: 'Thông báo' },
      { key: '/account', icon: <IdcardOutlined />, label: 'Tài khoản' },
    ];
  }

  if (isStaff(r)) {
    return [
      { key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan' },
      ...(r && BULK_ISSUE_ROLES.has(r) ? [bulkIssueMenuItem] : []),
      ...(BULK_FORM_IMPORT_ENABLED ? [bulkImportMenuItem] : []),
      { key: '/workflows/pending', icon: <PartitionOutlined />, label: pendingLabel(r) },
      { key: '/workflows/processed', icon: <CheckCircleOutlined />, label: 'Hồ sơ đã ký / đã xử lý' },
      documentNumbersMenuItem,
      ...(r && STEM_SETTINGS_ROLES.has(r)
        ? [{ key: '/settings', icon: <SettingOutlined />, label: 'Cài đặt đơn vị' }]
        : []),
      { key: '/notifications', icon: <BellOutlined />, label: 'Thông báo' },
      { key: '/account', icon: <IdcardOutlined />, label: 'Tài khoản & chữ ký số' },
    ];
  }

  return [{ key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan' }];
}

/** Route chỉ admin */
export const ADMIN_ONLY_PATHS = [
  '/users',
  '/forms',
  '/organization/don-vi',
  '/organization/khoa-bo-mon',
  '/organization/phong-ban',
  '/organization/lop-sinh-vien',
  '/organization/giang-vien',
  '/organization/quyen',
];

/** Route chỉ cán bộ ký/duyệt (không gồm sinh viên / trợ lý) */
export const STAFF_ONLY_PATHS = ['/workflows/pending', '/workflows/processed'];

/** Route chỉ trợ lý theo dõi */
export const ASSISTANT_ONLY_PATHS = ['/workflows/assistant-monitor', '/reports/assistant'];

export function canAccessPath(path: string, role?: string): boolean {
  if (!role) return path === '/dashboard';

  // Cấp đơn đồng loạt theo danh sách sinh viên (NVQS đầu khóa...)
  if (path.startsWith('/forms/bulk-issue')) {
    return BULK_ISSUE_ROLES.has(role);
  }

  // Nhập đơn Excel: admin + cán bộ (không gồm trợ lý / sinh viên)
  if (path.startsWith('/forms/bulk-import')) {
    if (!BULK_FORM_IMPORT_ENABLED) return false;
    if (isAssistant(role) || isStudent(role)) return false;
    return isAdmin(role) || isStaff(role);
  }

  // Lớp & Sinh viên: Admin + Chuyên viên phòng (Phương án A)
  if (path.startsWith('/organization/lop-sinh-vien')) {
    return role === ROLES.ADMIN || role === ROLES.PHONG_ASSISTANT;
  }

  if (ADMIN_ONLY_PATHS.some((p) => path.startsWith(p))) {
    return role === ROLES.ADMIN;
  }

  if (ASSISTANT_ONLY_PATHS.some((p) => path.startsWith(p))) {
    return isAssistant(role);
  }

  if (
    (path.startsWith('/workflows/pending') || path.startsWith('/workflows/processed')) &&
    role === ROLES.PHONG_ASSISTANT
  ) {
    return true;
  }

  if (path.startsWith('/document-numbers')) {
    return !isStudent(role);
  }

  if (STAFF_ONLY_PATHS.some((p) => path.startsWith(p))) {
    if (isAssistant(role)) return false;
    return isStaff(role) || role === ROLES.ADMIN;
  }

  if (path.startsWith('/settings')) {
    return STEM_SETTINGS_ROLES.has(role);
  }

  if (path.startsWith('/account')) {
    return true;
  }

  if (path === '/reports' || path.startsWith('/reports/')) {
    if (path.startsWith('/reports/assistant')) return isAssistant(role);
    return role === ROLES.ADMIN;
  }

  if (path.startsWith('/forms')) {
    return role === ROLES.ADMIN;
  }

  if (isStudent(role)) {
    return path === '/dashboard' || path.startsWith('/auth');
  }

  return true;
}
