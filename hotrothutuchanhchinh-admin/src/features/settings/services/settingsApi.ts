import { axiosInstance } from '@/services/api/axiosInstance';
import { API_ENDPOINTS } from '@/shared/constants/apiEndpoints';
import type { ApiResponse } from '@/shared/types/api.types';

export interface SystemOverview {
  system: {
    status: string;
    version: string;
    nodeEnv: string;
    serverTime: string;
    allowMockSignatures?: boolean;
  };
  database: {
    connected: boolean;
    readyState: number;
    host: string;
    label: string;
  };
  portals: {
    adminPortalUrl: string;
    studentPortalUrl: string;
    clientUrls: string[];
  };
  integrations: {
    email: {
      configured: boolean;
      provider: 'brevo' | 'smtp' | 'none' | string;
      from: string;
      label: string;
    };
    google: {
      configured: boolean;
      label: string;
    };
    cloudinary: {
      configured: boolean;
      cloudName: string;
      label: string;
    };
    ca: {
      configured: boolean;
      mode: 'live' | 'mock' | 'disabled' | string;
      apiBase?: string;
      label: string;
    };
    libreOffice?: {
      available: boolean;
      command?: string;
      label: string;
    };
  };
  readiness?: {
    errors: string[];
    warnings: string[];
  };
  upload: {
    maxFileSize: number;
    maxFileSizeMb: number;
  };
}

export interface StemLoanConfig {
  academicYear: string;
  currentAcademicYear?: string;
  needsAnnualUpdate?: boolean;
  defaultTuitionPerMonth: number;
  allowStudentEditTuition: boolean;
  note: string;
  updatedAt: string | null;
  updatedBy?: { fullName: string; email: string } | null;
}

export interface SupportContactPayload {
  unitFull: string;
  unitShort: string;
  university: string;
  email: string;
  phone: string;
  address: string;
  workingHours: string;
  studentForgotPasswordNote: string;
}

export interface SupportContactConfig extends SupportContactPayload {
  updatedAt: string | null;
  updatedBy?: { fullName: string } | null;
}

export const DEFAULT_SUPPORT_CONTACT: SupportContactPayload = {
  unitFull: 'Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp',
  unitShort: 'Phòng CTCT - QLSV - KN',
  university: 'Trường Đại học Kỹ thuật - Công nghệ Cần Thơ',
  email: 'ctct-qlsv@ctuet.edu.vn',
  phone: '(0292) 389 8167',
  address: '256 Nguyễn Văn Cừ, P. An Hòa, Q. Ninh Kiều, TP. Cần Thơ',
  workingHours: 'Thứ 2 - Thứ 6 (Sáng: 07:00 - 11:30 | Chiều: 13:30 - 17:00)',
  studentForgotPasswordNote:
    'Sinh viên ưu tiên chọn "Đăng nhập bằng Google" bằng tài khoản @student.ctuet.edu.vn đã được trường cấp. Trường hợp cần hỗ trợ cấp lại mật khẩu, vui lòng liên hệ trực tiếp Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp.',
};

export const settingsApi = {
  getOverview: () =>
    axiosInstance.get<ApiResponse<SystemOverview>>(API_ENDPOINTS.SETTINGS.OVERVIEW),
  getStemLoanConfig: () =>
    axiosInstance.get<ApiResponse<StemLoanConfig>>(API_ENDPOINTS.SETTINGS.STEM_LOAN),
  updateStemLoanConfig: (payload: {
    academicYear: string;
    defaultTuitionPerMonth: number;
    allowStudentEditTuition: boolean;
    note?: string;
  }) =>
    axiosInstance.put<ApiResponse<StemLoanConfig>>(API_ENDPOINTS.SETTINGS.STEM_LOAN, payload),
  getSupportContactConfig: () =>
    axiosInstance.get<ApiResponse<SupportContactConfig>>(API_ENDPOINTS.SETTINGS.SUPPORT_CONTACT),
  updateSupportContactConfig: (payload: SupportContactPayload) =>
    axiosInstance.put<ApiResponse<SupportContactConfig>>(
      API_ENDPOINTS.SETTINGS.SUPPORT_CONTACT,
      payload,
    ),
};
