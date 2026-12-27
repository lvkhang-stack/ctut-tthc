import { axiosInstance } from '@/services/api/axiosInstance';
import type { ApiResponse } from '@/shared/types/api.types';

export interface DocumentNumberRow {
  _id: string;
  submissionCode: string;
  documentNumber: string;
  seq: number;
  year: number;
  code: string;
  formName: string;
  studentName: string;
  studentCode: string;
  studentClass: string;
  trangThai: string;
  issuedAt: string;
  fileUrl: string;
  verifyToken: string | null;
  verifyUrl: string | null;
  signedByName: string;
  signedByRole: string;
}

export interface DocumentNumberCounterItem {
  _id: string;
  year: number;
  code: string;
  seq: number;
}

export interface DocumentNumbersListResponse {
  items: DocumentNumberRow[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: {
    counters: DocumentNumberCounterItem[];
    years: number[];
    codes: string[];
  };
}

const encodeFileRef = (fileUrl: string): string => {
  const bytes = new TextEncoder().encode(String(fileUrl || ''));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const documentNumbersApi = {
  list: (params?: {
    year?: number;
    code?: string;
    search?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) =>
    axiosInstance.get<ApiResponse<DocumentNumbersListResponse>>('/document-numbers', {
      params,
    }),

  viewPdfBlob: async (fileUrl: string): Promise<Blob> => {
    const res = await axiosInstance.get('/convert-file-and-submit/view-file', {
      params: { ref: encodeFileRef(fileUrl) },
      responseType: 'blob',
    });
    return res.data as Blob;
  },
};
