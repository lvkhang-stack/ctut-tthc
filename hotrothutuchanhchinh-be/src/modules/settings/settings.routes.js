import { Router } from 'express';
import * as settingsController from './settings.controller.js';
import { authenticate } from '../../shared/middlewares/authenticate.js';
import { authorize } from '../../shared/middlewares/authorize.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import { ROLES } from '../../config/roles.js';

const router = Router();

const UNIT_SETTINGS_ROLES = [
  ROLES.ADMIN,
  ROLES.DEPARTMENT_HEAD,
  ROLES.DEPUTY_DEPARTMENT_HEAD,
  ROLES.STUDENT_AFFAIRS,
  ROLES.PHONG_ASSISTANT,
  ROLES.OFFICE_STAFF,
];

/** Công khai: 2 cổng Admin & Sinh viên đọc thông tin đơn vị/liên hệ hỗ trợ trước khi đăng nhập */
router.get('/support-contact', asyncHandler(settingsController.getSupportContactConfig));

router.use(authenticate);

/** Mọi tài khoản đã đăng nhập đều đọc được mức học phí STEM hiện hành */
router.get('/stem-loan', asyncHandler(settingsController.getStemLoanConfig));

/** Admin & Phòng CTCT-QLSV-KN cập nhật mức học phí STEM hằng năm */
router.put(
  '/stem-loan',
  authorize(...UNIT_SETTINGS_ROLES),
  asyncHandler(settingsController.updateStemLoanConfig),
);

/** Admin, Trưởng phòng & Chuyên viên phòng cập nhật thông tin liên hệ hỗ trợ */
router.put(
  '/support-contact',
  authorize(...UNIT_SETTINGS_ROLES),
  asyncHandler(settingsController.updateSupportContactConfig),
);

router.get(
  '/overview',
  authorize(ROLES.ADMIN, ROLES.PHONG_ASSISTANT),
  asyncHandler(settingsController.getOverview),
);

export default router;
