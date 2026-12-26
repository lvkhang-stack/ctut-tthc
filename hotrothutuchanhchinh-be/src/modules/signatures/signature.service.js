import crypto from 'crypto';
import Signature from './signature.model.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import User from '../users/user.model.js';
import * as workflowRepository from '../workflows/workflow.repository.js';
import { getCurrentStepDef, getNextStep, resolveStepSignatureMode } from '../workflows/engines/workflowEngine.js';
import { ensureDocumentNumberAndVerifyToken } from '../documentNumbers/documentNumber.service.js';
import {
  isSubmissionInApproverScope,
  userCanHandleWorkflowStep,
} from '../workflows/workflowScope.js';
import {
  demoSimulateSmartCaSign,
  getDemoSmartCaDelayMs,
  isDemoSmartCaUserId,
  listProviders,
  requestBatchSignaturesVnpt,
  requestSignature,
  verifySignatureValue,
} from './caAdapter.js';
import { isVnptSmartCaConfigured } from './vnptSmartCa.client.js';
import { loadSourceBytes, stampAndSaveSignedDocument, officialSignTitleLines } from './pdfStamp.service.js';
import {
  finalizePadesWithCms,
  preparePadesBufferForSigning,
  stampVisualAndEmbedPades,
} from './padesSign.service.js';
import { hasExistingPdfSignature } from './incrementalPades.js';
import { NotFoundError, ForbiddenError, ValidationError } from '../../shared/errors/AppError.js';
import { ROLES } from '../../config/roles.js';
import { writeAuditLog } from '../auditLogs/auditLog.service.js';

const STAFF_SCOPE_SELECT =
  'email fullName role khoaId boMonId lopId giangVienId studentId sinhVienId isActive department signatureImageUrl signatureImagePublicId initialSignatureImageUrl initialSignatureImagePublicId smartCaUserId smartCaCertSerial';

/** JWT chỉ có id/email/role — tải đủ org để kiểm tra cố vấn lớp khi ký */
const loadStaffUser = async (userLike) => {
  const id = userLike?.id || userLike?._id;
  if (!id) return null;
  const staff = await User.findById(id).select(STAFF_SCOPE_SELECT);
  if (!staff || staff.isActive === false) return null;
  return staff;
};

const resolveFileForScopeCheck = async (instance) => {
  let file = instance.generatedFileId;
  if (!file || typeof file !== 'object' || !file.submittedBy || typeof file.submittedBy !== 'object') {
    const fileId = file?._id || file || instance.generatedFileId;
    file = await GeneratedFile.findById(fileId).populate(
      'submittedBy',
      'fullName email role khoaId boMonId lopId giangVienId studentId sinhVienId',
    );
  }
  return file;
};

export const getProviders = () => listProviders();

const resolveInstance = async (fileOrSubmissionId) => {
  let instance = await workflowRepository.findInstanceByGeneratedFile(fileOrSubmissionId);
  if (!instance) {
    instance = await workflowRepository.findInstanceById(fileOrSubmissionId);
  }
  if (!instance) throw new NotFoundError('Không tìm thấy quy trình cho hồ sơ này');
  return instance;
};

const isDataImage = (value) => /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(String(value || ''));

const isAllowedStampUrl = (value) => {
  const s = String(value || '').trim();
  if (!s) return false;
  return (
    isDataImage(s) ||
    /^https?:\/\//i.test(s) ||
    s.startsWith('/api/v1/media/signature-images/')
  );
};

const DEFAULT_INITIAL_PLACEMENT = {
  page: 1,
  xRatio: 0.78,
  yRatio: 0.78,
  widthRatio: 0.14,
  heightRatio: 0.065,
};

const resolveEffectiveSignatureType = (requestedType, workflow, currentStep) => {
  if (requestedType === 'initial' || requestedType === 'official') return requestedType;
  return resolveStepSignatureMode(workflow, currentStep);
};

export const signSubmission = async (fileOrSubmissionId, user, payload = {}) => {
  const {
    provider,
    pin,
    smartCaUsername,
    comment,
    stampImageUrl,
    placement,
    signatureType: requestedSignatureType,
  } = payload;

  if (!provider) {
    throw new ValidationError('Vui lòng chọn phương thức ký');
  }

  const isHandwritten = provider === 'handwritten';

  const instance = await resolveInstance(fileOrSubmissionId);
  if (['cancelled', 'completed', 'rejected'].includes(instance.status)) {
    throw new ForbiddenError(
      instance.status === 'cancelled'
        ? 'Hồ sơ đã được sinh viên hủy, không thể ký tiếp'
        : instance.status === 'completed'
          ? 'Hồ sơ đã hoàn tất, không thể ký tiếp'
          : 'Hồ sơ đã bị từ chối, không thể ký tiếp',
    );
  }

  const workflow = instance.workflowId || (await workflowRepository.findWorkflowById(instance.workflowId));
  if (!workflow) throw new NotFoundError('Không tìm thấy cấu hình quy trình');

  const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);
  if (!currentStep) {
    throw new ValidationError('Không xác định được bước quy trình hiện tại');
  }
  if (currentStep.allowSign === false) {
    throw new ValidationError('Bước này chỉ kiểm tra trên hệ thống, không cho phép ký lên hồ sơ');
  }

  const staff = await loadStaffUser(user);
  if (!staff) {
    throw new ForbiddenError('Không xác định được tài khoản xử lý');
  }

  const file = await resolveFileForScopeCheck(instance);
  if (!file) throw new NotFoundError('Không tìm thấy hồ sơ cần ký');

  if (file.trangThai === 'da_huy') {
    throw new ForbiddenError('Hồ sơ đã được sinh viên hủy, không thể ký tiếp');
  }
  if (file.trangThai === 'da_duyet') {
    throw new ForbiddenError('Hồ sơ đã hoàn tất, không thể ký tiếp');
  }
  if (!(await userCanHandleWorkflowStep(staff, currentStep, file))) {
    throw new ForbiddenError('Tài khoản không có quyền ký bước này trong quy trình');
  }

  if (!(await isSubmissionInApproverScope(staff, file, currentStep))) {
    throw new ForbiddenError('Hồ sơ này không thuộc phạm vi khoa/bộ môn/đơn vị phụ trách');
  }

  const signer = staff;
  const effectiveSmartCaUsername =
    String(smartCaUsername || '').trim() || String(signer.smartCaUserId || '').trim();

  if (provider === 'smartca_vnpt' && !effectiveSmartCaUsername) {
    throw new ValidationError(
      'Chưa tích hợp VNPT SmartCA. Vào Cài đặt tài khoản để gắn CCCD/MST thuê bao, rồi thử ký lại.',
    );
  }

  const effectiveSignatureType = resolveEffectiveSignatureType(
    requestedSignatureType,
    workflow,
    currentStep,
  );
  const isInitialSign = effectiveSignatureType === 'initial';

  let effectiveStamp = '';
  if (isHandwritten) {
    if (isAllowedStampUrl(stampImageUrl)) {
      effectiveStamp = stampImageUrl;
    } else if (isInitialSign && signer.initialSignatureImageUrl) {
      effectiveStamp = signer.initialSignatureImageUrl;
    } else if (signer.signatureImageUrl) {
      effectiveStamp = signer.signatureImageUrl;
    }
    if (!effectiveStamp) {
      throw new ValidationError(
        'Vui lòng vẽ chữ ký tay hoặc dùng ảnh chữ ký đã lưu trong Tài khoản.',
      );
    }
  } else {
    if (isAllowedStampUrl(stampImageUrl)) {
      effectiveStamp = stampImageUrl;
    } else if (isInitialSign && signer.initialSignatureImageUrl) {
      effectiveStamp = signer.initialSignatureImageUrl;
    } else if (signer.signatureImageUrl) {
      effectiveStamp = signer.signatureImageUrl;
    }
    if (!effectiveStamp) {
      throw new ValidationError(
        'Chưa có ảnh chữ ký. Vào Tài khoản & chữ ký số để tải ảnh chữ ký trước khi ký duyệt.',
      );
    }
  }

  const effectivePlacement = placement || (isInitialSign ? DEFAULT_INITIAL_PLACEMENT : undefined);
  const signedAt = new Date();
  const titleLines = officialSignTitleLines(signer.role, currentStep.stepName);

  // Bước ký ban hành cuối cùng (Ban Giám hiệu): tự động cấp số X.Y – Z & mã QR
  // và nhúng trực tiếp vào PDF TRƯỚC khi ký PAdES để bảo toàn 100% tính toàn vẹn chữ ký số.
  const isFinalStep = !getNextStep(workflow, instance, 'approve');
  let verifyBadge = null;
  if (isFinalStep && !isInitialSign) {
    const docNumInfo = await ensureDocumentNumberAndVerifyToken(file, { issuedAt: signedAt });
    verifyBadge = {
      documentNumber: docNumInfo.documentNumber,
      verifyUrl: docNumInfo.verifyUrl,
      issuedAt: docNumInfo.issuedAt,
    };
  }

  // Mã CCCD/MST mô phỏng SmartCA: bỏ qua gọi API VNPT, chờ delay rồi đóng dấu hiển thị như thật
  const isDemoSmartCa =
    !isHandwritten && provider === 'smartca_vnpt' && isDemoSmartCaUserId(effectiveSmartCaUsername);

  // VNPT SmartCA live: đóng ảnh → hash ByteRange → ký CMS → nhúng PAdES vào PDF
  const usePades =
    !isHandwritten && !isDemoSmartCa && provider === 'smartca_vnpt' && isVnptSmartCaConfigured();

  let caResult;
  let stamped;
  let padesMeta = { padesEmbedded: false, signatureFormat: null };

  if (usePades) {
    let capturedCa = null;
    stamped = await stampVisualAndEmbedPades(
      {
        sourceFileUrl: file.duongDanFile,
        stampImageUrl: effectiveStamp,
        signerName: signer.fullName,
        providerLabel: 'VNPT SmartCA',
        signatureKind: 'digital',
        imageOnly: isInitialSign,
        placement: effectivePlacement,
        signedAt,
        titleLines,
        boxTitle: isInitialSign ? '' : titleLines[0] || '',
        verifyBadge,
        contactInfo: signer.email || '',
        location: 'CTUT',
        reason: isInitialSign
          ? `Ky nhay ${file.tenDon || file._id}`
          : `Phe duyet ${file.tenDon || file._id}`,
      },
      async (hashHex) => {
        capturedCa = await requestSignature({
          provider,
          pin,
          smartCaUsername: effectiveSmartCaUsername,
          documentHash: hashHex,
          docId: String(file._id).slice(-12),
          transactionDesc: isInitialSign
            ? `Ky nhay ${file.tenDon || file._id}`
            : `Ky so ${file.tenDon || file._id}`,
          signer: {
            id: String(signer._id),
            fullName: signer.fullName,
            email: signer.email,
            smartCaUserId: signer.smartCaUserId || '',
            smartCaCertSerial: signer.smartCaCertSerial || '',
          },
        });
        return {
          signatureValue: capturedCa.signatureValue,
          signerCertBase64: capturedCa.signerCertBase64,
          meta: {
            transactionId: capturedCa.transactionId,
            pollId: capturedCa.pollId,
            certSerial: capturedCa.certSerial,
            signerCertBase64: capturedCa.signerCertBase64,
            ...(capturedCa.meta || {}),
          },
        };
      },
    );
    caResult = capturedCa;
    if (!caResult) {
      throw new ValidationError('Không nhận được kết quả ký từ VNPT SmartCA');
    }
    padesMeta = {
      padesEmbedded: true,
      signatureFormat: stamped.signatureFormat || 'adbe.pkcs7.detached',
    };
  } else {
    // Ký tay / mock / USB / Viettel: đóng ảnh + lưu metadata (chưa nhúng CMS)
    let sourceBytesHash;
    try {
      const pdfBytes = await loadSourceBytes(file.duongDanFile);
      sourceBytesHash = crypto.createHash('sha256').update(pdfBytes).digest('hex');
    } catch {
      sourceBytesHash = crypto
        .createHash('sha256')
        .update(String(file.duongDanFile))
        .digest('hex');
    }

    caResult = await requestSignature({
      provider,
      pin,
      smartCaUsername: effectiveSmartCaUsername,
      documentHash: sourceBytesHash,
      docId: String(file._id).slice(-12),
      transactionDesc: isInitialSign
        ? `Ky nhay ${file.tenDon || file._id}`
        : `Ky so ${file.tenDon || file._id}`,
      signer: {
        id: String(signer._id),
        fullName: signer.fullName,
        email: signer.email,
        smartCaUserId: signer.smartCaUserId || '',
        smartCaCertSerial: signer.smartCaCertSerial || '',
      },
    });

    stamped = await stampAndSaveSignedDocument({
      sourceFileUrl: file.duongDanFile,
      stampImageUrl: effectiveStamp,
      signerName: signer.fullName,
      providerLabel: caResult.providerLabel,
      certSerial: caResult.certSerial,
      signedAt: caResult.signedAt || signedAt,
      signatureKind: isHandwritten ? 'handwritten' : 'digital',
      imageOnly: isInitialSign,
      placement: effectivePlacement,
      titleLines,
      boxTitle: isHandwritten || isInitialSign ? '' : titleLines[0] || '',
      verifyBadge,
    });
  }

  const signature = await Signature.create({
    generatedFileId: file._id,
    workflowInstanceId: instance._id,
    stepOrder: instance.currentStepOrder,
    signedBy: signer._id,
    provider,
    signatureType: effectiveSignatureType,
    status: 'signed',
    certSerial: caResult.certSerial,
    certSubject: caResult.certSubject,
    documentHash: stamped.documentHash,
    signatureValue: caResult.signatureValue,
    signedFileUrl: stamped.signedFileUrl,
    stampImageUrl: isDataImage(effectiveStamp) ? '' : effectiveStamp,
    comment: comment || '',
    signedAt: caResult.signedAt,
    meta: {
      providerLabel: caResult.providerLabel,
      mode: caResult.mode,
      isMock: caResult.isMock,
      originalFileUrl: file.duongDanFile,
      signatureKind: isHandwritten ? 'handwritten' : 'digital',
      signatureType: effectiveSignatureType,
      transactionId: caResult.transactionId || null,
      pollId: caResult.pollId || null,
      padesEmbedded: padesMeta.padesEmbedded,
      signatureFormat: padesMeta.signatureFormat,
      ...(caResult.meta || {}),
    },
  });

  file.duongDanFile = stamped.signedFileUrl;
  file.fileMimeType = 'application/pdf';
  file.originalFileName = file.originalFileName
    ? file.originalFileName.replace(/\.[^.]+$/, '') + (isHandwritten ? '_hand_signed.pdf' : '_signed.pdf')
    : `${isHandwritten ? 'hand_signed' : 'signed'}_${file._id}.pdf`;
  await file.save();

  if (!payload.skipAudit) {
    const audit = payload.auditContext || {};
    await writeAuditLog({
      userId: signer._id,
      action: isHandwritten ? 'signature.hand_signed' : 'signature.signed',
      entityType: 'GeneratedFile',
      entityId: file._id,
      metadata: {
        stepOrder: instance.currentStepOrder,
        provider,
        signatureId: signature._id,
        isMock: Boolean(caResult.isMock),
      },
      ipAddress: audit.ipAddress,
      userAgent: audit.userAgent,
    });
  }

  return {
    signature,
    signedFileUrl: stamped.signedFileUrl,
    documentHash: stamped.documentHash,
    provider: caResult.provider,
    providerLabel: caResult.providerLabel,
    certSerial: caResult.certSerial,
    isMock: caResult.isMock,
    padesEmbedded: padesMeta.padesEmbedded,
  };
};

const SMARTCA_BATCH_CHUNK_SIZE = 50;

/**
 * Ký số PAdES đồng loạt nhiều hồ sơ bằng VNPT SmartCA trong MỘT giao dịch duy nhất
 * (tối đa 50 hồ sơ/giao dịch → lãnh đạo chỉ cần xác nhận 1 lần trên app VNPT SmartCA).
 */
export const signSubmissionsBatch = async (fileOrSubmissionIds = [], user, payload = {}) => {
  const {
    provider,
    smartCaUsername,
    comment,
    stampImageUrl,
    placement,
    signatureType: requestedSignatureType,
  } = payload;

  if (provider !== 'smartca_vnpt') {
    throw new ValidationError('Ký lô 1 lần xác nhận chỉ áp dụng cho VNPT SmartCA live');
  }

  const staff = await loadStaffUser(user);
  if (!staff) {
    throw new ForbiddenError('Không xác định được tài khoản xử lý');
  }

  const effectiveSmartCaUsername =
    String(smartCaUsername || '').trim() || String(staff.smartCaUserId || '').trim();
  if (!effectiveSmartCaUsername) {
    throw new ValidationError(
      'Chưa tích hợp VNPT SmartCA. Vào Cài đặt tài khoản để gắn CCCD/MST thuê bao, rồi thử ký lại.',
    );
  }

  const isDemoSmartCa = isDemoSmartCaUserId(effectiveSmartCaUsername);
  if (!isVnptSmartCaConfigured() && !isDemoSmartCa) {
    throw new ValidationError('Ký lô 1 lần xác nhận chỉ áp dụng cho VNPT SmartCA live');
  }

  const explicitStamp = isAllowedStampUrl(stampImageUrl) ? stampImageUrl : '';
  const defaultOfficialStamp = explicitStamp || staff.signatureImageUrl || '';
  const defaultInitialStamp =
    explicitStamp || staff.initialSignatureImageUrl || staff.signatureImageUrl || '';
  if (!defaultOfficialStamp && !defaultInitialStamp) {
    throw new ValidationError(
      'Chưa có ảnh chữ ký. Vào Tài khoản & chữ ký số để tải ảnh chữ ký trước khi ký duyệt.',
    );
  }

  const signedAt = new Date();
  const preparedItems = [];
  const failed = [];

  for (let idx = 0; idx < fileOrSubmissionIds.length; idx += 1) {
    const id = String(fileOrSubmissionIds[idx] || '').trim();
    if (!id) continue;

    try {
      const instance = await resolveInstance(id);
      if (['cancelled', 'completed', 'rejected'].includes(instance.status)) {
        throw new ForbiddenError(
          instance.status === 'cancelled'
            ? 'Hồ sơ đã được sinh viên hủy, không thể ký tiếp'
            : instance.status === 'completed'
              ? 'Hồ sơ đã hoàn tất, không thể ký tiếp'
              : 'Hồ sơ đã bị từ chối, không thể ký tiếp',
        );
      }

      const workflow =
        instance.workflowId || (await workflowRepository.findWorkflowById(instance.workflowId));
      if (!workflow) throw new NotFoundError('Không tìm thấy cấu hình quy trình');

      const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);
      if (!currentStep) {
        throw new ValidationError('Không xác định được bước quy trình hiện tại');
      }
      if (currentStep.allowSign === false) {
        throw new ValidationError('Bước này chỉ kiểm tra trên hệ thống, không cho phép ký lên hồ sơ');
      }

      const file = await resolveFileForScopeCheck(instance);
      if (!file) throw new NotFoundError('Không tìm thấy hồ sơ cần ký');

      if (file.trangThai === 'da_huy') {
        throw new ForbiddenError('Hồ sơ đã được sinh viên hủy, không thể ký tiếp');
      }
      if (file.trangThai === 'da_duyet') {
        throw new ForbiddenError('Hồ sơ đã hoàn tất, không thể ký tiếp');
      }
      if (!(await userCanHandleWorkflowStep(staff, currentStep, file))) {
        throw new ForbiddenError('Tài khoản không có quyền ký bước này trong quy trình');
      }
      if (!(await isSubmissionInApproverScope(staff, file, currentStep))) {
        throw new ForbiddenError('Hồ sơ này không thuộc phạm vi khoa/bộ môn/đơn vị phụ trách');
      }

      const itemSignatureType = resolveEffectiveSignatureType(
        requestedSignatureType,
        workflow,
        currentStep,
      );
      const isInitialSign = itemSignatureType === 'initial';
      const itemStamp = isInitialSign ? defaultInitialStamp : defaultOfficialStamp;
      const itemPlacement = placement || (isInitialSign ? DEFAULT_INITIAL_PLACEMENT : undefined);
      const titleLines = officialSignTitleLines(staff.role, currentStep.stepName);

      const isFinalStep = !getNextStep(workflow, instance, 'approve');
      let verifyBadge = null;
      if (isFinalStep && !isInitialSign) {
        const docNumInfo = await ensureDocumentNumberAndVerifyToken(file, { issuedAt: signedAt });
        verifyBadge = {
          documentNumber: docNumInfo.documentNumber,
          verifyUrl: docNumInfo.verifyUrl,
          issuedAt: docNumInfo.issuedAt,
        };
      }

      const prepared = isDemoSmartCa
        ? null
        : await preparePadesBufferForSigning({
            sourceFileUrl: file.duongDanFile,
            stampImageUrl: itemStamp,
            signerName: staff.fullName,
            providerLabel: 'VNPT SmartCA',
            signatureKind: 'digital',
            imageOnly: isInitialSign,
            placement: itemPlacement,
            signedAt,
            titleLines,
            boxTitle: isInitialSign ? '' : titleLines[0] || '',
            verifyBadge,
            contactInfo: staff.email || '',
            location: 'CTUT',
            reason: isInitialSign
              ? `Ky nhay ${file.tenDon || file._id}`
              : `Phe duyet ${file.tenDon || file._id}`,
          });

      preparedItems.push({
        submissionId: id,
        docId: `${String(file._id).slice(-12)}_${idx + 1}`,
        instance,
        file,
        prepared,
        signatureType: itemSignatureType,
        isInitialSign,
        stampImageUrl: itemStamp,
        placement: itemPlacement,
        titleLines,
        verifyBadge,
      });
    } catch (err) {
      failed.push({
        submissionId: id,
        message: err?.message || 'Chuẩn bị ký thất bại',
      });
    }
  }

  const signedBySubmissionId = new Map();
  const transactionIds = [];

  if (isDemoSmartCa) {
    if (preparedItems.length > 0) {
      const delayMs = getDemoSmartCaDelayMs();
      const batchTransactionId = `DEMO-BATCH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      transactionIds.push(batchTransactionId);
      if (delayMs > 0) {
        console.log(
          `[SmartCA-DEMO] Mô phỏng ký lô ${preparedItems.length} hồ sơ (${Math.round(delayMs / 1000)}s) cho mã ${effectiveSmartCaUsername}...`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }

      for (const item of preparedItems) {
        try {
          let sourceBytesHash;
          try {
            const pdfBytes = await loadSourceBytes(item.file.duongDanFile);
            sourceBytesHash = crypto.createHash('sha256').update(pdfBytes).digest('hex');
          } catch {
            sourceBytesHash = crypto
              .createHash('sha256')
              .update(String(item.file.duongDanFile))
              .digest('hex');
          }

          const demoCa = await demoSimulateSmartCaSign({
            providerMeta: { label: 'VNPT SmartCA', mode: 'remote' },
            smartCaUsername: effectiveSmartCaUsername,
            documentHash: sourceBytesHash,
            signer: {
              id: String(staff._id),
              fullName: staff.fullName,
              email: staff.email,
            },
            docId: item.docId,
            skipDelay: true,
          });

          const stamped = await stampAndSaveSignedDocument({
            sourceFileUrl: item.file.duongDanFile,
            stampImageUrl: item.stampImageUrl,
            signerName: staff.fullName,
            providerLabel: demoCa.providerLabel,
            certSerial: demoCa.certSerial,
            signedAt: demoCa.signedAt || signedAt,
            signatureKind: 'digital',
            imageOnly: item.isInitialSign,
            placement: item.placement,
            titleLines: item.titleLines,
            boxTitle: item.isInitialSign ? '' : item.titleLines[0] || '',
            verifyBadge: item.verifyBadge,
          });

          const originalFileUrl = item.file.duongDanFile;
          const signature = await Signature.create({
            generatedFileId: item.file._id,
            workflowInstanceId: item.instance._id,
            stepOrder: item.instance.currentStepOrder,
            signedBy: staff._id,
            provider: 'smartca_vnpt',
            signatureType: item.signatureType,
            status: 'signed',
            certSerial: demoCa.certSerial,
            certSubject: demoCa.certSubject,
            documentHash: stamped.documentHash,
            signatureValue: demoCa.signatureValue,
            signedFileUrl: stamped.signedFileUrl,
            stampImageUrl: isDataImage(item.stampImageUrl) ? '' : item.stampImageUrl,
            comment: comment || '',
            signedAt: demoCa.signedAt || signedAt,
            meta: {
              providerLabel: demoCa.providerLabel,
              mode: demoCa.mode,
              isMock: true,
              isDemoSimulation: true,
              originalFileUrl,
              signatureKind: 'digital',
              signatureType: item.signatureType,
              batchSign: true,
              batchSize: preparedItems.length,
              transactionId: batchTransactionId,
              pollId: demoCa.pollId || null,
              padesEmbedded: false,
              signatureFormat: null,
              docId: item.docId,
            },
          });

          item.file.duongDanFile = stamped.signedFileUrl;
          item.file.fileMimeType = 'application/pdf';
          item.file.originalFileName = item.file.originalFileName
            ? item.file.originalFileName.replace(/\.[^.]+$/, '') + '_signed.pdf'
            : `signed_${item.file._id}.pdf`;
          await item.file.save();

          if (!payload.skipAudit) {
            const audit = payload.auditContext || {};
            await writeAuditLog({
              userId: staff._id,
              action: 'signature.batch_signed',
              entityType: 'GeneratedFile',
              entityId: item.file._id,
              metadata: {
                stepOrder: item.instance.currentStepOrder,
                provider: 'smartca_vnpt',
                signatureId: signature._id,
                transactionId: batchTransactionId,
                batchSize: preparedItems.length,
                isDemoSimulation: true,
              },
              ipAddress: audit.ipAddress,
              userAgent: audit.userAgent,
            });
          }

          signedBySubmissionId.set(item.submissionId, {
            signature,
            signedFileUrl: stamped.signedFileUrl,
            documentHash: stamped.documentHash,
            provider: 'smartca_vnpt',
            providerLabel: demoCa.providerLabel,
            certSerial: demoCa.certSerial,
            isMock: true,
            padesEmbedded: false,
          });
        } catch (err) {
          failed.push({
            submissionId: item.submissionId,
            message: err?.message || 'Ký mô phỏng thất bại',
          });
        }
      }
    }

    return {
      signedBySubmissionId,
      failed,
      transactionIds,
    };
  }

  for (let start = 0; start < preparedItems.length; start += SMARTCA_BATCH_CHUNK_SIZE) {
    const chunk = preparedItems.slice(start, start + SMARTCA_BATCH_CHUNK_SIZE);
    const allInitial = chunk.every((c) => c.signatureType === 'initial');
    const batchCa = await requestBatchSignaturesVnpt({
      smartCaUsername: effectiveSmartCaUsername,
      files: chunk.map((item) => ({
        docId: item.docId,
        documentHash: item.prepared.hashHex,
      })),
      signer: {
        id: String(staff._id),
        fullName: staff.fullName,
        email: staff.email,
        smartCaUserId: staff.smartCaUserId || '',
        smartCaCertSerial: staff.smartCaCertSerial || '',
      },
      transactionDesc: allInitial
        ? `Ky nhay hang loat ${chunk.length} ho so`
        : `Ky so hang loat ${chunk.length} ho so`,
    });

    if (batchCa.transactionId) {
      transactionIds.push(batchCa.transactionId);
    }

    for (const item of chunk) {
      try {
        const sigEntry = batchCa.signaturesByDocId.get(item.docId);
        if (!sigEntry?.signatureValue) {
          throw new ValidationError('VNPT SmartCA không trả chữ ký cho hồ sơ này trong lô ký');
        }

        const stamped = await finalizePadesWithCms({
          readyPdf: item.prepared.readyPdf,
          sourceDocumentHash: item.prepared.sourceDocumentHash,
          expectedHashHex: item.prepared.hashHex,
          signatureValue: sigEntry.signatureValue,
          signerCertBase64: batchCa.signerCertBase64,
          caMeta: {
            transactionId: batchCa.transactionId,
            pollId: batchCa.pollId,
            certSerial: batchCa.certSerial,
            signerCertBase64: batchCa.signerCertBase64,
            docId: item.docId,
            timestampSignature: sigEntry.timestampSignature || null,
          },
        });

        const originalFileUrl = item.file.duongDanFile;
        const signature = await Signature.create({
          generatedFileId: item.file._id,
          workflowInstanceId: item.instance._id,
          stepOrder: item.instance.currentStepOrder,
          signedBy: staff._id,
          provider: 'smartca_vnpt',
          signatureType: item.signatureType,
          status: 'signed',
          certSerial: batchCa.certSerial,
          certSubject: batchCa.certSubject,
          documentHash: stamped.documentHash,
          signatureValue: sigEntry.signatureValue,
          signedFileUrl: stamped.signedFileUrl,
          stampImageUrl: isDataImage(item.stampImageUrl) ? '' : item.stampImageUrl,
          comment: comment || '',
          signedAt: batchCa.signedAt || signedAt,
          meta: {
            providerLabel: batchCa.providerLabel,
            mode: batchCa.mode,
            isMock: false,
            originalFileUrl,
            signatureKind: 'digital',
            signatureType: item.signatureType,
            batchSign: true,
            batchSize: chunk.length,
            transactionId: batchCa.transactionId || null,
            pollId: batchCa.pollId || null,
            padesEmbedded: true,
            signatureFormat: stamped.signatureFormat || 'adbe.pkcs7.detached',
            docId: item.docId,
            timestampSignature: sigEntry.timestampSignature || null,
            signerCertBase64: batchCa.signerCertBase64,
          },
        });

        item.file.duongDanFile = stamped.signedFileUrl;
        item.file.fileMimeType = 'application/pdf';
        item.file.originalFileName = item.file.originalFileName
          ? item.file.originalFileName.replace(/\.[^.]+$/, '') + '_signed.pdf'
          : `signed_${item.file._id}.pdf`;
        await item.file.save();

        if (!payload.skipAudit) {
          const audit = payload.auditContext || {};
          await writeAuditLog({
            userId: staff._id,
            action: 'signature.batch_signed',
            entityType: 'GeneratedFile',
            entityId: item.file._id,
            metadata: {
              stepOrder: item.instance.currentStepOrder,
              provider: 'smartca_vnpt',
              signatureId: signature._id,
              transactionId: batchCa.transactionId,
              batchSize: chunk.length,
            },
            ipAddress: audit.ipAddress,
            userAgent: audit.userAgent,
          });
        }

        signedBySubmissionId.set(item.submissionId, {
          signature,
          signedFileUrl: stamped.signedFileUrl,
          documentHash: stamped.documentHash,
          provider: 'smartca_vnpt',
          providerLabel: batchCa.providerLabel,
          certSerial: batchCa.certSerial,
          isMock: false,
          padesEmbedded: true,
        });
      } catch (err) {
        failed.push({
          submissionId: item.submissionId,
          message: err?.message || 'Nhúng chữ ký PAdES thất bại',
        });
      }
    }
  }

  return {
    signedBySubmissionId,
    failed,
    transactionIds,
  };
};

export const verifySignature = async (signatureId, reqUser = null) => {
  const signature = await Signature.findById(signatureId);
  if (!signature) throw new NotFoundError('Không tìm thấy chữ ký');

  if (reqUser) {
    if (reqUser.role === ROLES.STUDENT) {
      throw new ForbiddenError('Sinh viên không có quyền xác minh chữ ký');
    }
    const file = await GeneratedFile.findById(signature.generatedFileId).populate(
      'submittedBy',
      'email fullName studentId role khoaId boMonId lopId giangVienId sinhVienId',
    );
    if (file) {
      const { assertCanViewSubmission } = await import('../workflows/submissionAccess.js');
      await assertCanViewSubmission(file, reqUser);
    }
  }

  let actualDocumentHash = '';
  let hasPdfByteRange = false;
  if (signature.signedFileUrl) {
    try {
      const signedBytes = await loadSourceBytes(signature.signedFileUrl);
      actualDocumentHash = crypto.createHash('sha256').update(signedBytes).digest('hex');
      hasPdfByteRange = hasExistingPdfSignature(signedBytes);
    } catch {
      return {
        signatureId: signature._id,
        valid: false,
        isMock: Boolean(signature.meta?.isMock),
        reason: 'Không đọc được tệp PDF đã ký để kiểm tra tính toàn vẹn',
        provider: signature.provider,
        signedAt: signature.signedAt,
        signedFileUrl: signature.signedFileUrl,
      };
    }
  }

  const result = verifySignatureValue({
    documentHash: signature.documentHash,
    actualDocumentHash,
    signatureValue: signature.signatureValue,
    certSerial: signature.certSerial,
    padesEmbedded: Boolean(signature.meta?.padesEmbedded),
    hasPdfByteRange,
    isMock: Boolean(signature.meta?.isMock),
    status: signature.status,
  });

  if (result.valid && !result.isMock && signature.status === 'signed') {
    signature.status = 'verified';
    await signature.save();
  }

  return {
    signatureId: signature._id,
    ...result,
    provider: signature.provider,
    signedAt: signature.signedAt,
    signedFileUrl: signature.signedFileUrl,
  };
};

export const listSignaturesForFile = async (generatedFileId, reqUser = null) => {
  if (reqUser) {
    const file = await GeneratedFile.findById(generatedFileId).populate(
      'submittedBy',
      'email fullName studentId role khoaId boMonId lopId giangVienId sinhVienId',
    );
    if (file) {
      const { assertCanViewSubmission } = await import('../workflows/submissionAccess.js');
      await assertCanViewSubmission(file, reqUser);
    }
  }
  return Signature.find({ generatedFileId }).sort({ signedAt: -1 }).lean();
};

const resolveStudentStampImage = (stampImageUrl, signer) => {
  if (stampImageUrl && (isDataImage(stampImageUrl) || /^https?:\/\//i.test(stampImageUrl))) {
    return stampImageUrl;
  }
  if (signer.signatureImageUrl) return signer.signatureImageUrl;
  return '';
};

/** Sinh viên ký tay lên file PDF (trước khi nộp đơn) — không cần quyền bước workflow */
export const stampStudentHandwrittenOnSource = async ({
  sourceFileUrl,
  user,
  stampImageUrl,
  placement,
}) => {
  if (!user?.id) {
    throw new ValidationError('Cần đăng nhập để ký tay trên đơn');
  }

  const signer = await User.findById(user.id).select(
    'fullName email role signatureImageUrl signatureImagePublicId smartCaUserId smartCaCertSerial',
  );
  if (!signer) throw new NotFoundError('Không tìm thấy người ký');
  if (signer.role !== 'student') {
    throw new ForbiddenError('Chỉ sinh viên mới được ký tay trên đơn nộp');
  }

  const effectiveStamp = resolveStudentStampImage(stampImageUrl, signer);
  if (!effectiveStamp) {
    throw new ValidationError('Vui lòng vẽ chữ ký tay hoặc dùng ảnh chữ ký đã lưu');
  }

  const sourceBytesHash = crypto
    .createHash('sha256')
    .update(String(sourceFileUrl))
    .digest('hex');

  const caResult = await requestSignature({
    provider: 'handwritten',
    documentHash: sourceBytesHash,
    signer: { id: String(signer._id), fullName: signer.fullName, email: signer.email },
  });

  const stamped = await stampAndSaveSignedDocument({
    sourceFileUrl,
    stampImageUrl: effectiveStamp,
    signerName: signer.fullName,
    providerLabel: caResult.providerLabel,
    certSerial: caResult.certSerial,
    signedAt: caResult.signedAt,
    signatureKind: 'handwritten',
    imageOnly: false,
    placement,
    boxTitle: 'Chữ ký sinh viên',
  });

  return {
    signedFileUrl: stamped.signedFileUrl,
    documentHash: stamped.documentHash,
    effectiveStamp,
    caResult,
    signer,
  };
};

export const recordStudentHandwrittenSignature = async ({
  generatedFileId,
  workflowInstanceId,
  signedBy,
  stampMeta,
  originalFileUrl,
  ipAddress,
  userAgent,
}) => {
  const signature = await Signature.create({
    generatedFileId,
    workflowInstanceId,
    stepOrder: 0,
    signedBy,
    provider: 'handwritten',
    status: 'signed',
    certSerial: stampMeta.caResult.certSerial,
    certSubject: stampMeta.caResult.certSubject,
    documentHash: stampMeta.documentHash,
    signatureValue: stampMeta.caResult.signatureValue,
    signedFileUrl: stampMeta.signedFileUrl,
    stampImageUrl: isDataImage(stampMeta.effectiveStamp) ? '' : stampMeta.effectiveStamp,
    comment: 'Sinh viên ký tay khi nộp hồ sơ',
    signedAt: stampMeta.caResult.signedAt,
    meta: {
      providerLabel: stampMeta.caResult.providerLabel,
      mode: stampMeta.caResult.mode,
      isMock: stampMeta.caResult.isMock,
      originalFileUrl,
      signatureKind: 'handwritten',
      signedByRole: 'student',
    },
  });

  await writeAuditLog({
    userId: signedBy,
    action: 'signature.student_hand_signed',
    entityType: 'GeneratedFile',
    entityId: generatedFileId,
    metadata: {
      signatureId: signature._id,
      isMock: Boolean(stampMeta.caResult?.isMock),
    },
    ipAddress,
    userAgent,
  });

  return signature;
};

/**
 * Sinh viên ký số VNPT SmartCA lên file PDF khi nộp đơn:
 * - Nếu máy chủ đã cấu hình VNPT SmartCA live: ký mật mã PAdES (adbe.pkcs7.detached) thực.
 * - Nếu ở môi trường dev/UAT (chưa có SMARTCA_CLIENT_ID): sinh bản ghi ký số mô phỏng + SHA-256.
 * - Khi `visualAlreadyEmbedded = true` (khung chữ ký số đã chèn đẹp vào {%CHU_KY_SV} trong DOCX),
 *   không đóng chồng hoặc tạo thêm trang xác nhận thứ 3.
 */
export const signStudentDigitalOnSource = async ({
  sourceFileUrl,
  user,
  provider = 'smartca_vnpt',
  smartCaUserId = '',
  stampImageUrl = '',
  placement = null,
  visualAlreadyEmbedded = false,
  docTitle = '',
}) => {
  if (!user?.id) {
    throw new ValidationError('Cần đăng nhập sinh viên để ký số trên đơn');
  }

  const signer = await User.findById(user.id).select(
    'fullName email role signatureImageUrl signatureImagePublicId smartCaUserId smartCaCertSerial',
  );
  if (!signer) throw new NotFoundError('Không tìm thấy người ký');
  if (signer.role !== 'student') {
    throw new ForbiddenError('Chỉ sinh viên mới được thực hiện bước ký số người học');
  }

  const effectiveSmartCaId = String(smartCaUserId || signer.smartCaUserId || '')
    .trim()
    .replace(/[\s.-]/g, '');
  if (!effectiveSmartCaId) {
    throw new ValidationError(
      'Vui lòng nhập số CCCD/MST thuê bao VNPT SmartCA (hoặc liên kết sẵn trong Thông tin cá nhân).',
    );
  }
  const isDemoSmartCa = isDemoSmartCaUserId(effectiveSmartCaId);
  if (!isDemoSmartCa && !/^\d{9,13}$/.test(effectiveSmartCaId)) {
    throw new ValidationError('Số CCCD/MST VNPT SmartCA không hợp lệ (phải gồm 9–13 chữ số).');
  }

  const effectiveProvider = provider === 'smartca' ? 'smartca_vnpt' : provider;
  const effectiveStamp = resolveStudentStampImage(stampImageUrl, signer);
  const signedAt = new Date();
  const usePades =
    effectiveProvider === 'smartca_vnpt' && !isDemoSmartCa && isVnptSmartCaConfigured();

  let caResult;
  let signedFileUrl = sourceFileUrl;
  let documentHash = '';
  let padesEmbedded = false;
  let signatureFormat = null;

  if (usePades) {
    let capturedCa = null;
    const stamped = await stampVisualAndEmbedPades(
      {
        sourceFileUrl,
        stampImageUrl: effectiveStamp,
        signerName: signer.fullName,
        providerLabel: 'VNPT SmartCA',
        signatureKind: 'digital',
        placement,
        skipVisualStamp: Boolean(visualAlreadyEmbedded),
        signedAt,
        boxTitle: 'CHỮ KÝ SỐ NGƯỜI HỌC',
        contactInfo: signer.email || '',
        location: 'CTUT',
        reason: `Nguoi hoc ky so ${docTitle || 'ho so thu tuc hanh chinh'}`,
      },
      async (hashHex) => {
        capturedCa = await requestSignature({
          provider: effectiveProvider,
          smartCaUsername: effectiveSmartCaId,
          documentHash: hashHex,
          docId: `SV-${String(signer._id).slice(-8)}`,
          transactionDesc: `Sinh vien ky so ${docTitle || 'ho so'}`,
          signer: {
            id: String(signer._id),
            fullName: signer.fullName,
            email: signer.email,
            smartCaUserId: effectiveSmartCaId,
          },
        });
        return {
          signatureValue: capturedCa.signatureValue,
          signerCertBase64: capturedCa.signerCertBase64,
          meta: {
            transactionId: capturedCa.transactionId,
            pollId: capturedCa.pollId,
            certSerial: capturedCa.certSerial,
            signerCertBase64: capturedCa.signerCertBase64,
            ...(capturedCa.meta || {}),
          },
        };
      },
    );
    caResult = capturedCa;
    if (!caResult) {
      throw new ValidationError('Không nhận được phản hồi ký từ VNPT SmartCA');
    }
    signedFileUrl = stamped.signedFileUrl;
    documentHash = stamped.documentHash;
    padesEmbedded = true;
    signatureFormat = stamped.signatureFormat || 'adbe.pkcs7.detached';
  } else {
    const sourceBytes = await loadSourceBytes(sourceFileUrl);
    const sourceBytesHash = crypto.createHash('sha256').update(sourceBytes).digest('hex');
    caResult = await requestSignature({
      provider: effectiveProvider,
      smartCaUsername: effectiveSmartCaId,
      documentHash: sourceBytesHash,
      docId: `SV-${String(signer._id).slice(-8)}`,
      transactionDesc: `Sinh vien ky so ${docTitle || 'ho so'}`,
      signer: {
        id: String(signer._id),
        fullName: signer.fullName,
        email: signer.email,
        smartCaUserId: effectiveSmartCaId,
      },
    });

    if (visualAlreadyEmbedded) {
      signedFileUrl = sourceFileUrl;
      documentHash = sourceBytesHash;
    } else {
      const stamped = await stampAndSaveSignedDocument({
        sourceFileUrl,
        stampImageUrl: effectiveStamp,
        signerName: signer.fullName,
        providerLabel: caResult.providerLabel,
        certSerial: caResult.certSerial,
        signedAt: caResult.signedAt || signedAt,
        signatureKind: 'digital',
        placement,
        boxTitle: 'CHỮ KÝ SỐ NGƯỜI HỌC',
      });
      signedFileUrl = stamped.signedFileUrl;
      documentHash = stamped.documentHash;
    }
  }

  return {
    provider: effectiveProvider,
    smartCaUserId: effectiveSmartCaId,
    signedFileUrl,
    documentHash,
    effectiveStamp,
    caResult,
    signer,
    padesEmbedded,
    signatureFormat,
  };
};

export const recordStudentDigitalSignature = async ({
  generatedFileId,
  workflowInstanceId,
  signedBy,
  stampMeta,
  originalFileUrl,
  ipAddress,
  userAgent,
}) => {
  const signature = await Signature.create({
    generatedFileId,
    workflowInstanceId,
    stepOrder: 0,
    signedBy,
    provider: stampMeta.provider || 'smartca_vnpt',
    status: 'signed',
    certSerial: stampMeta.caResult.certSerial,
    certSubject: stampMeta.caResult.certSubject,
    documentHash: stampMeta.documentHash,
    signatureValue: stampMeta.caResult.signatureValue,
    signedFileUrl: stampMeta.signedFileUrl,
    stampImageUrl: isDataImage(stampMeta.effectiveStamp) ? '' : stampMeta.effectiveStamp,
    comment: 'Sinh viên ký số điện tử khi nộp hồ sơ',
    signedAt: stampMeta.caResult.signedAt || new Date(),
    meta: {
      providerLabel: stampMeta.caResult.providerLabel,
      mode: stampMeta.caResult.mode,
      isMock: Boolean(stampMeta.caResult.isMock),
      originalFileUrl,
      signatureKind: 'digital',
      signedByRole: 'student',
      smartCaUserId: stampMeta.smartCaUserId || '',
      transactionId: stampMeta.caResult.transactionId || null,
      pollId: stampMeta.caResult.pollId || null,
      padesEmbedded: Boolean(stampMeta.padesEmbedded),
      signatureFormat: stampMeta.signatureFormat || null,
      ...(stampMeta.caResult.meta || {}),
    },
  });

  await writeAuditLog({
    userId: signedBy,
    action: 'signature.student_digital_signed',
    entityType: 'GeneratedFile',
    entityId: generatedFileId,
    metadata: {
      signatureId: signature._id,
      provider: stampMeta.provider || 'smartca_vnpt',
      padesEmbedded: Boolean(stampMeta.padesEmbedded),
      isMock: Boolean(stampMeta.caResult?.isMock),
    },
    ipAddress,
    userAgent,
  });

  return signature;
};
