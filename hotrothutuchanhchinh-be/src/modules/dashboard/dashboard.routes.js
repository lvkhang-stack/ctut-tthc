import { Router } from 'express';
import * as dashboardController from './dashboard.controller.js';
import { authenticate } from '../../shared/middlewares/authenticate.js';
import { authorize } from '../../shared/middlewares/authorize.js';
import { ROLES, ROLE_LIST } from '../../config/roles.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';

const router = Router();
const NON_STUDENT_ROLES = ROLE_LIST.filter((role) => role !== ROLES.STUDENT);

router.use(authenticate);
router.get('/stats', authorize(...NON_STUDENT_ROLES), asyncHandler(dashboardController.getStats));

export default router;
