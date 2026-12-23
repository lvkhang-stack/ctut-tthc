import { Router } from 'express';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import * as controller from './documentNumber.controller.js';

const router = Router();

router.get('/verify/:token', asyncHandler(controller.publicVerifyInfo));
router.get('/verify/:token/pdf', asyncHandler(controller.publicVerifyPdf));

export default router;
