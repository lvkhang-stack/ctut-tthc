import { axiosInstance } from '@/services/api/axiosInstance';
import { API_ENDPOINTS } from '@/shared/constants/apiEndpoints';
import type { ApiResponse } from '@/shared/types/api.types';

export interface BulkIssueCommonField {
  placeHolder: string;
  moTa: string;
  defaultValue: string;
}

export interface BulkIssueWorkflowStep {
  stepOrder: number;
  stepName: string;
  role: string;
  requiresSignature: boolean;
}

export interface BulkIssueFormOption {
  _id: string;
  tenDon: string;
  description?: string;
  eligibility?: 'nvqs_before_grad' | 'nvqs_after_grad' | null;
  isNvqs: boolean;
  hasTemplate: boolean;
  hasWorkflow: boolean;
  workflowName?: string;
  stepsCount?: number;
  workflowSteps?: BulkIssueWorkflowStep[];
  editableCommonFields: BulkIssueCommonField[];
}

export interface BulkIssueFiltersData {
  loaiDons: BulkIssueFormOption[];
  khoaHocs: string[];
  khoas: Array<{ _id: string; name: string; code: string }>;
  lops: Array<{ _id: string; name: string; code: string; khoaId?: string; academicYear?: string }>;
  nganhs: string[];
  statuses: string[];
  defaultAcademicYear: string;
  maxBatchSize: number;
  converter?: {
    available: boolean;
    engine: string;
    label: string;
  };
}

export interface BulkIssuePreviewParams {
  loaiDonId: string;
  khoaHoc?: string;
  gender?: 'all' | 'male' | 'female' | 'other';
  khoaId?: string;
  lopId?: string;
  nganh?: string;
  status?: string;
  search?: string;
  skipExisting?: boolean;
  checkNvqsEligibility?: boolean;
  limit?: number;
}

export interface BulkIssueStudentRow {
  _id: string;
  maSV: string;
  fullName: string;
  gender: string;
  genderDisplay: string;
  khoaHoc: string;
  khoaName: string;
  lopName: string;
  nganh: string;
  status: string;
  email: string;
  thoiGianTotNghiep?: string;
  alreadyIssued: boolean;
  existingStatus?: string;
  existingCreatedAt?: string | null;
  eligible: boolean;
  ineligibleReason?: string;
  selectable: boolean;
}

export interface BulkIssuePreviewResult {
  loaiDon: {
    _id: string;
    tenDon: string;
    isNvqs: boolean;
    eligibility?: string | null;
  };
  totalMatched: number;
  loadedCount: number;
  eligibleCount: number;
  skippedExistingCount: number;
  skippedIneligibleCount: number;
  maxBatchSize: number;
  students: BulkIssueStudentRow[];
}

export interface BulkIssueExecutePayload {
  loaiDonId: string;
  studentIds: string[];
  commonFields?: Record<string, string>;
  skipExisting?: boolean;
  checkNvqsEligibility?: boolean;
}

export interface BulkIssueWorkflowRouting {
  autoAdvancedFirstStep: boolean;
  completedStepName: string | null;
  nextStepOrder: number;
  nextStepName: string | null;
  nextStepRole: string | null;
}

export interface BulkIssueExecuteResult {
  loaiDonId: string;
  formName: string;
  batchId?: string | null;
  workflowRouting?: BulkIssueWorkflowRouting | null;
  total: number;
  createdCount: number;
  skippedCount: number;
  failedCount: number;
  pdfGeneratedCount: number;
  created: Array<{
    generatedFileId: string;
    submissionCode: string;
    sinhVienId: string;
    maSV: string;
    fullName: string;
    format: 'pdf' | 'docx';
  }>;
  skipped: Array<{
    sinhVienId: string;
    maSV: string;
    fullName: string;
    reason: string;
  }>;
  failed: Array<{
    sinhVienId: string;
    maSV: string;
    fullName: string;
    message: string;
  }>;
}

export const bulkIssueApi = {
  getFilters: () =>
    axiosInstance.get<ApiResponse<BulkIssueFiltersData>>(
      `${API_ENDPOINTS.IMPORT_FORMS}/bulk-issue/filters`,
    ),

  preview: (params: BulkIssuePreviewParams) =>
    axiosInstance.post<ApiResponse<BulkIssuePreviewResult>>(
      `${API_ENDPOINTS.IMPORT_FORMS}/bulk-issue/preview`,
      params,
      { timeout: 60000 },
    ),

  execute: (payload: BulkIssueExecutePayload) =>
    axiosInstance.post<ApiResponse<BulkIssueExecuteResult>>(
      `${API_ENDPOINTS.IMPORT_FORMS}/bulk-issue/execute`,
      payload,
      { timeout: 300000 },
    ),
};
