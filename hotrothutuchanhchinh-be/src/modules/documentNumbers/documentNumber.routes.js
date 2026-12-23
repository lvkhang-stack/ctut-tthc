import { Router } from 'express';
import { authenticate } from '../../shared/middlewares/authenticate.js';
import { authorize } from '../../shared/middlewares/authorize.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import { ROLES } from '../../config/roles.js';
import * as controller from './documentNumber.controller.js';

const router = Router();

const ALLOWED_ROLES = [
  ROLES.ADMIN,
  ROLES.PRINCIPAL,
  ROLES.VICE_PRINCIPAL,
  ROLES.DEPARTMENT_HEAD,
  ROLES.DEPUTY_DEPARTMENT_HEAD,
  ROLES.PHONG_ASSISTANT,
  ROLES.STUDENT_AFFAIRS,
  ROLES.OFFICE_STAFF,
];

router.use(authenticate, authorize(...ALLOWED_ROLES));
router.get('/', asyncHandler(controller.list));

export default router;
