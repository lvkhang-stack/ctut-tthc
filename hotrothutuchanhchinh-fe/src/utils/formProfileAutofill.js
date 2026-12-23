import {
  applyBangMaToFormData,
  resolveTrinhDoFromNganh,
  resolveTrainingSchedule,
} from '../constants/nvqsBangMa';
import {
  computeMonthsStudied,
  computeStudentStudyYear,
  DEFAULT_STEM_TUITION_VND,
  findStemMajorMeta,
  formatVndAmount,
} from '../constants/stemLoan';

const normalizeKey = (value) =>
    String(value || '')
        .replace(/^%/, '')
        .trim()
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_|_$/g, '');

const todayDisplay = () => new Date().toLocaleDateString('vi-VN');
const currentDay = () => String(new Date().getDate()).padStart(2, '0');
const currentMonth = () => String(new Date().getMonth() + 1).padStart(2, '0');
const currentYear = () => String(new Date().getFullYear());

/** Năm học dạng 2025-2026 (tháng ≥ 8 → năm hiện tại–năm sau). */
const currentAcademicYear = () => {
    const y = new Date().getFullYear();
    const m = new Date().getMonth() + 1;
    return m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
};

/** Chuẩn hoá ngày hồ sơ → mm/yyyy (dùng cho thời gian nhập học / tốt nghiệp). */
const toMonthYearDisplay = (value) => {
    if (!value) return '';
    const s = String(value).trim();
    const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) return `${dmy[2].padStart(2, '0')}/${dmy[3]}`;
    const my = s.match(/^(\d{1,2})\/(\d{4})$/);
    if (my) return `${my[1].padStart(2, '0')}/${my[2]}`;
    const iso = s.match(/^(\d{4})-(\d{2})/);
    if (iso) return `${iso[2]}/${iso[1]}`;
    return s;
};

const splitHoTen = (fullName) => {
    const parts = String(fullName || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!parts.length) return { ho: '', ten: '' };
    if (parts.length === 1) return { ho: '', ten: parts[0] };
    return {
        ho: parts.slice(0, -1).join(' '),
        ten: parts[parts.length - 1],
    };
};

const monthIndex = (value) => {
    const raw = String(value || '').trim();
    const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) return Number(dmy[3]) * 12 + Number(dmy[2]);
    const my = raw.match(/^(\d{1,2})\/(\d{4})$/);
    if (my) return Number(my[2]) * 12 + Number(my[1]);
    const iso = raw.match(/^(\d{4})-(\d{2})/);
    if (iso) return Number(iso[1]) * 12 + Number(iso[2]);
    return null;
};

/** Số tháng từ nhập học đến ra trường (theo tháng/năm). */
export const calcSoThangHoc = (nhapHoc, raTruong) => {
    const start = monthIndex(nhapHoc);
    const end = monthIndex(raTruong);
    if (start == null || end == null || end < start) return '';
    return String(end - start);
};

const CHECKED_MARK = '☑';
const EMPTY_MARK = '☐';

const normViText = (value) =>
    String(value || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd');

const DEFAULT_FULL_COURSE_MONTHS = 52;

const parseMoneyDigits = (value) => {
    const digits = String(value ?? '').replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
};

/** Chuẩn hóa Khóa về năm vào trường 4 chữ số (VD: K26 hoặc nhập học 09/2026 → 2026). */
export const resolveEnrollmentYear = (khoaHoc, startRaw = '') => {
    const startMatch = String(startRaw || '').match(/(19|20)\d{2}/);
    if (startMatch) return startMatch[0];
    const raw = String(khoaHoc || '').trim();
    if (!raw) return '';
    const year4 = raw.match(/(19|20)\d{2}/);
    if (year4) return year4[0];
    const shortK = raw.match(/^k?\s*(\d{2})$/i);
    if (shortK) return `20${shortK[1]}`;
    return raw;
};

/** Chuẩn hóa thời gian nghỉ học tạm thời QĐ 50: trống/0/"/" → "không có", số → "<n> tháng". */
export const formatQd50LeaveTime = (value) => {
    const raw = String(value ?? '').trim();
    const normalized = normViText(raw);
    if (!raw || raw === '/' || raw === '0' || normalized === 'khong co' || normalized === 'khong') {
        return 'không có';
    }
    if (/^\d+$/.test(raw)) {
        return `${Number(raw)} tháng`;
    }
    return raw;
};

/**
 * Tính số tháng đã học & tổng học phí đã nộp cho mẫu QĐ 50 dựa trên ngày nhập học
 * và thời gian toàn khóa học chuẩn 52 tháng (trừ số tháng bảo lưu nếu có).
 */
export const computeQd50TuitionFields = (formData = {}, profile = null, tuitionPerMonth = 0, now = new Date()) => {
    const startRaw =
        profile?.ngayVaoTruongDisplay ||
        profile?.ngayVaoTruong ||
        formData.THOI_GIAN_NHAP_HOC ||
        formData.NGAY_NHAP_HOC ||
        '';
    const startIdx = monthIndex(startRaw);
    const nowIdx = now.getFullYear() * 12 + (now.getMonth() + 1);
    const elapsedMonths =
        startIdx != null && nowIdx >= startIdx
            ? Math.min(DEFAULT_FULL_COURSE_MONTHS, Math.max(1, nowIdx - startIdx))
            : Math.min(
                DEFAULT_FULL_COURSE_MONTHS,
                Math.max(0, Number(String(formData.SO_THANG_DA_HOC || '').replace(/\D/g, '')) || 0),
            );

    const leaveMonthsRaw = String(formData.SO_THANG_BAO_LUU || '').trim();
    const leaveMonths =
        leaveMonthsRaw && leaveMonthsRaw !== '/'
            ? Math.max(0, Number(leaveMonthsRaw.replace(/\D/g, '')) || 0)
            : 0;

    const effectivePaidMonths = Math.max(0, Math.min(DEFAULT_FULL_COURSE_MONTHS, elapsedMonths - leaveMonths));
    const monthlyFee =
        Number(tuitionPerMonth) > 0
            ? Math.round(Number(tuitionPerMonth))
            : parseMoneyDigits(formData.HOC_PHI_THANG) || DEFAULT_STEM_TUITION_VND;

    return {
        SO_THANG_DA_HOC: elapsedMonths > 0 ? String(elapsedMonths) : '',
        HOC_PHI_THANG: formatVndAmount(monthlyFee),
        TONG_HOC_PHI_DA_NOP: effectivePaidMonths > 0 ? formatVndAmount(monthlyFee * effectivePaidMonths) : '0',
    };
};

/** Map lựa chọn UI → tick trên mẫu Word (QĐ 50/2026/QĐ-TTg & vay vốn cũ). */
export const applyVayVonDerivedFields = (formData = {}, profile = null, stemConfig = null) => {
    const next = { ...formData };
    const nhap = next.THOI_GIAN_NHAP_HOC || next.NGAY_NHAP_HOC || '';
    const ra = next.THOI_GIAN_TOT_NGHIEP || next.THOI_GIAN_RA_TRUONG || next.NAM_RA || '';
    const months = calcSoThangHoc(nhap, ra);
    if (months) next.SO_THANG_HOC = months;

    const ho = String(next.HO || '').trim();
    const ten = String(next.TEN || '').trim();
    const fullName = [ho, ten].filter(Boolean).join(' ') || String(next.HO_TEN || '').trim();
    if (fullName) next.HO_TEN_IN_HOA = fullName.toLocaleUpperCase('vi-VN');

    // QĐ 50: Giới tính Nam / Nữ
    if ('TICK_NAM' in next || 'TICK_NU' in next) {
        const g = normViText(next.GIOI_TINH || profile?.gender || profile?.genderDisplay || '');
        if (g === 'male' || g === 'nam') {
            next.TICK_NAM = CHECKED_MARK;
            next.TICK_NU = EMPTY_MARK;
        } else if (g === 'female' || g === 'nu') {
            next.TICK_NAM = EMPTY_MARK;
            next.TICK_NU = CHECKED_MARK;
        } else {
            next.TICK_NAM = EMPTY_MARK;
            next.TICK_NU = EMPTY_MARK;
        }
    }

    // QĐ 50: Trạng thái học tập (ô không chọn để khoảng trống)
    if ('TICK_DANG_HOC' in next || 'TICK_BAO_LUU' in next || 'TICK_TRANG_THAI_KHAC' in next) {
        const statusKey = normViText(next.TRANG_THAI_HOC_TAP || profile?.status || 'dang theo hoc').replace(/[^a-z0-9]/g, '');
        const customOther = String(next.TRANG_THAI_KHAC || '').trim();
        if (statusKey.includes('baoluu') || statusKey.includes('nghi')) {
            next.TICK_DANG_HOC = EMPTY_MARK;
            next.TICK_BAO_LUU = CHECKED_MARK;
            next.TICK_TRANG_THAI_KHAC = EMPTY_MARK;
            next.TRANG_THAI_KHAC = '';
        } else if (statusKey.includes('khac')) {
            next.TICK_DANG_HOC = EMPTY_MARK;
            next.TICK_BAO_LUU = EMPTY_MARK;
            next.TICK_TRANG_THAI_KHAC = CHECKED_MARK;
            if (!customOther || customOther === '/') next.TRANG_THAI_KHAC = '';
        } else {
            next.TICK_DANG_HOC = CHECKED_MARK;
            next.TICK_BAO_LUU = EMPTY_MARK;
            next.TICK_TRANG_THAI_KHAC = EMPTY_MARK;
            next.TRANG_THAI_KHAC = '';
        }

        // Khóa học ghi theo năm vào trường (VD: 2026 thay vì K26)
        if ('KHOA_HOC' in next) {
            const startRaw =
                profile?.ngayVaoTruongDisplay ||
                profile?.ngayVaoTruong ||
                next.THOI_GIAN_NHAP_HOC ||
                next.NGAY_NHAP_HOC ||
                '';
            const enrollmentYear = resolveEnrollmentYear(next.KHOA_HOC || profile?.khoaHoc, startRaw);
            if (enrollmentYear) next.KHOA_HOC = enrollmentYear;
        }

        // Tự tính Học phí/tháng (do Phòng cài đặt) & Tổng học phí đã nộp (theo ngày nhập học, tối đa 52 tháng)
        const tuitionCalc = computeQd50TuitionFields(
            next,
            profile,
            stemConfig?.defaultTuitionPerMonth || 0,
        );
        if ('HOC_PHI_THANG' in next) next.HOC_PHI_THANG = tuitionCalc.HOC_PHI_THANG;
        if ('SO_THANG_DA_HOC' in next && tuitionCalc.SO_THANG_DA_HOC) {
            next.SO_THANG_DA_HOC = tuitionCalc.SO_THANG_DA_HOC;
        }
        if ('TONG_HOC_PHI_DA_NOP' in next) {
            next.TONG_HOC_PHI_DA_NOP = tuitionCalc.TONG_HOC_PHI_DA_NOP;
        }
    }

    const doiTuong = normViText(next.THUOC_DOI_TUONG || '');
    if ('TICK_KHONG_MIEN_GIAM' in next || 'TICK_MO_COI' in next) {
        next.TICK_KHONG_MIEN_GIAM = CHECKED_MARK;
        next.TICK_GIAM_HOC_PHI = EMPTY_MARK;
        next.TICK_MIEN_HOC_PHI = EMPTY_MARK;

        const isFullOrphan = doiTuong === 'ca hai';
        next.TICK_MO_COI = isFullOrphan ? CHECKED_MARK : EMPTY_MARK;
        next.TICK_KHONG_MO_COI = isFullOrphan ? EMPTY_MARK : CHECKED_MARK;
    }

    return next;
};

/** placeholder chuẩn hóa → giá trị từ hồ sơ sinh viên */
const resolveProfileValue = (normalizedKey, profile) => {
    if (!profile || !normalizedKey) return '';

    const nganh = profile.nganh || '';
    const trinhDo =
        resolveTrinhDoFromNganh(nganh) ||
        profile.trinhDo ||
        '';
    const loaiHinh = profile.loaiHinhDaoTao || 'Chính quy';
    const schedule = resolveTrainingSchedule({
        khoaHoc: profile.khoaHoc,
        trinhDo,
        loaiHinhDaoTao: loaiHinh,
    });
    const { ho, ten } = splitHoTen(profile.fullName);
    const thoiGianNhapHoc =
        schedule?.thoiGianNhapHoc || toMonthYearDisplay(profile.ngayVaoTruongDisplay);
    const thoiGianTotNghiep =
        schedule?.thoiGianTotNghiep ||
        toMonthYearDisplay(profile.ngayRaTruongDisplay || profile.thoiGianTotNghiep);
    const soThangHoc = calcSoThangHoc(thoiGianNhapHoc, thoiGianTotNghiep);
    const stemMajor = findStemMajorMeta(nganh);
    const { yearLabel: namThuLabel } = computeStudentStudyYear(profile);
    const soThangDaHoc = computeMonthsStudied(profile);
    const defaultTuitionText = formatVndAmount(DEFAULT_STEM_TUITION_VND);

    const map = {
        MSSV: profile.maSV,
        MA_SV: profile.maSV,
        MASV: profile.maSV,
        STUDENT_ID: profile.maSV,
        MA_SINH_VIEN: profile.maSV,
        MA_SO_SINH_VIEN: profile.maSV,

        HO_TEN: profile.fullName,
        HOTEN: profile.fullName,
        HO_VA_TEN: profile.fullName,
        TEN_SINH_VIEN: profile.fullName,
        FULL_NAME: profile.fullName,
        HO: ho,
        TEN: ten,

        NGAY_SINH: profile.dateOfBirthDisplay,
        NGAYSINH: profile.dateOfBirthDisplay,
        DATE_OF_BIRTH: profile.dateOfBirthDisplay,
        NGAY_THANG_NAM_SINH: profile.dateOfBirthDisplay,

        NOI_SINH: profile.noiSinh,
        NOISINH: profile.noiSinh,

        HO_KHAU_THUONG_TRU: profile.diaChiThuongTru,
        HOKHAU: profile.diaChiThuongTru,
        DIA_CHI_THUONG_TRU: profile.diaChiThuongTru,
        HKTT: profile.diaChiThuongTru,

        DIA_CHI: profile.diaChiLienHe,
        DIA_CHI_LIEN_HE: profile.diaChiLienHe,
        DIA_CHI_HIEN_TAI: profile.diaChiLienHe,
        ADDRESS: profile.diaChiLienHe,

        LOP: profile.lopHoc || profile.lopName,
        LOP_HOC: profile.lopHoc || profile.lopName,
        TEN_LOP: profile.lopHoc || profile.lopName,

        KHOA: profile.khoaName,
        TEN_KHOA: profile.khoaName,

        BO_MON: profile.boMonName,
        TEN_BO_MON: profile.boMonName,

        NGANH: profile.nganh,
        TEN_NGANH: profile.nganh,

        CHUYEN_NGANH: profile.chuyenNganh,

        KHOA_HOC: profile.khoaHoc,

        NGAY_NHAP_HOC: profile.ngayVaoTruongDisplay,
        NGAY_VAO_TRUONG: profile.ngayVaoTruongDisplay,
        THOI_GIAN_NHAP_HOC: thoiGianNhapHoc,
        THOI_GIAN_TOT_NGHIEP: thoiGianTotNghiep,
        SO_THANG_HOC: soThangHoc,
        SO_THANG_HOC_TAI_TRUONG: soThangHoc,

        CCCD: profile.soCCCD,
        SO_CCCD: profile.soCCCD,
        CMND: profile.soCCCD,
        SO_CMND: profile.soCCCD,

        NOI_CAP: profile.noiCapCCCD,
        NOI_CAP_CCCD: profile.noiCapCCCD,

        SDT: profile.phone,
        DIEN_THOAI: profile.phone,
        SO_DIEN_THOAI: profile.phone,
        PHONE: profile.phone,

        EMAIL: profile.email,

        GIOI_TINH: profile.genderDisplay,
        GENDER: profile.genderDisplay,

        DAN_TOC: profile.danToc,
        TON_GIAO: profile.tonGiao,
        QUOC_TICH: profile.quocTich,
        KHU_VUC: profile.khuVuc,

        NGAY_CAP_CCCD: profile.ngayCapCCCDDisplay,

        CO_SO: profile.coSo,
        DIEN_DAO_TAO: profile.dienDaoTao,
        LOAI_HINH_DAO_TAO: loaiHinh,
        HE_DAO_TAO: profile.dienDaoTao || 'Đại học',
        TRINH_DO: trinhDo,
        MA_NGANH: stemMajor?.maNganh || '',
        NAM_THU: namThuLabel,
        SO_THANG_DA_HOC: soThangDaHoc,
        SO_THANG_BAO_LUU: '',
        HOC_PHI_THANG: defaultTuitionText,
        HO_TRO_TAI_CHINH: '',
        HOC_BONG: '',
        MIEN_GIAM_KHAC: '',
        HOC_PHI_CON_LAI: defaultTuitionText,
        THOI_GIAN_DAO_TAO: schedule?.thoiGianDaoTao || profile.thoiGianDaoTao || '',
        NAM_HOC: profile.namHoc || currentAcademicYear(),

        MA_HO_SO: profile.maHoSo,

        TEN_NGAN_HANG: profile.tenNganHang,
        TEN_CHI_NHANH: profile.tenChiNhanh,
        TEN_CHU_TAI_KHOAN: profile.tenChuTaiKhoan,
        SO_TAI_KHOAN: profile.soTaiKhoan,
        STK: profile.soTaiKhoan,

        HO_TEN_CHA: profile.hoTenCha,
        NAM_SINH_CHA: profile.namSinhCha,
        NGHE_NGHIEP_CHA: profile.ngheNgiepCha,
        SDT_CHA: profile.sdtCha,

        HO_TEN_ME: profile.hoTenMe,
        NAM_SINH_ME: profile.namSinhMe,
        NGHE_NGHIEP_ME: profile.ngheNgiepMe,
        SDT_ME: profile.sdtMe,

        NGAY_LAM_DON: currentDay(),
        NGAY_HIEN_TAI: todayDisplay(),
        NGAY_NAY: todayDisplay(),
        NGAY_GUI_DON: todayDisplay(),

        THANG_LAM_DON: currentMonth(),
        THANG_HIEN_TAI: currentMonth(),

        NAM_LAM_DON: currentYear(),
        NAM_HIEN_TAI: currentYear(),
    };

    const value = map[normalizedKey];
    if (value === undefined || value === null) return '';
    return String(value).trim();
};

const lookupValue = (placeHolder, moTa, profile) => {
    const keys = [normalizeKey(placeHolder), normalizeKey(moTa)].filter(Boolean);
    for (const key of keys) {
        const value = resolveProfileValue(key, profile);
        if (value) return value;
    }
    return '';
};

/**
 * Điền sẵn các trường đơn từ hồ sơ sinh viên khi placeholder/mô tả khớp.
 */
export const buildAutofilledFormData = (chiTiet = [], profile = null) => {
    const data = {};
    let filledCount = 0;

    chiTiet.forEach((item) => {
        const key = item.placeHolder;
        if (!key) return;

        const normalized = normalizeKey(key);

        if (key.includes('%') || normalized === 'TEN_NGUOI_KY') {
            data[key] = '';
            return;
        }

        const value = lookupValue(key, item.moTa, profile);
        data[key] = value;
        if (value) filledCount += 1;
    });

    const withBangMa = applyBangMaToFormData(data, { onlyExisting: true });
    const withDerived = applyVayVonDerivedFields(withBangMa, profile);
    let adjusted = filledCount;
    Object.keys(withDerived).forEach((key) => {
        if (withDerived[key] && !data[key]) adjusted += 1;
    });

    return { data: withDerived, filledCount: adjusted };
};

export const countAutofillableFields = (chiTiet = [], profile = null) => {
    if (!profile) return 0;
    return chiTiet.reduce((count, item) => {
        if (!item.placeHolder || item.placeHolder.includes('%')) return count;
        return lookupValue(item.placeHolder, item.moTa, profile) ? count + 1 : count;
    }, 0);
};
