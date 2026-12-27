import { Router } from 'express';
import multer from 'multer';
import * as ctrl from './organization.controller.js';
import { authenticate } from '../../shared/middlewares/authenticate.js';
import { authorize } from '../../shared/middlewares/authorize.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import { ROLES } from '../../config/roles.js';
import { ValidationError } from '../../shared/errors/AppError.js';

const router = Router();
const adminOnly = [authenticate, authorize(ROLES.ADMIN)];
/** Admin + Chuyên viên phòng được quản lý Lớp & Sinh viên (Phương án A) */
const lopSinhVienAccess = [authenticate, authorize(ROLES.ADMIN, ROLES.PHONG_ASSISTANT)];
const ALLOWED_EXCEL_EXT = /\.(xlsx|xls|csv)$/i;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_EXCEL_EXT.test(file.originalname || '')) {
      return cb(new ValidationError('Chỉ hỗ trợ tập tin Excel (.xlsx, .xls) hoặc CSV (.csv)'));
    }
    return cb(null, true);
  },
});

const mountCrud = (path, list, create, update, remove, importFn, middlewares = adminOnly) => {
  router.get(`/${path}`, ...middlewares, asyncHandler(list));
  router.post(`/${path}`, ...middlewares, asyncHandler(create));
  router.put(`/${path}/:id`, ...middlewares, asyncHandler(update));
  router.delete(`/${path}/:id`, ...middlewares, asyncHandler(remove));
  if (importFn) {
    router.post(`/${path}/import`, ...middlewares, upload.single('file'), asyncHandler(importFn));
  }
};

router.get('/phong-bans/all', ...adminOnly, asyncHandler(ctrl.listAllPhongBans));
router.get('/phong-bans', ...adminOnly, asyncHandler(ctrl.listPhongBans));
router.post('/phong-bans', ...adminOnly, asyncHandler(ctrl.createPhongBan));
router.put('/phong-bans/:id', ...adminOnly, asyncHandler(ctrl.updatePhongBan));
router.delete('/phong-bans/:id', ...adminOnly, asyncHandler(ctrl.deletePhongBan));

router.get('/khoas/all', ...lopSinhVienAccess, asyncHandler(ctrl.listAllKhoas));
mountCrud('khoas', ctrl.listKhoas, ctrl.createKhoa, ctrl.updateKhoa, ctrl.deleteKhoa, ctrl.importKhoas);
router.get('/bo-mons', ...lopSinhVienAccess, asyncHandler(ctrl.listBoMons));
router.post('/bo-mons', ...adminOnly, asyncHandler(ctrl.createBoMon));
router.put('/bo-mons/:id', ...adminOnly, asyncHandler(ctrl.updateBoMon));
router.delete('/bo-mons/:id', ...adminOnly, asyncHandler(ctrl.deleteBoMon));
router.post('/bo-mons/import', ...adminOnly, upload.single('file'), asyncHandler(ctrl.importBoMons));

mountCrud('lops', ctrl.listLops, ctrl.createLop, ctrl.updateLop, ctrl.deleteLop, ctrl.importLops, lopSinhVienAccess);
mountCrud(
  'sinh-viens',
  ctrl.listSinhViens,
  ctrl.createSinhVien,
  ctrl.updateSinhVien,
  ctrl.deleteSinhVien,
  ctrl.importSinhViens,
  lopSinhVienAccess,
);
router.post('/sinh-viens/bulk-delete', ...lopSinhVienAccess, asyncHandler(ctrl.bulkDeleteSinhViens));
router.post('/sinh-viens/:id/reset-password', ...lopSinhVienAccess, asyncHandler(ctrl.resetSinhVienPassword));
mountCrud('giang-viens', ctrl.listGiangViens, ctrl.createGiangVien, ctrl.updateGiangVien, ctrl.deleteGiangVien, ctrl.importGiangViens);

router.get('/quyens/all', ...adminOnly, asyncHandler(ctrl.listAllQuyens));
mountCrud('quyens', ctrl.listQuyens, ctrl.createQuyen, ctrl.updateQuyen, ctrl.deleteQuyen, ctrl.importQuyens);

router.get('/giang-vien-quyens', ...adminOnly, asyncHandler(ctrl.listGiangVienQuyens));
router.post('/giang-vien-quyens', ...adminOnly, asyncHandler(ctrl.assignQuyen));
router.delete('/giang-vien-quyens/:id', ...adminOnly, asyncHandler(ctrl.revokeQuyen));

export default router;
