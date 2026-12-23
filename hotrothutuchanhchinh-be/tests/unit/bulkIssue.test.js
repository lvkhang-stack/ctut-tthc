import {
  buildStudentPlaceholderFields,
  getCurrentAcademicYear,
} from '../../src/modules/importForms/bulkIssue.service.js';
import { BULK_ISSUE_ROLES } from '../../src/modules/importForms/loaidon.route.js';
import { resolveBulkIssueAutoAdvance } from '../../src/modules/workflows/workflow.service.js';
import { ROLES } from '../../src/config/roles.js';

describe('bulkIssue.service — tự động điền hồ sơ sinh viên & NVQS', () => {
  test('getCurrentAcademicYear trả đúng niên khóa theo tháng', () => {
    expect(getCurrentAcademicYear(new Date('2026-09-15T00:00:00Z'))).toBe('2026-2027');
    expect(getCurrentAcademicYear(new Date('2026-03-10T00:00:00Z'))).toBe('2025-2026');
  });

  test('buildStudentPlaceholderFields tự điền đủ trường NVQS cho tân sinh viên Nam K26', () => {
    const loaiDon = {
      tenDon: 'Giấy xác nhận tạm hoãn NVQS',
      chiTiet: [
        { placeHolder: 'HO_TEN', moTa: 'Họ và tên sinh viên' },
        { placeHolder: 'MSSV', moTa: 'Mã số sinh viên' },
        { placeHolder: 'NGAY_SINH', moTa: 'Ngày sinh' },
        { placeHolder: 'GIOI_TINH', moTa: 'Giới tính' },
        { placeHolder: 'CCCD', moTa: 'Số CCCD' },
        { placeHolder: 'NOI_CAP_CCCD', moTa: 'Nơi cấp CCCD' },
        { placeHolder: 'KHOA', moTa: 'Khoa' },
        { placeHolder: 'LOP', moTa: 'Lớp' },
        { placeHolder: 'NGANH', moTa: 'Ngành' },
        { placeHolder: 'KHOA_HOC', moTa: 'Khóa học' },
        { placeHolder: 'TRINH_DO', moTa: 'Trình độ' },
        { placeHolder: 'LOAI_HINH_DAO_TAO', moTa: 'Loại hình đào tạo' },
        { placeHolder: 'THOI_GIAN_DAO_TAO', moTa: 'Thời gian đào tạo' },
        { placeHolder: 'THOI_GIAN_NHAP_HOC', moTa: 'Thời gian nhập học' },
        { placeHolder: 'THOI_GIAN_TOT_NGHIEP', moTa: 'Dự kiến tốt nghiệp' },
        { placeHolder: 'NAM_HOC', moTa: 'Năm học' },
        { placeHolder: '%CHU_KY_SV', moTa: 'Chữ ký SV' },
        { placeHolder: 'TEN_NGUOI_KY', moTa: 'Tên người ký' },
      ],
    };

    const student = {
      maSV: '2600123',
      fullName: 'Nguyễn Minh Quân',
      gender: 'male',
      dateOfBirth: new Date('2008-05-20T00:00:00.000Z'),
      soCCCD: '092208001234',
      noiCapCCCD: 'Cục CSQLHC về TTXH',
      khoaId: { name: 'Khoa Công nghệ Thông tin' },
      lopHoc: 'KTPM26A',
      nganh: 'Kỹ thuật phần mềm',
      khoaHoc: 'K26',
      loaiHinhDaoTao: 'Chính quy',
    };

    const fields = buildStudentPlaceholderFields(
      loaiDon,
      student,
      { NAM_HOC: '2026-2027' },
      new Date('2026-09-10T00:00:00.000Z'),
    );

    expect(fields.HO_TEN).toBe('Nguyễn Minh Quân');
    expect(fields.MSSV).toBe('2600123');
    expect(fields.NGAY_SINH).toBe('20/05/2008');
    expect(fields.GIOI_TINH).toBe('Nam');
    expect(fields.CCCD).toBe('092208001234');
    expect(fields.NOI_CAP_CCCD).toBe('Cục CSQLHC về TTXH');
    expect(fields.KHOA).toBe('Khoa Công nghệ Thông tin');
    expect(fields.LOP).toBe('KTPM26A');
    expect(fields.NGANH).toBe('Kỹ thuật phần mềm');
    expect(fields.KHOA_HOC).toBe('K26');
    expect(fields.TRINH_DO).toBe('Kỹ sư');
    expect(fields.THOI_GIAN_DAO_TAO).toBe('4 năm 4 tháng');
    expect(fields.THOI_GIAN_NHAP_HOC).toBe('09/2026');
    expect(fields.THOI_GIAN_TOT_NGHIEP).toBe('01/2031');
    expect(fields.NAM_HOC).toBe('2026-2027');
    expect(fields['%CHU_KY_SV']).toBe('');
    expect(fields.TEN_NGUOI_KY).toBe('');
  });

  test('BULK_ISSUE_ROLES theo Phương án 1: chỉ Chuyên viên phòng + Admin', () => {
    const allowed = new Set(BULK_ISSUE_ROLES);
    expect(allowed.has(ROLES.ADMIN)).toBe(true);
    expect(allowed.has(ROLES.PHONG_ASSISTANT)).toBe(true);
    expect(allowed.has(ROLES.STUDENT_AFFAIRS)).toBe(true);
    expect(allowed.has(ROLES.OFFICE_STAFF)).toBe(true);

    // Lãnh đạo & các Khoa không được cấp đơn đồng loạt (chỉ ký duyệt)
    expect(allowed.has(ROLES.PRINCIPAL)).toBe(false);
    expect(allowed.has(ROLES.VICE_PRINCIPAL)).toBe(false);
    expect(allowed.has(ROLES.DEPARTMENT_HEAD)).toBe(false);
    expect(allowed.has(ROLES.DEPUTY_DEPARTMENT_HEAD)).toBe(false);
    expect(allowed.has(ROLES.FACULTY_MANAGER)).toBe(false);
    expect(allowed.has(ROLES.DEPUTY_FACULTY_MANAGER)).toBe(false);
    expect(allowed.has(ROLES.KHOA_ASSISTANT)).toBe(false);
  });

  test('resolveBulkIssueAutoAdvance tự động hoàn tất Bước 1 (Chuyên viên) → trình thẳng Bước 2 (Trưởng phòng)', () => {
    const workflow3Steps = {
      steps: [
        {
          stepOrder: 1,
          stepName: 'Chuyên viên phòng CTCT-QLSV-KN kiểm tra',
          role: ROLES.PHONG_ASSISTANT,
          allowSign: false,
          requiresSignature: false,
        },
        {
          stepOrder: 2,
          stepName: 'Trưởng phòng CTCT-QLSV-KN ký nháy',
          role: ROLES.DEPARTMENT_HEAD,
          allowSign: true,
          requiresSignature: true,
        },
        {
          stepOrder: 3,
          stepName: 'Phó Hiệu trưởng ký số',
          role: ROLES.VICE_PRINCIPAL,
          allowSign: true,
          requiresSignature: true,
        },
      ],
    };

    const bySpecialist = resolveBulkIssueAutoAdvance(workflow3Steps, {
      id: 'user-specialist-1',
      role: ROLES.PHONG_ASSISTANT,
    });
    expect(bySpecialist.shouldAutoAdvance).toBe(true);
    expect(bySpecialist.completedStep.role).toBe(ROLES.PHONG_ASSISTANT);
    expect(bySpecialist.nextStepOrder).toBe(2);
    expect(bySpecialist.nextStep.role).toBe(ROLES.DEPARTMENT_HEAD);

    const byAdmin = resolveBulkIssueAutoAdvance(workflow3Steps, {
      id: 'user-admin-1',
      role: ROLES.ADMIN,
    });
    expect(byAdmin.shouldAutoAdvance).toBe(true);
    expect(byAdmin.nextStepOrder).toBe(2);

    // Quy trình 2 bước (Trưởng phòng → Phó Hiệu trưởng): giữ nguyên Bước 1
    const workflow2Steps = {
      steps: [
        { stepOrder: 1, stepName: 'Trưởng phòng', role: ROLES.DEPARTMENT_HEAD, requiresSignature: true },
        { stepOrder: 2, stepName: 'Phó Hiệu trưởng', role: ROLES.VICE_PRINCIPAL, requiresSignature: true },
      ],
    };
    const res2 = resolveBulkIssueAutoAdvance(workflow2Steps, {
      id: 'user-specialist-1',
      role: ROLES.PHONG_ASSISTANT,
    });
    expect(res2.shouldAutoAdvance).toBe(false);
    expect(res2.nextStepOrder).toBe(1);
    expect(res2.nextStep.role).toBe(ROLES.DEPARTMENT_HEAD);

    // Bước 1 yêu cầu ký số: không tự động bỏ qua
    const workflowStep1Sign = {
      steps: [
        { stepOrder: 1, stepName: 'Chuyên viên ký', role: ROLES.PHONG_ASSISTANT, requiresSignature: true },
        { stepOrder: 2, stepName: 'Trưởng phòng', role: ROLES.DEPARTMENT_HEAD, requiresSignature: true },
      ],
    };
    const resSign = resolveBulkIssueAutoAdvance(workflowStep1Sign, {
      id: 'user-specialist-1',
      role: ROLES.PHONG_ASSISTANT,
    });
    expect(resSign.shouldAutoAdvance).toBe(false);
    expect(resSign.nextStepOrder).toBe(1);

    // Quy trình chỉ có 1 bước: không tự động kết thúc
    const workflow1Step = {
      steps: [
        { stepOrder: 1, stepName: 'Chuyên viên', role: ROLES.PHONG_ASSISTANT, requiresSignature: false },
      ],
    };
    const res1 = resolveBulkIssueAutoAdvance(workflow1Step, {
      id: 'user-specialist-1',
      role: ROLES.PHONG_ASSISTANT,
    });
    expect(res1.shouldAutoAdvance).toBe(false);
    expect(res1.nextStepOrder).toBe(1);
  });
});
