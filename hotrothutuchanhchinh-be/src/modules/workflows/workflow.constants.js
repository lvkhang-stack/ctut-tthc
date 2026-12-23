import { ROLES, ROLE_LABELS, USER_SELECTABLE_ROLE_GROUPS } from '../../config/roles.js';

/**
 * Vai trò có thể ký/duyệt trong quy trình Phòng CTCT-QLSV-KN
 * (ẩn các vai trò Khoa, Bộ môn, Giảng viên, Cố vấn học tập khỏi giao diện cấu hình).
 */
export const WORKFLOW_SIGNER_ROLE_VALUES = [
  ROLES.PRINCIPAL,
  ROLES.VICE_PRINCIPAL,
  ROLES.DEPARTMENT_HEAD,
  ROLES.DEPUTY_DEPARTMENT_HEAD,
  ROLES.PHONG_ASSISTANT,
];

/** Vai trò phòng/trung tâm — bước quy trình cần chọn đúng đơn vị (User.department) */
export const WORKFLOW_OFFICE_UNIT_ROLES = new Set([
  ROLES.DEPARTMENT_HEAD,
  ROLES.DEPUTY_DEPARTMENT_HEAD,
  ROLES.CENTER_DIRECTOR,
  ROLES.DEPUTY_CENTER_DIRECTOR,
  ROLES.PHONG_ASSISTANT,
  ROLES.TRUNG_TAM_ASSISTANT,
]);

export const isWorkflowOfficeUnitRole = (role) => WORKFLOW_OFFICE_UNIT_ROLES.has(role);

/** Nhóm đơn vị để lọc danh sách phòng vs trung tâm */
export const officeUnitKindForRole = (role) => {
  if (
    role === ROLES.DEPARTMENT_HEAD ||
    role === ROLES.DEPUTY_DEPARTMENT_HEAD ||
    role === ROLES.PHONG_ASSISTANT
  ) {
    return 'phong';
  }
  if (
    role === ROLES.CENTER_DIRECTOR ||
    role === ROLES.DEPUTY_CENTER_DIRECTOR ||
    role === ROLES.TRUNG_TAM_ASSISTANT
  ) {
    return 'trung_tam';
  }
  return null;
};

const signerSet = new Set(WORKFLOW_SIGNER_ROLE_VALUES);

/**
 * Options (có group) — validation + cấu hình bước quy trình.
 * Không gồm Sinh viên: SV chỉ nộp đơn (ký trên form), không phải bước duyệt.
 * fromRole bước 1 vẫn có thể = student (người nộp).
 */
export const WORKFLOW_APPROVER_ROLES = [
  ...USER_SELECTABLE_ROLE_GROUPS.flatMap((g) =>
    g.roles
      .filter((role) => signerSet.has(role))
      .map((value) => ({
        value,
        label: ROLE_LABELS[value] || value,
        group: g.key,
        groupLabel: g.label,
        requiresUnit: isWorkflowOfficeUnitRole(value),
        unitKind: officeUnitKindForRole(value),
      })),
  ),
];

const CTCT_DEPT_NAME = 'Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp';

export const DEFAULT_WORKFLOW_STEPS = [
  {
    stepOrder: 1,
    stepName: `Chuyên viên phòng — ${CTCT_DEPT_NAME}`,
    fromRole: ROLES.STUDENT,
    role: ROLES.PHONG_ASSISTANT,
    assigneeDepartment: CTCT_DEPT_NAME,
    action: 'review',
    isRequired: true,
    allowSign: false,
    requiresSignature: false,
    signatureMode: null,
    deadlineDays: 1,
  },
  {
    stepOrder: 2,
    stepName: `Trưởng phòng — ${CTCT_DEPT_NAME}`,
    fromRole: ROLES.PHONG_ASSISTANT,
    role: ROLES.DEPARTMENT_HEAD,
    assigneeDepartment: CTCT_DEPT_NAME,
    action: 'sign',
    isRequired: true,
    allowSign: true,
    requiresSignature: true,
    signatureMode: 'initial',
    deadlineDays: 1,
  },
  {
    stepOrder: 3,
    stepName: 'Phó Hiệu trưởng',
    fromRole: ROLES.DEPARTMENT_HEAD,
    role: ROLES.VICE_PRINCIPAL,
    assigneeDepartment: null,
    action: 'sign',
    isRequired: true,
    allowSign: true,
    requiresSignature: true,
    signatureMode: 'official',
    deadlineDays: 2,
  },
];
