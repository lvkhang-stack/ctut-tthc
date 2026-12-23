// [SHARED-BE] Routes convert/preview/generate — student FE + admin portal
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import config from '../../config/index.js';
import convertFileAndSubmitController from './convertFileAndSubmit.controller.js';
import { authenticate } from '../../shared/middlewares/authenticate.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';

const router = Router();
const uploadTmpDir = path.resolve(process.cwd(), config.upload.dir || './uploads', 'tmp');
fs.mkdirSync(uploadTmpDir, { recursive: true });
const maxUploadBytes = Math.max(config.upload.maxFileSize || 0, 25 * 1024 * 1024);
const upload = multer({
  dest: uploadTmpDir,
  limits: {
    fileSize: maxUploadBytes,
    fieldSize: 5 * 1024 * 1024,
    files: 10,
  },
});
const uploadSignatures = upload.fields([
  { name: 'CHU_KY_PH', maxCount: 1 },
  { name: 'CHU_KY_SV', maxCount: 1 },
  { name: 'MINH_CHUNG', maxCount: 5 },
]);

router.get('/view-file', authenticate, asyncHandler(convertFileAndSubmitController.viewFile));
router.get('/cooldown/:loaiDonId', authenticate, asyncHandler(convertFileAndSubmitController.checkCooldown));
router.get('/:id/attachments/:index', authenticate, asyncHandler(convertFileAndSubmitController.viewAttachment));

// [STUDENT-FE] Preview/generate: bắt buộc đăng nhập; hỗ trợ upload chữ ký PH + SV
router.post(
  '/preview',
  authenticate,
  uploadSignatures,
  asyncHandler(convertFileAndSubmitController.previewFile),
);
router.post(
  '/generate',
  authenticate,
  uploadSignatures,
  asyncHandler(convertFileAndSubmitController.generateFile),
);

router.post(
  '/submit-filled',
  authenticate,
  upload.single('file'),
  asyncHandler(convertFileAndSubmitController.submitFilled),
);

router.get('/', authenticate, asyncHandler(convertFileAndSubmitController.getAll));
router.get('/:id/progress', authenticate, asyncHandler(convertFileAndSubmitController.getProgress));
router.post('/:id/cancel', authenticate, asyncHandler(convertFileAndSubmitController.cancel));
router.get('/:id', authenticate, asyncHandler(convertFileAndSubmitController.getById));

export default router;
