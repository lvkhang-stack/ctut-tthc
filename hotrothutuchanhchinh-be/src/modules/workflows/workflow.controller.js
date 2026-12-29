import * as workflowService from './workflow.service.js';
import * as tuitionConfirmationService from './tuitionConfirmation.service.js';

import { successResponse } from '../../shared/utils/apiResponse.js';
import { auditContextFromReq } from '../auditLogs/auditLog.service.js';
import { ValidationError } from '../../shared/errors/AppError.js';

export const getDefaultConfig = async (_req, res) => {
  const workflow = await workflowService.getDefaultWorkflow();
  return successResponse(res, workflow);
};

export const updateDefaultConfig = async (req, res) => {
  const workflow = await workflowService.updateDefaultWorkflow(req.body.steps);
  return successResponse(res, workflow, 'Cập nhật quy trình thành công');
};

export const getApproverRoles = async (_req, res) => {
  return successResponse(res, await workflowService.getApproverRoleOptions());
};

export const listFormConfigs = async (_req, res) => {
  const forms = await workflowService.listFormWorkflowConfigs();
  return successResponse(res, forms);
};

export const getFormConfig = async (req, res) => {
  const config = await workflowService.getFormWorkflowConfig(
    req.params.formType,
    req.params.formId,
  );
  return successResponse(res, config);
};

export const updateFormConfig = async (req, res) => {
  const config = await workflowService.updateFormWorkflowConfig(
    req.params.formType,
    req.params.formId,
    req.body.steps,
  );
  return successResponse(res, config, 'Cập nhật quy trình cho biểu mẫu thành công');
};

export const getFormApprovalSteps = async (req, res) => {
  const steps = await workflowService.listFormApprovalSteps(req.params.formId);
  return successResponse(res, steps);
};

export const getPending = async (req, res) => {
  const tasks = await workflowService.getPendingTasks(req.user);
  return successResponse(res, tasks);
};

export const getProcessed = async (req, res) => {
  const tasks = await workflowService.getProcessedTasks(req.user);
  return successResponse(res, tasks);
};

export const downloadProcessedZip = async (req, res) => {
  const { buffer, fileName, includedCount } = await workflowService.buildProcessedZipArchive(
    req.user,
    req.body || {},
  );
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('X-Download-Filename', fileName);
  res.setHeader('X-Included-Count', String(includedCount));
  return res.send(buffer);
};

export const getAssistantMonitor = async (req, res) => {
  const filter = req.query.filter || 'all';
  const tasks = await workflowService.getAssistantMonitor(req.user, filter);
  return successResponse(res, tasks);
};

export const approve = async (req, res) => {
  const result = await workflowService.approve(
    req.params.fileId,
    req.user,
    req.body,
    auditContextFromReq(req),
  );
  return successResponse(res, result, 'Duyệt hồ sơ thành công');
};

export const bulkProcess = async (req, res) => {
  const result = await workflowService.bulkProcess(
    req.user,
    req.body || {},
    auditContextFromReq(req),
  );
  const msg =
    result.failedCount === 0
      ? `Đã xử lý thành công ${result.successCount} hồ sơ`
      : `Thành công ${result.successCount}/${result.total}, lỗi ${result.failedCount}`;
  return successResponse(res, result, msg);
};

export const reject = async (req, res) => {
  const result = await workflowService.reject(
    req.params.fileId,
    req.user,
    req.body,
    auditContextFromReq(req),
  );
  return successResponse(res, result, 'Từ chối hồ sơ thành công');
};

export const returnToStudent = async (req, res) => {
  const result = await workflowService.returnToStudent(
    req.params.fileId,
    req.user,
    req.body,
    auditContextFromReq(req),
  );
  const message =
    result?.returnTo === 'previous'
      ? 'Trả hồ sơ về bước trước thành công'
      : 'Trả hồ sơ về sinh viên thành công';
  return successResponse(res, result, message);
};

export const getHistory = async (req, res) => {
  const history = await workflowService.getHistory(req.params.fileId, req.user);
  return successResponse(res, history);
};

export const exportTuitionExcel = async (req, res) => {
  const { buffer, fileName, exportedCount } =
    await tuitionConfirmationService.exportTuitionExcelForFinance(req.user, req.body || {});
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('X-Download-Filename', fileName);
  res.setHeader('X-Export-Count', String(exportedCount));
  res.setHeader('Access-Control-Expose-Headers', 'X-Download-Filename, X-Export-Count');
  return res.send(buffer);
};

export const importTuitionExcel = async (req, res) => {
  if (!req.file?.buffer) {
    throw new ValidationError('Vui lòng chọn tệp Excel (.xlsx, .xls hoặc .csv) từ Phòng KH-TC.');
  }
  const result = await tuitionConfirmationService.importTuitionExcelFromFinance(
    req.user,
    req.file.buffer,
    auditContextFromReq(req),
  );
  const message =
    result.errorCount === 0
      ? `Đã cập nhật học phí & tái tạo PDF cho ${result.updatedCount} hồ sơ${
          result.skippedCount > 0 ? ` (bỏ qua ${result.skippedCount} dòng chưa điền)` : ''
        }.`
      : `Đã cập nhật ${result.updatedCount} hồ sơ, bỏ qua ${result.skippedCount}, lỗi ${result.errorCount} dòng.`;
  return successResponse(res, result, message);
};

export const updateSubmissionTuition = async (req, res) => {
  const result = await tuitionConfirmationService.updateSubmissionTuition(req.params.fileId, {
    monthlyFee: req.body?.monthlyFee,
    totalPaidFee: req.body?.totalPaidFee,
    user: req.user,
    source: 'manual',
    auditContext: auditContextFromReq(req),
  });
  return successResponse(res, result, 'Đã cập nhật học phí và tái tạo bản PDF thành công.');
};
