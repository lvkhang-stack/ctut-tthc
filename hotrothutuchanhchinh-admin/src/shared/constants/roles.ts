export const ROLES = {
  STUDENT: 'student',

  PRINCIPAL: 'principal',
  VICE_PRINCIPAL: 'vice_principal',

  FACULTY_MANAGER: 'faculty_manager',
  DEPUTY_FACULTY_MANAGER: 'deputy_faculty_manager',

  DEPARTMENT_CHAIR: 'department_chair',
  DEPUTY_DEPARTMENT_CHAIR: 'deputy_department_chair',

  DEPARTMENT_HEAD: 'department_head',
  DEPUTY_DEPARTMENT_HEAD: 'deputy_department_head',

  CENTER_DIRECTOR: 'center_director',
  DEPUTY_CENTER_DIRECTOR: 'deputy_center_director',

  /** Trợ lý — theo dõi/nhắc lãnh đạo đơn vị ký, không ký duyệt */
  KHOA_ASSISTANT: 'khoa_assistant',
  PHONG_ASSISTANT: 'phong_assistant',
  TRUNG_TAM_ASSISTANT: 'trung_tam_assistant',

  ACADEMIC_ADVISOR: 'academic_advisor',
  LECTURER: 'lecturer',

  OFFICE_STAFF: 'office_staff',

  /** @deprecated — giữ để hiển thị tài khoản cũ */
  FACULTY_ASSISTANT: 'faculty_assistant',
  /** @deprecated */
  STUDENT_AFFAIRS: 'student_affairs',

  ADMIN: 'admin',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_LABELS: Record<Role, string> = {
  student: 'Sinh viên',
  principal: 'Hiệu trưởng',
  vice_principal: 'Phó Hiệu trưởng',
  faculty_manager: 'Trưởng khoa',
  deputy_faculty_manager: 'Phó Trưởng khoa',
  department_chair: 'Trưởng bộ môn',
  deputy_department_chair: 'Phó Trưởng bộ môn',
  department_head: 'Trưởng phòng',
  deputy_department_head: 'Phó Trưởng phòng',
  center_director: 'Giám đốc Trung tâm',
  deputy_center_director: 'Phó Giám đốc Trung tâm',
  khoa_assistant: 'Chuyên viên khoa',
  phong_assistant: 'Chuyên viên phòng',
  trung_tam_assistant: 'Chuyên viên trung tâm',
  academic_advisor: 'Cố vấn học tập',
  lecturer: 'Giảng viên',
  office_staff: 'Nhân viên',
  faculty_assistant: 'Trưởng bộ môn',
  student_affairs: 'Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp',
  admin: 'Quản trị viên',
};

/** Nhóm vai trò đang áp dụng cho nghiệp vụ Phòng CTCT-QLSV-KN (ẩn Khoa / Bộ môn / Giảng viên) */
export const ROLE_GROUPS = [
  { key: 'ban_giam_hieu', label: 'Ban giám hiệu' },
  { key: 'phong', label: 'Phòng' },
  { key: 'he_thong', label: 'Hệ thống' },
] as const;

/** Vai trò chọn được trên form Người dùng (chỉ BGH, Phòng, Sinh viên, Admin) */
export const USER_SELECTABLE_ROLE_GROUPS: { key: string; label: string; roles: Role[] }[] = [
  {
    key: 'ban_giam_hieu',
    label: 'Ban giám hiệu',
    roles: [ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL],
  },
  {
    key: 'phong',
    label: 'Phòng',
    roles: [ROLES.DEPARTMENT_HEAD, ROLES.DEPUTY_DEPARTMENT_HEAD, ROLES.PHONG_ASSISTANT],
  },
  {
    key: 'he_thong',
    label: 'Hệ thống',
    roles: [ROLES.STUDENT, ROLES.ADMIN],
  },
];

export const USER_SELECTABLE_ROLES: Role[] = USER_SELECTABLE_ROLE_GROUPS.flatMap((g) => g.roles);

/** OptGroup options cho Select Ant Design */
export const USER_ROLE_OPTIONS = USER_SELECTABLE_ROLE_GROUPS.map((g) => ({
  label: g.label,
  options: g.roles.map((role) => ({
    value: role,
    label: ROLE_LABELS[role],
  })),
}));
