import * as settingsService from './settings.service.js';
import { successResponse } from '../../shared/utils/apiResponse.js';

export const getOverview = async (_req, res) => {
  const overview = await settingsService.getOverview();
  return successResponse(res, overview, 'System overview');
};

export const getStemLoanConfig = async (_req, res) => {
  const data = await settingsService.getStemLoanConfig();
  return successResponse(res, data, 'Cấu hình Vay vốn STEM');
};

export const updateStemLoanConfig = async (req, res) => {
  const data = await settingsService.updateStemLoanConfig(req.body, req.user?.id);
  return successResponse(res, data, 'Đã cập nhật mức học phí Vay vốn STEM');
};

export const getSupportContactConfig = async (_req, res) => {
  const data = await settingsService.getSupportContactConfig();
  return successResponse(res, data, 'Thông tin đơn vị & liên hệ hỗ trợ');
};

export const updateSupportContactConfig = async (req, res) => {
  const data = await settingsService.updateSupportContactConfig(req.body, req.user?.id);
  return successResponse(res, data, 'Đã cập nhật thông tin liên hệ hỗ trợ');
};
