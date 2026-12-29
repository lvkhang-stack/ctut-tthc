import React from 'react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { authApi } from '../services/authApi';
import { accountApi } from '../services/accountApi';
import { API_BASE_URL } from '../services/http';
import { submissionsApi } from '../services/submissionsApi';
import { profileApi } from '../services/profileApi';
import {
    applyVayVonDerivedFields,
    buildAutofilledFormData,
    formatQd50LeaveTime,
} from '../utils/formProfileAutofill';
import {
    createDigitalSignatureStampFile,
    renderDigitalSignatureStampDataUrl,
} from '../utils/digitalSignatureStamp';
import StudentSignModal from '../components/StudentSignModal';
import HandwrittenSignaturePad from '../components/HandwrittenSignaturePad';
import PdfPreview from '../components/PdfPreview';
import {
    applyBangMaToFormData,
    BANG_MA_TRIGGER_FIELDS,
    evaluateNvqsEligibility,
    PROFILE_LOCKED_FIELDS,
    resolveNvqsEligibilityKind,
    SYSTEM_DATE_LOCKED_FIELDS,
} from '../constants/nvqsBangMa';
import {
    applyStemDerivedFields,
    evaluateStemMajorEligibility,
    findStemMajorMeta,
    formatVndAmount,
    hasMixedThptCurricula,
    isStemEvidenceRequired,
    isThptRankEligible,
    isUniRankEligible,
    mapThptRankToCurriculum,
    parseVndAmount,
    resolveStemLoanKind,
    STEM_MAJORS_CTUT,
    STEM_SCORE_FIELDS,
    STEM_THPT_CURRICULA,
    STEM_THPT_RANK_GROUPS,
    STEM_TUITION_INPUT_FIELDS,
    STEM_UNI_RANK_OPTIONS,
    STEM_YEAR1_FIELDS,
    STEM_YEAR2_PLUS_FIELDS,
    validateStemAcademicEligibility,
} from '../constants/stemLoan';

const STUDENT_SMARTCA_ENABLED = import.meta.env.VITE_ENABLE_STUDENT_SMARTCA !== 'false';

const dataUrlToPngFile = async (dataUrl, fileName = 'chu-ky-sinh-vien.png') => {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], fileName, { type: blob.type || 'image/png' });
};
import {
    combinedDateFields,
    combinedDateGroups,
    combinedMonthYearFields,
    combinedMonthYearGroups,
    currentYear,
    dateDropdownFields,
    dateDropdownGroups,
    dateDropdownOptions,
    dateDropdownYearFields,
    displayDateInputFields,
    gioiTinhOptions,
    hocKyTamNghiOptions,
    internshipDateRangeFields,
    labelMapping,
    monthYearInputFields,
    numberFields,
    signaturePlaceholderFields,
    soQuyetDinhOptions,
    optionalPlaceholderFields,
    staffOnlyPlaceholderFields,
    thuocDoiTuongOptions,
} from '../constants/detailForm';

const getDaysInDateDropdownMonth = (month, year) => {
    const selectedMonth = Number(month);
    const selectedYear = Number(year) || currentYear;

    if (!selectedMonth) return 31;
    return new Date(selectedYear, selectedMonth, 0).getDate();
};

const getDateDropdownOptions = (fieldName, formData) => {
    if (!fieldName.startsWith('NGAY_')) return dateDropdownOptions[fieldName];

    const group = dateDropdownGroups[fieldName];
    const daysInMonth = getDaysInDateDropdownMonth(formData[group.month], formData[group.year]);
    return Array.from({ length: daysInMonth }, (_, index) => String(index + 1));
};

const getDateDropdownValue = (fieldName, value) => {
    if (!value) return '';
    if (dateDropdownYearFields.has(fieldName)) return String(value).replace(/\D/g, '');

    const numericValue = Number(String(value).replace(/\D/g, ''));
    return Number.isNaN(numericValue) ? '' : String(numericValue);
};

const toDateInputValue = (value) => {
    if (!value) return '';
    const dateValue = String(value).trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return dateValue;

    const match = dateValue.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) return '';

    const [, day, month, year] = match;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
};

const toDisplayDateValue = (value) => {
    if (!value) return '';

    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return value;

    const [, year, month, day] = match;
    return `${day}/${month}/${year}`;
};

const getCombinedDateValue = (data, group) => {
    const rawDay = String(data[group.day] || '');
    const rawMonth = String(data[group.month] || '');
    const year = String(data[group.year] || '');

    if (!rawDay || !rawMonth || year.length !== 4) return '';
    const day = rawDay.padStart(2, '0');
    const month = rawMonth.padStart(2, '0');
    return `${day}/${month}/${year}`;
};

const getCombinedDateGroup = (fieldName) => Object.values(combinedDateGroups)
    .find((group) => Object.values(group).includes(fieldName));

const getCombinedMonthYearValue = (data, group) => {
    const rawMonth = String(data[group.month] || '');
    const year = String(data[group.year] || '');

    if (!rawMonth || year.length !== 4) return '';
    return `${rawMonth.padStart(2, '0')}/${year}`;
};

const getCombinedMonthYearGroup = (fieldName) => Object.values(combinedMonthYearGroups)
    .find((group) => Object.values(group).includes(fieldName));

const toMonthInputValue = (value) => {
    if (!value) return '';
    const monthValue = String(value).trim();

    if (/^\d{4}-\d{2}$/.test(monthValue)) return monthValue;

    const monthYearMatch = monthValue.match(/^(\d{1,2})\/(\d{4})$/);
    if (monthYearMatch) {
        const [, month, year] = monthYearMatch;
        return `${year}-${month.padStart(2, '0')}`;
    }

    const dateMatch = monthValue.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dateMatch) {
        const [, , month, year] = dateMatch;
        return `${year}-${month.padStart(2, '0')}`;
    }

    return '';
};

const toDisplayMonthValue = (value) => {
    if (!value) return '';
    const monthValue = String(value).trim();

    const inputMatch = monthValue.match(/^(\d{4})-(\d{2})$/);
    if (inputMatch) {
        const [, year, month] = inputMatch;
        return `${month}/${year}`;
    }

    const dateMatch = monthValue.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dateMatch) {
        const [, , month, year] = dateMatch;
        return `${month.padStart(2, '0')}/${year}`;
    }

    const displayMatch = monthValue.match(/^(\d{1,2})\/(\d{4})$/);
    if (displayMatch) {
        const [, month, year] = displayMatch;
        return `${month.padStart(2, '0')}/${year}`;
    }

    return monthValue;
};

const isDateAfter = (firstDate, secondDate) => {
    const firstValue = toDateInputValue(firstDate);
    const secondValue = toDateInputValue(secondDate);

    return Boolean(firstValue && secondValue && firstValue > secondValue);
};

const getMonthYearOrderValue = (month, year) => {
    const monthValue = Number(month);
    const yearValue = Number(year);

    if (!monthValue || !yearValue) return null;
    return yearValue * 12 + monthValue;
};

const isStartMonthYearAfterOrEqualEnd = (data) => {
    const startValue = getMonthYearOrderValue(data.THANG_BAT_DAU, data.NAM_BAT_DAU);
    const endValue = getMonthYearOrderValue(data.THANG_KET_THUC, data.NAM_KET_THUC);

    return startValue !== null && endValue !== null && startValue >= endValue;
};

const isStudyPeriodInvalid = (data) => {
    const admission = toMonthInputValue(data.NGAY_NHAP_HOC);
    const graduation = toMonthInputValue(data.THOI_GIAN_RA_TRUONG);
    return Boolean(admission && graduation && admission >= graduation);
};

const shiftMonthInputValue = (value, amount) => {
    const normalized = toMonthInputValue(value);
    if (!normalized) return undefined;
    const [year, month] = normalized.split('-').map(Number);
    const shifted = new Date(year, month - 1 + amount, 1);
    return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
};

const DisplayDateInput = ({ name, value, min, max, onChange }) => {
    const [isPicking, setIsPicking] = useState(false);

    return (
        <input
            type={isPicking ? 'date' : 'text'}
            lang="vi-VN"
            name={name}
            className="detail-value-box"
            placeholder="dd/mm/yyyy"
            value={isPicking ? toDateInputValue(value) : value || ''}
            min={isPicking ? min : undefined}
            max={isPicking ? max : undefined}
            onFocus={() => setIsPicking(true)}
            onBlur={() => setIsPicking(false)}
            onChange={onChange}
            style={{ width: '100%' }}
        />
    );
};

const DisplayMonthYearInput = ({ name, value, min, max, onChange }) => {
    const [isPicking, setIsPicking] = useState(false);

    return (
        <input
            type={isPicking ? 'month' : 'text'}
            lang="vi-VN"
            name={name}
            className="detail-value-box"
            placeholder="mm/yyyy"
            value={isPicking ? toMonthInputValue(value) : toDisplayMonthValue(value)}
            min={isPicking ? min : undefined}
            max={isPicking ? max : undefined}
            onFocus={() => setIsPicking(true)}
            onBlur={() => setIsPicking(false)}
            onChange={onChange}
            style={{ width: '100%' }}
        />
    );
};

//Trang detail
export default function Detail({
    recordId,
    studentId,
    studentEmail,
    setCurrentPage,
    showAlert,
}) {
    //Lấy thông tin đơn theo id
    const [loaiDon, setLoaiDon] = useState(null);
    const [studentProfile, setStudentProfile] = useState(null);
    const [stemConfig, setStemConfig] = useState(null);
    const [evidenceFiles, setEvidenceFiles] = useState([]);
    const [inlineSignMethod, setInlineSignMethod] = useState('handwritten');
    const [inlineDrawnDataUrl, setInlineDrawnDataUrl] = useState(null);
    const [inlineUploadedSigFile, setInlineUploadedSigFile] = useState(null);
    const [inlineUploadedSigPreview, setInlineUploadedSigPreview] = useState('');
    const inlineUploadedSigPreviewRef = useRef('');
    inlineUploadedSigPreviewRef.current = inlineUploadedSigPreview;
    useEffect(() => () => {
        if (inlineUploadedSigPreviewRef.current) {
            URL.revokeObjectURL(inlineUploadedSigPreviewRef.current);
        }
    }, []);
    const [studentSmartCaId, setStudentSmartCaId] = useState('');
    const [smartCaSavedId, setSmartCaSavedId] = useState('');
    const [smartCaSaving, setSmartCaSaving] = useState(false);
    const [smartCaLiveConfigured, setSmartCaLiveConfigured] = useState(false);
    const pdfSectionRef = useRef(null);
    const [approvalSteps, setApprovalSteps] = useState([]);
    const [stepsLoading, setStepsLoading] = useState(true);
    const [stepsMissing, setStepsMissing] = useState(false);
    const [stepsError, setStepsError] = useState('');
    const [formData, setFormData] = useState({});
    const [studentEditableProfileFields, setStudentEditableProfileFields] = useState(() => new Set());
    const [missingFieldKeys, setMissingFieldKeys] = useState(() => new Set());
    const [cooldownStatus, setCooldownStatus] = useState(null);
    const [stemReapplyConfirmed, setStemReapplyConfirmed] = useState(false);
    const [stemAnnualConfirmed, setStemAnnualConfirmed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setStemReapplyConfirmed(false);
        setStemAnnualConfirmed(false);
        setCooldownStatus(null);

        (async () => {
            try {
                const [formRes, profile, loadedStemConfig, cooldownRes] = await Promise.all([
                    fetch(`${API_BASE_URL}/import-forms/${recordId}`).then((res) => res.json()),
                    profileApi.getMyProfile().catch(() => null),
                    submissionsApi.getStemLoanConfig().catch(() => null),
                    submissionsApi.checkCooldown(recordId).catch(() => null),
                ]);

                if (cancelled) return;
                if (cooldownRes) setCooldownStatus(cooldownRes);

                const loaiDonData = formRes.data;

                if (loaiDonData?.isActive === false) {
                    showAlert?.(
                        'Biểu mẫu đang khóa',
                        'Biểu mẫu này đang tạm ngưng hoạt động. Sinh viên chưa thể xem chi tiết hoặc nộp hồ sơ.',
                        'warning',
                    );
                    setCurrentPage?.('home');
                    return;
                }

                if (resolveNvqsEligibilityKind(loaiDonData)) {
                    const check = evaluateNvqsEligibility(loaiDonData, profile);
                    if (!check.allowed) {
                        showAlert?.(
                            'Không đủ điều kiện',
                            check.message || 'Bạn không đủ điều kiện sử dụng biểu mẫu này.',
                            'warning',
                        );
                        setCurrentPage?.('home');
                        return;
                    }
                }

                if (resolveStemLoanKind(loaiDonData)) {
                    const stemCheck = evaluateStemMajorEligibility(loaiDonData, profile);
                    if (!stemCheck.allowed) {
                        showAlert?.(
                            'Không thuộc đối tượng vay vốn STEM',
                            stemCheck.message || 'Ngành đào tạo của bạn không thuộc danh mục 17 ngành STEM theo Thông báo 125/TB-ĐHKTCN.',
                            'warning',
                        );
                        setCurrentPage?.('home');
                        return;
                    }
                }

                const { data: initData } = buildAutofilledFormData(
                    loaiDonData?.chiTiet || [],
                    profile,
                );
                const stemKindInit = resolveStemLoanKind(loaiDonData);
                const configuredTuitionText =
                    loadedStemConfig?.defaultTuitionPerMonth > 0
                        ? formatVndAmount(loadedStemConfig.defaultTuitionPerMonth)
                        : '';
                const hasQd50Fields = (loaiDonData?.chiTiet || []).some(
                    (c) => c?.placeHolder === 'TICK_DANG_HOC' || c?.placeHolder === 'TONG_HOC_PHI_DA_NOP',
                );

                const preparedInitData = stemKindInit
                    ? applyStemDerivedFields(
                        {
                            DOI_NGANH: 'khong',
                            STEM_Y1_CONDITION: 'thpt_rank',
                            STEM_THPT_CURRICULUM: 'gdpt2018',
                            ...initData,
                            ...(configuredTuitionText ? { HOC_PHI_THANG: configuredTuitionText } : {}),
                        },
                        { loaiDon: loaiDonData, studentProfile: profile, stemConfig: loadedStemConfig },
                    )
                    : hasQd50Fields
                        ? applyVayVonDerivedFields(
                            {
                                TRANG_THAI_HOC_TAP: 'dang_hoc',
                                ...initData,
                                HOC_PHI_THANG: '',
                                TONG_HOC_PHI_DA_NOP: '',
                            },
                            profile,
                            loadedStemConfig,
                        )
                        : initData;

                setLoaiDon(loaiDonData);
                setStudentProfile(profile);
                setStemConfig(loadedStemConfig);
                setEvidenceFiles([]);
                setFormData(preparedInitData);
                if (profile?.soCCCD) {
                    const digits = String(profile.soCCCD).replace(/\D/g, '');
                    if (digits.length >= 9) {
                        setStudentSmartCaId((prev) => prev || digits);
                    }
                }
                setStudentEditableProfileFields(new Set(
                    Object.keys(preparedInitData).filter(
                        (key) => PROFILE_LOCKED_FIELDS.has(key) && !String(preparedInitData[key] || '').trim(),
                    ),
                ));
                setMissingFieldKeys(new Set());
            } catch (err) {
                console.error(err);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [recordId, setCurrentPage, showAlert]);

    useEffect(() => {
        if (!recordId) return undefined;
        let cancelled = false;
        setStepsLoading(true);
        setStepsError('');

        submissionsApi
            .getFormSteps(recordId)
            .then((steps) => {
                if (cancelled) return;
                const list = Array.isArray(steps) ? steps : [];
                setApprovalSteps(list);
                setStepsMissing(list.length === 0);
            })
            .catch((err) => {
                if (cancelled) return;
                setApprovalSteps([]);
                setStepsMissing(false);
                setStepsError(err?.message || 'Không tải được quy trình phê duyệt');
            })
            .finally(() => {
                if (!cancelled) setStepsLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [recordId]);

    //Preview
    const [previewBlob, setPreviewBlob] = useState(null);
    const [previewId, setPreviewId] = useState('');
    const [previewLoading, setPreviewLoading] = useState(false);
    const [hasPreviewed, setHasPreviewed] = useState(false);
    const [previewModalOpen, setPreviewModalOpen] = useState(false);
    const previewRequestIdRef = useRef(0);
    const [submitPreparing, setSubmitPreparing] = useState(false);
    const [uploadLoading, setUploadLoading] = useState(false);
    const [signModalOpen, setSignModalOpen] = useState(false);
    const [savedSignatureUrl, setSavedSignatureUrl] = useState('');
    const requiresStudentSignature = loaiDon?.chiTiet?.some(
        (item) => item.placeHolder?.replace(/^%/, '') === 'CHU_KY_SV',
    ) || false;
    const requiresParentSignature = loaiDon?.chiTiet?.some(
        (item) => item.placeHolder?.replace(/^%/, '') === 'CHU_KY_PH',
    ) || false;
    const [smartCaCountdown, setSmartCaCountdown] = useState(0);
    const isSmartCaWaiting = uploadLoading && inlineSignMethod === 'smartca' && smartCaLiveConfigured;
    const formatSmartCaCountdown = (sec) => {
        const safe = Math.max(0, Math.floor(sec));
        return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
    };

    useEffect(() => {
        if (!isSmartCaWaiting) {
            setSmartCaCountdown(0);
            return undefined;
        }
        setSmartCaCountdown(300);
        const timer = window.setInterval(() => {
            setSmartCaCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [isSmartCaWaiting]);

    const isProcessing = previewLoading || submitPreparing || uploadLoading;
    const processingMessage = previewLoading
        ? 'Đang tạo PDF…'
        : uploadLoading
            ? isSmartCaWaiting
                ? `Đang chờ xác nhận ký số trên ứng dụng VNPT SmartCA (${formatSmartCaCountdown(smartCaCountdown)})…`
                : 'Đang nộp hồ sơ…'
            : 'Đang chuẩn bị nộp hồ sơ...';

    useEffect(() => {
        if (!isProcessing && !previewModalOpen) return undefined;

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const onKeyDown = (e) => {
            if (e.key === 'Escape' && previewModalOpen && !isProcessing) {
                setPreviewModalOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [isProcessing, previewModalOpen]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const [{ user }, providers] = await Promise.all([
                    authApi.ensureValidSession(),
                    accountApi.getSignatureProviders().catch(() => []),
                ]);
                if (cancelled) return;
                setSavedSignatureUrl(user?.signatureImageUrl || '');
                if (user?.smartCaUserId) {
                    setSmartCaSavedId(user.smartCaUserId);
                    setStudentSmartCaId(user.smartCaUserId);
                }
                const list = Array.isArray(providers) ? providers : [];
                const vnpt = list.find((p) => p.value === 'smartca_vnpt');
                setSmartCaLiveConfigured(Boolean(vnpt?.configured));
            } catch {
                if (!cancelled) setSavedSignatureUrl('');
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const stemInfo = loaiDon ? evaluateStemMajorEligibility(loaiDon, studentProfile) : null;
    const stemLoanKind = stemInfo?.kind || null;
    const isStemYear1 = stemLoanKind === 'stem_first' && (stemInfo?.studyYearNumber || 1) === 1;
    const isStemYear2Plus = stemLoanKind === 'stem_first' && (stemInfo?.studyYearNumber || 1) >= 2;
    const isStemMajorChanged = stemLoanKind === 'stem_annual' && formData.DOI_NGANH === 'co';
    const evidenceRequired = isStemEvidenceRequired({
        kind: stemLoanKind,
        studyYearNumber: stemInfo?.studyYearNumber,
    });
    const isQd50Form = Boolean(
        loaiDon?.chiTiet?.some((c) => c?.placeHolder === 'TICK_DANG_HOC' || c?.placeHolder === 'TONG_HOC_PHI_DA_NOP'),
    );
    const isFinanceTuitionForm = Boolean(
        loaiDon?.chiTiet?.some((c) => c?.placeHolder === 'TONG_HOC_PHI_DA_NOP'),
    );
    const isTuitionLockedByOffice = Boolean(
        isQd50Form || isFinanceTuitionForm || (stemLoanKind && stemConfig?.allowStudentEditTuition === false),
    );

    const stemY1Condition = formData.STEM_Y1_CONDITION || 'thpt_rank';
    const stemThptCurriculumKey =
        formData.STEM_THPT_CURRICULUM === 'ct2006' ? 'ct2006' : 'gdpt2018';
    const stemThptCurriculum = STEM_THPT_CURRICULA[stemThptCurriculumKey];

    const handleChangeStemCurriculum = (nextKey) => {
        const target = nextKey === 'ct2006' ? 'ct2006' : 'gdpt2018';
        setFormData((prev) => ({
            ...prev,
            STEM_THPT_CURRICULUM: target,
            XEP_LOAI_LOP_10: mapThptRankToCurriculum(prev.XEP_LOAI_LOP_10, target),
            XEP_LOAI_LOP_11: mapThptRankToCurriculum(prev.XEP_LOAI_LOP_11, target),
            XEP_LOAI_LOP_12: mapThptRankToCurriculum(prev.XEP_LOAI_LOP_12, target),
        }));
        invalidatePreview();
    };

    const handleSelectThptRank = (fieldKey, rankValue) => {
        setFormData((prev) => ({
            ...prev,
            [fieldKey]: rankValue,
        }));
        invalidatePreview();
    };

    const stemGrade12Stats = (() => {
        if (!isStemYear1 || stemY1Condition !== 'grade12_scores') return null;
        const subjects = [
            { key: 'DIEM_TOAN_12', label: 'Toán' },
            { key: 'DIEM_LY_12', label: 'Vật lí' },
            { key: 'DIEM_HOA_12', label: 'Hóa học' },
            { key: 'DIEM_SINH_12', label: 'Sinh học' },
        ];
        const parsed = subjects.map((s) => {
            const raw = String(formData[s.key] ?? '').trim().replace(',', '.');
            if (!raw) return { ...s, val: null };
            const n = Number(raw);
            return { ...s, val: Number.isFinite(n) && n >= 0 && n <= 10 ? n : Number.NaN };
        });
        if (parsed.some((p) => Number.isNaN(p.val))) return null;
        const mathVal = parsed[0].val;
        const provided = parsed.filter((p) => p.val !== null);
        if (mathVal === null || provided.length < 2) return null;
        const avg = provided.reduce((a, b) => a + b.val, 0) / provided.length;
        return {
            avg,
            count: provided.length,
            labels: provided.map((p) => p.label),
        };
    })();

    const shouldHideStemField = (placeHolder) => {
        if (!stemLoanKind) return false;
        // Các trường học lực Mục 2a / 2b của Phụ lục 1 đã được hiển thị trực tiếp ngay bên trong khung chọn Điều kiện
        if (stemLoanKind === 'stem_first') {
            if (STEM_YEAR1_FIELDS.has(placeHolder) || STEM_YEAR2_PLUS_FIELDS.has(placeHolder)) {
                return true;
            }
        }
        if (stemLoanKind === 'stem_annual' && !isStemMajorChanged && (placeHolder === 'NGANH_THAY_DOI' || placeHolder === 'MA_NGANH_THAY_DOI')) {
            return true;
        }
        return false;
    };

    const stemY1ThptStatus = (() => {
        if (!isStemYear1 || stemY1Condition !== 'thpt_rank') return null;
        const vals = [formData.XEP_LOAI_LOP_10, formData.XEP_LOAI_LOP_11, formData.XEP_LOAI_LOP_12];
        if (vals.some((v) => !String(v || '').trim())) return null;
        if (hasMixedThptCurricula(vals)) return false;
        return vals.every((v) => isThptRankEligible(v));
    })();

    const cleanSmartCaId = String(studentSmartCaId || '').replace(/\D/g, '');
    const isSmartCaIdValid = /^\d{9,13}$/.test(cleanSmartCaId);
    const resolvedStudentSignerName = String(
        formData.HO_TEN || formData.HO_VA_TEN || studentProfile?.fullName || '',
    ).trim();
    const digitalStampPreviewUrl =
        requiresStudentSignature && inlineSignMethod === 'smartca'
            ? renderDigitalSignatureStampDataUrl({
                  signerName: resolvedStudentSignerName || 'Người học',
                  smartCaUserId: cleanSmartCaId || 'Chưa nhập CCCD',
              })
            : '';

    const handleSaveStudentSmartCa = async () => {
        if (!isSmartCaIdValid) {
            toast.warning('Số CCCD/MST thuê bao VNPT SmartCA phải gồm 9–13 chữ số.');
            return;
        }
        try {
            setSmartCaSaving(true);
            const updated = await accountApi.verifySmartCa(cleanSmartCaId);
            setSmartCaSavedId(updated?.smartCaUserId || cleanSmartCaId);
            toast.success('Đã liên kết thuê bao VNPT SmartCA vào tài khoản sinh viên!');
        } catch (err) {
            toast.error(err.message || 'Không thể liên kết VNPT SmartCA');
        } finally {
            setSmartCaSaving(false);
        }
    };

    const resolveInlineStudentSignatureFile = async () => {
        if (!requiresStudentSignature) return null;
        if (inlineSignMethod === 'smartca') {
            if (!isSmartCaIdValid) return null;
            return createDigitalSignatureStampFile({
                signerName: resolvedStudentSignerName || 'Người học',
                smartCaUserId: cleanSmartCaId,
                providerLabel: 'VNPT SmartCA',
            });
        }
        if (inlineUploadedSigFile) return inlineUploadedSigFile;
        if (inlineDrawnDataUrl) return dataUrlToPngFile(inlineDrawnDataUrl);
        return null;
    };

    const buildSubmitFormData = ({ includeEvidence = false } = {}) => {
        const body = new FormData();
        // Gửi loaiDonId thay vì đường dẫn tuyệt đối templateFile (tránh lộ path server & tránh Apache ModSecurity WAF 403)
        if (loaiDon?._id) {
            body.append('loaiDonId', loaiDon._id);
        }
        body.append('tenDon', loaiDon.tenDon);
        let payload = applyVayVonDerivedFields(formData, studentProfile, stemConfig);
        if (stemLoanKind) {
            payload = applyStemDerivedFields(payload, { loaiDon, studentProfile, stemConfig });
        }
        // QĐ 50: Thời gian nghỉ học tạm thời để trống ghi "không có"; Trạng thái khác để trống ghi "/"
        if ('TICK_DANG_HOC' in payload) {
            if ('SO_THANG_BAO_LUU' in payload) {
                payload.SO_THANG_BAO_LUU = formatQd50LeaveTime(payload.SO_THANG_BAO_LUU);
            }
            if ('TRANG_THAI_KHAC' in payload && !String(payload.TRANG_THAI_KHAC || '').trim()) {
                payload.TRANG_THAI_KHAC = '/';
            }
        }
        Object.entries(payload).forEach(([key, value]) => {
            if (value === undefined || value === null) return;
            if (signaturePlaceholderFields.has(String(key).replace(/^%/, ''))) return;
            body.append(key, value);
        });
        if (includeEvidence && evidenceFiles.length) {
            evidenceFiles.forEach((file) => {
                body.append('MINH_CHUNG', file);
            });
        }
        if (studentId) body.append('studentId', studentId);
        if (studentEmail) body.append('submitterEmail', studentEmail);
        return body;
    };

    const getFieldValue = (item) => {
        const dataKey = item.placeHolder?.includes('%')
            ? item.placeHolder.replace(/^%/, '')
            : item.placeHolder;

        return formData[dataKey];
    };

    const isLockedProfileField = (placeHolder) => (
        PROFILE_LOCKED_FIELDS.has(placeHolder)
        && !studentEditableProfileFields.has(placeHolder)
    );

    const hasRequiredValue = (value) => {
        if (value instanceof File || value instanceof Blob) return true;
        if (Array.isArray(value)) return value.length > 0;
        return value !== undefined && value !== null && String(value).trim() !== '';
    };

    const validateRequiredFormData = () => {
        const missingItems = (loaiDon?.chiTiet || [])
            .filter((item) => item?.placeHolder)
            .filter((item) => !signaturePlaceholderFields.has(item.placeHolder.replace(/^%/, '')))
            .filter((item) => !staffOnlyPlaceholderFields.has(item.placeHolder.replace(/^%/, '')))
            .filter((item) => !optionalPlaceholderFields.has(item.placeHolder.replace(/^%/, '')))
            .filter((item) => !(
                isFinanceTuitionForm &&
                (item.placeHolder === 'HOC_PHI_THANG' || item.placeHolder === 'TONG_HOC_PHI_DA_NOP')
            ))
            .filter((item) => {
                const combinedDateGroup = getCombinedDateGroup(item.placeHolder);
                if (combinedDateGroup) {
                    const isMainField = item.placeHolder === combinedDateGroup.day;
                    const hasCompleteDate = Object.values(combinedDateGroup)
                        .every((fieldName) => hasRequiredValue(formData[fieldName]));
                    return isMainField && !hasCompleteDate;
                }
                const combinedMonthYearGroup = getCombinedMonthYearGroup(item.placeHolder);
                if (combinedMonthYearGroup) {
                    const isMainField = item.placeHolder === combinedMonthYearGroup.month;
                    const hasCompleteMonthYear = Object.values(combinedMonthYearGroup)
                        .every((fieldName) => hasRequiredValue(formData[fieldName]));
                    return isMainField && !hasCompleteMonthYear;
                }
                return !hasRequiredValue(getFieldValue(item));
            });

        if (missingItems.length) {
            const nextMissingFieldKeys = new Set(
                missingItems.map((item) => item.placeHolder.replace(/^%/, '')),
            );
            const missingFields = missingItems
                .map((item) => labelMapping[item.placeHolder] || item.moTa || item.placeHolder);
            setMissingFieldKeys(nextMissingFieldKeys);
            requestAnimationFrame(() => {
                document.querySelector('[data-field-error="true"]')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                });
            });
            const displayFields = missingFields.slice(0, 3).join(', ');
            const moreCount = missingFields.length - 3;
            toast.warning(
                `Vui lòng điền đầy đủ thông tin: ${displayFields}${moreCount > 0 ? ` và ${moreCount} trường khác` : ''}.`,
            );
            return false;
        }

        setMissingFieldKeys(new Set());

        // Kiểm tra định dạng (regex) cho các trường có dữ liệu
        const activePlaceholders = new Set(
            (loaiDon?.chiTiet || []).map((c) => c?.placeHolder?.replace(/^%/, '')).filter(Boolean),
        );
        const failFormat = (fieldKey, msg) => {
            setMissingFieldKeys(new Set([fieldKey]));
            requestAnimationFrame(() => {
                document.querySelector('[data-field-error="true"]')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                });
            });
            toast.warning(msg);
            return false;
        };

        const parseStrictDdMmYyyy = (raw) => {
            const str = String(raw || '').trim();
            const m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
            if (!m) return null;
            const d = Number(m[1]);
            const mo = Number(m[2]);
            const y = Number(m[3]);
            if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
            const dt = new Date(y, mo - 1, d);
            if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
            return dt;
        };

        if (activePlaceholders.has('TICK_DANG_HOC') && formData.TRANG_THAI_HOC_TAP === 'khac') {
            if (!String(formData.TRANG_THAI_KHAC || '').trim()) {
                return failFormat('TRANG_THAI_KHAC', 'Vui lòng ghi rõ trạng thái học tập khác.');
            }
        }

        if (activePlaceholders.has('NGAY_SINH') && String(formData.NGAY_SINH || '').trim()) {
            const dob = parseStrictDdMmYyyy(formData.NGAY_SINH);
            const now = new Date();
            if (!dob) {
                return failFormat('NGAY_SINH', 'Ngày sinh chưa đúng định dạng dd/mm/yyyy hợp lệ.');
            }
            const minYear = 1950;
            const maxYear = now.getFullYear() - 15;
            if (dob.getFullYear() < minYear || dob.getFullYear() > maxYear) {
                return failFormat(
                    'NGAY_SINH',
                    `Năm sinh phải nằm trong khoảng ${minYear} – ${maxYear}.`,
                );
            }
        }

        if (activePlaceholders.has('NGAY_CAP_CCCD') && String(formData.NGAY_CAP_CCCD || '').trim()) {
            const issued = parseStrictDdMmYyyy(formData.NGAY_CAP_CCCD);
            if (!issued || issued.getTime() > Date.now()) {
                return failFormat('NGAY_CAP_CCCD', 'Ngày cấp CCCD phải đúng định dạng dd/mm/yyyy và không ở tương lai.');
            }
        }

        for (const dateKey of ['NGAY_BD', 'NGAY_KT', 'NGAY_BAT_DAU', 'NGAY_KET_THUC', 'NGAY_HET_HAN']) {
            if (activePlaceholders.has(dateKey) && String(formData[dateKey] || '').trim()) {
                if (!parseStrictDdMmYyyy(formData[dateKey])) {
                    return failFormat(dateKey, `${labelMapping[dateKey] || dateKey} phải đúng định dạng dd/mm/yyyy hợp lệ.`);
                }
            }
        }

        if (activePlaceholders.has('CCCD') && String(formData.CCCD || '').trim()) {
            const cccd = String(formData.CCCD).trim();
            if (!/^(\d{9}|\d{12})$/.test(cccd)) {
                return failFormat('CCCD', 'Số CMND/CCCD phải gồm đúng 9 hoặc 12 chữ số.');
            }
        }

        for (const phoneKey of ['SDT', 'SO_DIEN_THOAI', 'SDT_PHU_HUYNH']) {
            if (activePlaceholders.has(phoneKey) && String(formData[phoneKey] || '').trim()) {
                const phoneVal = String(formData[phoneKey]).trim();
                if (!/^0\d{9}$/.test(phoneVal)) {
                    return failFormat(phoneKey, `${labelMapping[phoneKey] || 'Số điện thoại'} phải gồm đúng 10 chữ số và bắt đầu bằng số 0.`);
                }
            }
        }

        if (activePlaceholders.has('EMAIL') && String(formData.EMAIL || '').trim()) {
            const emailVal = String(formData.EMAIL).trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
                return failFormat('EMAIL', 'Địa chỉ Email chưa đúng định dạng.');
            }
        }

        if (activePlaceholders.has('SO_THANG_BAO_LUU') && String(formData.SO_THANG_BAO_LUU || '').trim()) {
            const leaveVal = String(formData.SO_THANG_BAO_LUU).trim();
            if (!/^\d{1,2}$/.test(leaveVal) || Number(leaveVal) > 60) {
                return failFormat('SO_THANG_BAO_LUU', 'Thời gian nghỉ học tạm thời (tháng) phải là số nguyên từ 0 đến 60.');
            }
        }

        if (isStudyPeriodInvalid(formData)) {
            toast.warning('Ngày nhập học phải trước thời gian ra trường.');
            return false;
        }

        if (cooldownStatus && cooldownStatus.allowed === false) {
            toast.warning(cooldownStatus.message || 'Hiện chưa thể nộp tiếp hồ sơ loại này.');
            return false;
        }

        if (stemLoanKind === 'stem_first' && stemInfo?.hasPreviousApprovedFirstLoan && !stemReapplyConfirmed) {
            toast.warning(
                'Vui lòng tích xác nhận việc nộp lại Phụ lục 1 (trường hợp trước đó chưa vay) trước khi tiếp tục.',
            );
            return false;
        }

        if (stemLoanKind === 'stem_annual' && stemInfo?.requiresFirstLoanConfirmation && !stemAnnualConfirmed) {
            toast.warning(
                'Vui lòng tích xác nhận đã được duyệt vay vốn STEM lần đầu (Phụ lục 1) trước khi tiếp tục.',
            );
            return false;
        }

        if (stemLoanKind) {
            const stemAcademic = validateStemAcademicEligibility({
                kind: stemLoanKind,
                studyYearNumber: stemInfo?.studyYearNumber,
                fields: formData,
            });
            if (!stemAcademic.valid) {
                if (stemAcademic.field) {
                    setMissingFieldKeys(new Set([stemAcademic.field]));
                    requestAnimationFrame(() => {
                        document.querySelector('[data-field-error="true"]')?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                        });
                    });
                }
                toast.warning(stemAcademic.message);
                return false;
            }
        }

        return true;
    };

    const scrollToFirstFieldError = () => {
        requestAnimationFrame(() => {
            document.querySelector('[data-field-error="true"]')?.scrollIntoView({
                behavior: 'smooth',
                block: 'center',
            });
        });
    };

    const validateAllSubmissionConstraints = () => {
        if (stepsMissing) {
            toast.warning('Biểu mẫu chưa có quy trình phê duyệt nên chưa thể xem trước hoặc nộp.');
            return false;
        }
        if (!validateRequiredFormData()) return false;

        if (evidenceRequired && evidenceFiles.length === 0) {
            setMissingFieldKeys(new Set(['MINH_CHUNG']));
            scrollToFirstFieldError();
            toast.warning(
                stemY1Condition === 'grade12_scores'
                    ? 'Vui lòng đính kèm minh chứng bảng điểm lớp 12 (PDF hoặc ảnh) trước khi xem trước PDF.'
                    : 'Sinh viên năm nhất vay vốn STEM bắt buộc tải lên minh chứng kết quả học tập 3 năm THPT (học bạ / bảng điểm, PDF hoặc ảnh) trước khi xem trước PDF.',
            );
            return false;
        }

        if (requiresStudentSignature) {
            if (inlineSignMethod === 'smartca') {
                if (!isSmartCaIdValid) {
                    setMissingFieldKeys(new Set(['CHU_KY_SV']));
                    scrollToFirstFieldError();
                    toast.warning('Vui lòng nhập số CCCD/MST thuê bao VNPT SmartCA hợp lệ (9–13 chữ số) trước khi xem trước PDF.');
                    return false;
                }
            } else if (!inlineUploadedSigFile && !inlineDrawnDataUrl) {
                setMissingFieldKeys(new Set(['CHU_KY_SV']));
                scrollToFirstFieldError();
                toast.warning('Vui lòng ký tay hoặc tải ảnh chữ ký Người học trước khi xem trước PDF.');
                return false;
            }
        }

        setMissingFieldKeys(new Set());
        return true;
    };

    const runPreviewRequest = async () => {
        if (!loaiDon) return;
        const previewRequestId = ++previewRequestIdRef.current;
        try {
            setHasPreviewed(false);
            setPreviewBlob(null);
            setPreviewId('');
            setPreviewLoading(true);

            const body = buildSubmitFormData();
            const inlineSigFile = await resolveInlineStudentSignatureFile();
            if (inlineSigFile) {
                body.set('CHU_KY_SV', inlineSigFile);
            }
            const { blob, previewId: nextPreviewId } = await submissionsApi.previewPdf(body);
            if (previewRequestId !== previewRequestIdRef.current) return;
            setPreviewBlob(blob);
            setPreviewId(nextPreviewId);
            setHasPreviewed(true);
            setPreviewModalOpen(true);
        } catch (err) {
            if (previewRequestId !== previewRequestIdRef.current) return;
            console.error(err);
            toast.error(err.message || 'Không thể tạo bản xem trước PDF');
        } finally {
            if (previewRequestId === previewRequestIdRef.current) {
                setPreviewLoading(false);
            }
        }
    };

    const handlePreview = async () => {
        if (!loaiDon) return;
        if (!validateAllSubmissionConstraints()) return;
        if (hasPreviewed && previewBlob) {
            setPreviewModalOpen(true);
            return;
        }
        await runPreviewRequest();
    };

    const handleSubmitClick = async () => {
        if (!validateAllSubmissionConstraints()) return;
        if (!hasPreviewed || !previewBlob) {
            toast.warning('Vui lòng xem trước PDF trước khi nộp hồ sơ.');
            return;
        }
        setSubmitPreparing(true);
        try {
            let user;
            try {
                const session = await authApi.ensureValidSession();
                user = session?.user;
            } catch (authErr) {
                toast.error(authErr?.message || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để nộp hồ sơ.');
                setCurrentPage('login');
                return;
            }

            if (requiresStudentSignature && inlineSignMethod === 'smartca') {
                if (!isSmartCaIdValid) {
                    toast.warning('Vui lòng nhập số CCCD/MST thuê bao VNPT SmartCA hợp lệ (9–13 chữ số) để ký số.');
                    return;
                }
                if (!requiresParentSignature) {
                    const digitalStampFile = await resolveInlineStudentSignatureFile();
                    await handleConfirmSignAndSubmit(digitalStampFile, null, {
                        reusePreview: true,
                        digitalSignature: {
                            provider: 'smartca_vnpt',
                            smartCaUserId: cleanSmartCaId,
                            visualAlreadyEmbedded: true,
                        },
                    });
                    return;
                }
            }
            const inlineSigFile = await resolveInlineStudentSignatureFile();
            if (requiresStudentSignature && !requiresParentSignature && inlineSigFile) {
                await handleConfirmSignAndSubmit(inlineSigFile, null, { reusePreview: true });
                return;
            }
            if (requiresStudentSignature || requiresParentSignature) {
                setSavedSignatureUrl(user?.signatureImageUrl || '');
                setSignModalOpen(true);
                return;
            }
            await handleConfirmSignAndSubmit();
        } catch (err) {
            console.error(err);
            toast.error(err?.message || 'Không thể chuẩn bị chữ ký hoặc gửi hồ sơ. Vui lòng thử lại.');
        } finally {
            setSubmitPreparing(false);
        }
    };

    const handleConfirmSignAndSubmit = async (studentSignatureFile, parentSignatureFile, signerMeta = {}) => {
        if (!loaiDon) return;
        if (!validateRequiredFormData()) return;

        const resolvedStudentName = String(
            signerMeta.studentName || formData.HO_TEN || formData.HO_VA_TEN || '',
        ).trim();
        const resolvedParentName = String(
            signerMeta.parentName
            || formData.TEN_PHU_HUYNH
            || formData.HO_TEN_PHU_HUYNH
            || formData.HO_TEN_CHA
            || formData.HO_TEN_ME
            || '',
        ).trim();

        try {
            setUploadLoading(true);
            const body = buildSubmitFormData({ includeEvidence: true });
            if (studentSignatureFile) body.set('CHU_KY_SV', studentSignatureFile);
            if (parentSignatureFile) body.set('CHU_KY_PH', parentSignatureFile);
            if (resolvedStudentName) body.set('TEN_KY_SV', resolvedStudentName);
            if (resolvedParentName) body.set('TEN_KY_PH', resolvedParentName);
            // Chỉ tái sử dụng previewId khi bản xem trước đã chứa đúng chữ ký này
            const canReusePreview = Boolean(signerMeta.reusePreview) || (!studentSignatureFile && !parentSignatureFile);
            const submitRes = await submissionsApi.generateWithSignature({
                formData: body,
                fileName: `${loaiDon.tenDon}.pdf`,
                signature: signerMeta.digitalSignature || undefined,
                previewId: canReusePreview ? previewId : '',
            });
            setSignModalOpen(false);
            const nextLabel =
                submitRes?.data?.currentStep?.stepName
                || submitRes?.data?.currentStep?.role
                || '';
            const sigSummary = submitRes?.data?.signatureSummary;
            const baseMsg = signerMeta.digitalSignature
                ? sigSummary?.padesEmbedded
                    ? 'Đã ký số VNPT SmartCA (PAdES) và nộp hồ sơ thành công!'
                    : 'Đã ký số VNPT SmartCA (chế độ thử nghiệm) và nộp hồ sơ thành công!'
                : studentSignatureFile
                    ? 'Đã ký tay và nộp hồ sơ thành công!'
                    : 'Đã nộp hồ sơ thành công!';
            toast.success(
                nextLabel
                    ? `${baseMsg} Hồ sơ đã được chuyển đến ${nextLabel}.`
                    : `${baseMsg} Hồ sơ đã được chuyển đến bước duyệt tiếp theo.`,
            );
            setCurrentPage('search');
        } catch (err) {
            console.error(err);
            toast.error(err.message || 'Nộp hồ sơ thất bại');
        } finally {
            setUploadLoading(false);
        }
    };

    //const record = records.find(r => r.id === recordId);

    // if (!record) {
    //     return (
    //         <main className="page-content-wrapper">
    //             <div className="content-container" style={{ textAlign: 'center', padding: '100px 0' }}>
    //                 <h2>Không tìm thấy thông tin hồ sơ</h2>
    //                 <p>Vui lòng quay lại danh sách tra cứu để chọn hồ sơ hợp lệ. {recordId}</p>
    //                 <a href="#search" className="btn btn-primary" onClick={(e) => { e.preventDefault(); setCurrentPage('search'); }}>Quay lại</a>
    //             </div>
    //         </main>
    //     );
    // }

    const invalidatePreview = () => {
        previewRequestIdRef.current += 1;
        setHasPreviewed(false);
        setPreviewLoading(false);
        setPreviewModalOpen(false);
        setPreviewId('');
        setPreviewBlob(null);
    };

    const clearMissingField = (fieldName) => {
        setMissingFieldKeys((current) => {
            if (!current.has(fieldName)) return current;
            const next = new Set(current);
            next.delete(fieldName);
            return next;
        });
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        if (SYSTEM_DATE_LOCKED_FIELDS.has(name)) return;
        invalidatePreview();
        clearMissingField(name);

        let finalValue = value.replace(/\s{2,}/g, " "); // Ngăn không cho cách khoảng trắng quá 1 lần

        if (displayDateInputFields.has(name)) {
            finalValue = toDisplayDateValue(value);
        }

        if (monthYearInputFields.has(name)) {
            finalValue = toDisplayMonthValue(value);
        }
        
        if (STEM_SCORE_FIELDS.has(name)) {
            const cleaned = value.replace(/[^0-9.,]/g, '').replace(/,/g, '.');
            const dotParts = cleaned.split('.');
            finalValue = (dotParts.length > 1 ? `${dotParts[0]}.${dotParts.slice(1).join('')}` : cleaned).slice(0, 5);
        } else if (STEM_TUITION_INPUT_FIELDS.has(name)) {
            finalValue = value.replace(/[^\d.,]/g, '').slice(0, 20);
        } else if (name === 'SO_THANG_DA_HOC' || name === 'SO_THANG_BAO_LUU') {
            finalValue = value.replace(/\D/g, '').slice(0, 2);
        } else if (!displayDateInputFields.has(name) && !monthYearInputFields.has(name) && numberFields.includes(name)) {
            finalValue = value.replace(/\D/g, ""); // Chỉ giữ lại các ký tự số
            if (name === "SDT" || name === "SO_DIEN_THOAI" || name === "SDT_PHU_HUYNH") {
                finalValue = finalValue.slice(0, 10);
            } else if (name === "CCCD") {
                finalValue = finalValue.slice(0, 12);
            }
            else if (name === "SO_HOC_KY_TAM_NGHI" || name === "SO_HOC_KY_BAO_LUU" || name === "NGAY_CAP" || name === "THANG_CAP" || name === "SO_QUYET_DINH") {
                finalValue = finalValue.slice(0, 2);
            } else if (name === "SO_TAI_KHOAN") {
                finalValue = finalValue.slice(0, 20);
            } else if (name === "SO_THE") {
                finalValue = finalValue.slice(0, 12);
            } else if (name === "THOI_GIAN_RA_TRUONG" || name === "NAM_CAP") {
                finalValue = finalValue.slice(0, 4);
            }
        } else if (name === "HO_TEN") {
            finalValue = finalValue.replace(/[^\p{L}\s]/gu, "").slice(0, 40);
        } else if (name === "NGANH" || name === "KHOA" || name === "LOP") {
            // Cho phép tên ngành/khoa/lớp có dấu, gạch ngang, số (VD: Tài chính - Ngân hàng 2022)
            finalValue = finalValue.replace(/[^\p{L}0-9\s\-./]/gu, "").slice(0, 80);
        } else if (name === "NAM_HOC") {
            finalValue = value.replace(/[^\d\-]/g, "").slice(0, 9);
        } else if (name === "NOI_CAP_CCCD" || name === "NOI_CAP" || name === "THOI_GIAN_DAO_TAO" || name === "TRINH_DO" || name === "LOAI_HINH_DAO_TAO") {
            finalValue = finalValue.replace(/[^\p{L}0-9\s\-.,/]/gu, "").slice(0, 120);
        } else if (name === "GIOI_TINH") {
            finalValue = finalValue.replace(/[^\p{L}\s]/gu, "").slice(0, 3); // Chỉ cho phép chữ và giới hạn 3 ký tự
        }
        else if (name === "MSSV") {
            finalValue = value.replace(/[^a-zA-Z0-9]/g, "").slice(0, 15);
        } else if (name === "HE_DAO_TAO") {
            finalValue = finalValue.replace(/[^\p{L}0-9\s\-./]/gu, "").slice(0, 40);
        } else if (name === "NOI_SINH" || name === "XA_PHUONG_THUONG_TRU" || name === "TINH_THANH_THUONG_TRU") {
            // Cho phép số và dấu câu trong địa danh (VD: Phường 1, Ấp 2, TP. Cần Thơ)
            finalValue = finalValue.replace(/[^\p{L}0-9\s\-.,/()]/gu, "").slice(0, 80);
        } else if (name === "HO_KHAU_THUONG_TRU" || name === "DON_VI_THUC_TAP") {
            finalValue = finalValue.replace(/[^\p{L}0-9\s\-.,/()]/gu, "").slice(0, 150);
        } else if (name === "HOAN_CANH_GIA_DINH" || name === "LY_DO") {
            finalValue = finalValue.replace(/[^\p{L}0-9\s\-.,/():;!?'"\n]/gu, "").slice(0, 300);
        }
        else if (name === "EMAIL") {
            finalValue = value.replace(/[^a-zA-Z0-9@._-]/g, "").slice(0, 80);
        }

        setFormData((prev) => {
            let next = {
                ...prev,
                [name]: finalValue,
            };

            const internshipDateRule = internshipDateRangeFields[name];
            if (internshipDateRule?.type === 'start' && isDateAfter(next[name], next[internshipDateRule.partner])) {
                next[internshipDateRule.partner] = '';
                toast.warning('Ngày kết thúc phải sau ngày bắt đầu.');
            }

            if (internshipDateRule?.type === 'end' && isDateAfter(next[internshipDateRule.partner], next[name])) {
                toast.warning('Ngày kết thúc phải sau ngày bắt đầu.');
                return prev;
            }

            if (
                [
                    'THUOC_DOI_TUONG',
                    'THOI_GIAN_NHAP_HOC',
                    'THOI_GIAN_TOT_NGHIEP',
                    'NGAY_NHAP_HOC',
                    'THOI_GIAN_RA_TRUONG',
                    'SO_THANG_BAO_LUU',
                    'TRANG_THAI_HOC_TAP',
                    'TRANG_THAI_KHAC',
                ].includes(name)
            ) {
                next = applyVayVonDerivedFields(next, studentProfile, stemConfig);
            }

            if (['NGAY_NHAP_HOC', 'THOI_GIAN_RA_TRUONG'].includes(name) && isStudyPeriodInvalid(next)) {
                toast.warning('Ngày nhập học phải trước thời gian ra trường.');
                if (name === 'NGAY_NHAP_HOC') {
                    next.THOI_GIAN_RA_TRUONG = '';
                } else {
                    return prev;
                }
            }

            if (name === "THANG_CAP" || name === "NAM_CAP") {
                const group = dateDropdownGroups[name];
                const maxDay = getDaysInDateDropdownMonth(next[group.month], next[group.year]);
                const selectedDay = Number(getDateDropdownValue(group.day, next[group.day]));

                if (selectedDay > maxDay) {
                    next[group.day] = String(maxDay);
                }
            }

            if (stemLoanKind && (STEM_TUITION_INPUT_FIELDS.has(name) || name === 'DOI_NGANH' || name === 'NGANH_THAY_DOI')) {
                if (name === 'NGANH_THAY_DOI') {
                    const matched = findStemMajorMeta(finalValue);
                    if (matched) next.MA_NGANH_THAY_DOI = matched.maNganh;
                }
                if (name === 'DOI_NGANH' && finalValue !== 'co') {
                    next.NGANH_THAY_DOI = '';
                    next.MA_NGANH_THAY_DOI = '';
                }
                next = applyStemDerivedFields(next, { loaiDon, studentProfile, stemConfig });
            }

            if (BANG_MA_TRIGGER_FIELDS.has(name)) {
                return applyBangMaToFormData(next, { onlyExisting: true });
            }

            return next;
        });
    };

    const handleCombinedDateChange = (group, e) => {
        if (SYSTEM_DATE_LOCKED_FIELDS.has(group?.day)) return;
        const [year = '', month = '', day = ''] = e.target.value.split('-');
        invalidatePreview();
        clearMissingField(group.day);
        setFormData((prev) => ({
            ...prev,
            [group.day]: day ? String(Number(day)) : '',
            [group.month]: month ? String(Number(month)) : '',
            [group.year]: year,
        }));
    };

    const handleCombinedMonthYearChange = (group, e) => {
        const [year = '', month = ''] = e.target.value.split('-');
        invalidatePreview();
        clearMissingField(group.month);
        setFormData((prev) => {
            const next = {
                ...prev,
                [group.month]: month ? String(Number(month)) : '',
                [group.year]: year,
            };

            if (!isStartMonthYearAfterOrEqualEnd(next)) return next;

            toast.warning('Thời gian kết thúc phải sau thời gian bắt đầu.');
            if (group.month === 'THANG_BAT_DAU') {
                next.THANG_KET_THUC = '';
                next.NAM_KET_THUC = '';
                return next;
            }
            return prev;
        });
    };

    return (
        <main className="page-content-wrapper detail-page" aria-busy={isProcessing}>
            {isProcessing && (
                <div className="detail-loading-overlay" role="status" aria-live="assertive">
                    <div className="detail-loading-card">
                        <span className="detail-loading-spinner" aria-hidden="true" />
                        <strong>{processingMessage}</strong>
                    </div>
                </div>
            )}
            <div className="content-container">
                <div className="detail-back-nav">
                    <button
                        type="button"
                        className="btn btn-secondary detail-back-button"
                        onClick={() => {
                            if (window.history.state?.app) {
                                window.history.back();
                                return;
                            }
                            setCurrentPage('home');
                        }}
                    >
                        <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
                        <span>Quay về trang trước</span>
                    </button>
                </div>

                <section className="stepper-progress-card">
                    <h4 style={{ margin: '0 0 20px', fontSize: '1rem', color: '#334155' }}>
                        <i className="fa-solid fa-list-check" style={{ marginRight: 8 }} />
                        Các bước phê duyệt
                    </h4>
                    {stepsLoading ? (
                        <p style={{ margin: 0, color: '#64748b' }}>Đang tải quy trình của biểu mẫu...</p>
                    ) : stepsError ? (
                        <p style={{ margin: 0, color: '#64748b' }}>{stepsError}</p>
                    ) : stepsMissing ? (
                        <p style={{ margin: 0, color: '#64748b' }}>
                            Biểu mẫu chưa có quy trình phê duyệt. Bạn chưa thể nộp hồ sơ này.
                        </p>
                    ) : (
                        <div className="stepper-container" id="stepperContainer">
                            {[
                                {
                                    key: 'student-submit',
                                    stepName: 'Sinh viên nộp hồ sơ',
                                    roleLabel: 'Bước hiện tại',
                                    state: 'current',
                                },
                                ...approvalSteps.map((step) => ({
                                    key: step.stepOrder,
                                    stepName: step.stepName,
                                    roleLabel:
                                        step.roleLabel && !String(step.stepName || '').includes(step.roleLabel)
                                            ? step.roleLabel
                                            : '',
                                    state: 'upcoming',
                                })),
                            ].map((step, index) => (
                                <React.Fragment key={step.key}>
                                    {index > 0 && (
                                        <div className={index === 1 ? 'step-line active' : 'step-line'} />
                                    )}
                                    <div
                                        className={
                                            step.state === 'current'
                                                ? 'stepper-step active pulsing'
                                                : 'stepper-step'
                                        }
                                    >
                                        <div className="step-dot">
                                            <i
                                                className={
                                                    step.state === 'current'
                                                        ? 'fa-solid fa-file-signature'
                                                        : 'fa-solid fa-circle'
                                                }
                                            />
                                        </div>
                                        <div className="step-text">
                                            <span className="step-label">
                                                {step.stepName}
                                            </span>
                                            {step.roleLabel ? (
                                                <span className="step-role-sub">
                                                    {step.roleLabel}
                                                </span>
                                            ) : null}
                                        </div>
                                    </div>
                                </React.Fragment>
                            ))}
                        </div>
                    )}
                </section>

                {/* <p className="status-summary-text">
                    {getStatusSummaryText(record.status)}
                </p> */}

                {/* Single-column centered form layout (2-col internal field grid + Modal PDF Review) */}
                <div className="detail-single-layout">
                    <section className="form-details-column">
                        <div className="card-box">
                            <h4 className="card-box-title">
                                <i className="fa-solid fa-file-waveform"></i> {loaiDon?.tenDon || ''}
                            </h4>

                            <div className="detail-form-legend">
                                <i className="fa-solid fa-circle-info" aria-hidden="true" />
                                <span>
                                    Các trường có biểu tượng khóa (<i className="fa-solid fa-lock" style={{ fontSize: '0.72rem', color: '#64748b' }} />) được đồng bộ tự động từ hồ sơ sinh viên. Vui lòng kiểm tra và điền đầy đủ các mục có dấu <strong style={{ color: '#dc2626' }}>*</strong>.
                                </span>
                            </div>

                            {cooldownStatus && cooldownStatus.allowed === false && (
                                <div
                                    role="alert"
                                    style={{
                                        margin: '0 0 16px',
                                        padding: '12px 14px',
                                        borderRadius: 8,
                                        background: '#fef2f2',
                                        border: '1px solid #fecaca',
                                        color: '#991b1b',
                                        fontSize: '0.88rem',
                                        lineHeight: 1.5,
                                    }}
                                >
                                    <div style={{ fontWeight: 700, marginBottom: 4 }}>
                                        <i className="fa-solid fa-clock" style={{ marginRight: 6 }} />
                                        Chưa thể nộp mới loại giấy này
                                    </div>
                                    <div>{cooldownStatus.message}</div>
                                </div>
                            )}

                            {stemLoanKind === 'stem_first' && stemInfo?.hasPreviousApprovedFirstLoan && (
                                <div
                                    style={{
                                        margin: '0 0 16px',
                                        padding: '12px 14px',
                                        borderRadius: 8,
                                        background: '#fffbeb',
                                        border: '1px solid #fde68a',
                                        color: '#92400e',
                                        fontSize: '0.86rem',
                                        lineHeight: 1.5,
                                    }}
                                >
                                    <div style={{ fontWeight: 700, marginBottom: 6 }}>
                                        <i className="fa-solid fa-circle-info" style={{ marginRight: 6 }} />
                                        Lưu ý về Phụ lục 1 (Vay vốn STEM lần đầu)
                                    </div>
                                    <div style={{ marginBottom: 8 }}>
                                        Hệ thống ghi nhận bạn đã từng được cấp Phụ lục 1
                                        {stemInfo.lastApprovedStemFirstLoanAt
                                            ? ` vào ngày ${new Date(stemInfo.lastApprovedStemFirstLoanAt).toLocaleDateString('vi-VN')}`
                                            : ''}
                                        . Nếu trước đó <strong>chưa đi vay</strong> hoặc ngân hàng yêu cầu nộp mới hồ sơ lần đầu, bạn có thể tiếp tục nộp Phụ lục 1. Nếu <strong>đã vay</strong> và cần xác nhận gia hạn hằng năm, vui lòng chọn mẫu <strong>Phụ lục 2</strong>.
                                    </div>
                                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                        <input
                                            type="checkbox"
                                            checked={stemReapplyConfirmed}
                                            onChange={(e) => setStemReapplyConfirmed(e.target.checked)}
                                            style={{ marginTop: 3 }}
                                        />
                                        <span>Tôi xác nhận trước đó chưa giải ngân vay vốn STEM và cần xin cấp lại Phụ lục 1.</span>
                                    </label>
                                </div>
                            )}

                            {stemLoanKind === 'stem_annual' && stemInfo?.requiresFirstLoanConfirmation && (
                                <div
                                    style={{
                                        margin: '0 0 16px',
                                        padding: '12px 14px',
                                        borderRadius: 8,
                                        background: '#eff6ff',
                                        border: '1px solid #bfdbfe',
                                        color: '#1e3a8a',
                                        fontSize: '0.86rem',
                                        lineHeight: 1.5,
                                    }}
                                >
                                    <div style={{ fontWeight: 700, marginBottom: 6 }}>
                                        <i className="fa-solid fa-file-circle-check" style={{ marginRight: 6 }} />
                                        Xác nhận đối tượng sử dụng Phụ lục 2 (Gia hạn hằng năm)
                                    </div>
                                    <div style={{ marginBottom: 8 }}>
                                        Phụ lục 2 chỉ áp dụng cho sinh viên từ năm thứ 2 trở lên <strong>đã được vay vốn STEM lần đầu</strong> (bằng Phụ lục 1 trên hệ thống hoặc bản giấy trước đây). Nếu đây là lần đầu tiên xin vay vốn STEM, vui lòng chuyển sang mẫu <strong>Phụ lục 1</strong>.
                                    </div>
                                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                        <input
                                            type="checkbox"
                                            checked={stemAnnualConfirmed}
                                            onChange={(e) => setStemAnnualConfirmed(e.target.checked)}
                                            style={{ marginTop: 3 }}
                                        />
                                        <span>Tôi xác nhận đã được vay vốn STEM lần đầu và cần giấy xác nhận gia hạn hằng năm (Phụ lục 2).</span>
                                    </label>
                                </div>
                            )}

                            {stemLoanKind && stemInfo?.majorMeta && (
                                <div
                                    style={{
                                        margin: '0 0 16px',
                                        padding: '10px 14px',
                                        borderRadius: 8,
                                        background: '#eff6ff',
                                        border: '1px solid #bfdbfe',
                                        fontSize: '0.85rem',
                                        color: '#1e3a8a',
                                        display: 'flex',
                                        flexWrap: 'wrap',
                                        gap: '6px 16px',
                                        alignItems: 'center',
                                    }}
                                >
                                    <span>
                                        <i className="fa-solid fa-graduation-cap" style={{ marginRight: 6 }} />
                                        Ngành STEM: <strong>{stemInfo.majorMeta.maNganh} — {stemInfo.majorMeta.tenNganh}</strong>
                                    </span>
                                    {stemConfig?.defaultTuitionPerMonth ? (
                                        <span>
                                            Học phí ({stemConfig.academicYear}):{' '}
                                            <strong>{formatVndAmount(stemConfig.defaultTuitionPerMonth)} đ/tháng</strong>
                                        </span>
                                    ) : null}
                                </div>
                            )}

                            {isStemYear1 && (
                                <div
                                    style={{
                                        margin: '0 0 16px',
                                        padding: '14px',
                                        borderRadius: 8,
                                        background: '#f8fafc',
                                        border: '1px solid #cbd5e1',
                                    }}
                                >
                                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a', marginBottom: 10 }}>
                                        Mục 2a — Chọn 1 trong 2 điều kiện vay vốn (HSSV năm nhất):
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                        <div
                                            style={{
                                                padding: '10px 12px',
                                                borderRadius: 8,
                                                background: stemY1Condition === 'thpt_rank' ? '#ffffff' : 'transparent',
                                                border: `1px solid ${stemY1Condition === 'thpt_rank' ? '#3b82f6' : '#e2e8f0'}`,
                                            }}
                                        >
                                            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: '0.87rem' }}>
                                                <input
                                                    type="radio"
                                                    name="STEM_Y1_CONDITION"
                                                    value="thpt_rank"
                                                    checked={stemY1Condition === 'thpt_rank'}
                                                    onChange={handleChange}
                                                    style={{ marginTop: 3 }}
                                                />
                                                <span>
                                                    <strong>Điều kiện 1:</strong> Xếp loại kết quả học tập cả <strong>03 năm học THPT</strong> (lớp 10, 11, 12) đạt từ mức <strong>Khá trở lên</strong>
                                                </span>
                                            </label>

                                            {stemY1Condition === 'thpt_rank' && (
                                                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #cbd5e1' }}>
                                                    <div
                                                        style={{
                                                            display: 'flex',
                                                            flexWrap: 'wrap',
                                                            alignItems: 'center',
                                                            justifyContent: 'space-between',
                                                            gap: 8,
                                                            marginBottom: 10,
                                                        }}
                                                    >
                                                        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                                                            Chương trình học THPT:
                                                        </span>
                                                        <div
                                                            style={{
                                                                display: 'inline-flex',
                                                                flexWrap: 'wrap',
                                                                padding: 3,
                                                                borderRadius: 8,
                                                                background: '#f1f5f9',
                                                                border: '1px solid #e2e8f0',
                                                                gap: 4,
                                                                maxWidth: '100%',
                                                            }}
                                                        >
                                                            {Object.values(STEM_THPT_CURRICULA).map((cur) => {
                                                                const active = stemThptCurriculumKey === cur.key;
                                                                return (
                                                                    <button
                                                                        key={cur.key}
                                                                        type="button"
                                                                        onClick={() => handleChangeStemCurriculum(cur.key)}
                                                                        style={{
                                                                            padding: '6px 10px',
                                                                            borderRadius: 6,
                                                                            border: 'none',
                                                                            cursor: 'pointer',
                                                                            fontSize: '0.78rem',
                                                                            fontWeight: active ? 700 : 500,
                                                                            background: active ? '#2563eb' : 'transparent',
                                                                            color: active ? '#ffffff' : '#475569',
                                                                            transition: 'all 0.15s ease',
                                                                        }}
                                                                    >
                                                                        {cur.label}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>

                                                    <div
                                                        style={{
                                                            display: 'grid',
                                                            gridTemplateColumns: 'repeat(auto-fit, minmax(min(155px, 100%), 1fr))',
                                                            gap: 10,
                                                        }}
                                                    >
                                                        {[
                                                            { key: 'XEP_LOAI_LOP_10', label: 'Lớp 10 (THPT)' },
                                                            { key: 'XEP_LOAI_LOP_11', label: 'Lớp 11 (THPT)' },
                                                            { key: 'XEP_LOAI_LOP_12', label: 'Lớp 12 (THPT)' },
                                                        ].map(({ key, label }) => {
                                                            const currentVal = formData[key] || '';
                                                            return (
                                                                <div
                                                                    key={key}
                                                                    style={{
                                                                        display: 'flex',
                                                                        flexDirection: 'column',
                                                                        gap: 6,
                                                                        padding: '8px 10px',
                                                                        borderRadius: 8,
                                                                        background: '#f8fafc',
                                                                        border: '1px solid #e2e8f0',
                                                                    }}
                                                                >
                                                                    <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                                                                        {label}
                                                                    </span>
                                                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                                                                        {stemThptCurriculum.eligibleRanks.map((rank) => {
                                                                            const selected = currentVal === rank;
                                                                            return (
                                                                                <button
                                                                                    key={rank}
                                                                                    type="button"
                                                                                    onClick={() => handleSelectThptRank(key, rank)}
                                                                                    style={{
                                                                                        padding: '8px 10px',
                                                                                        minHeight: 38,
                                                                                        borderRadius: 6,
                                                                                        border: `1.5px solid ${selected ? '#2563eb' : '#cbd5e1'}`,
                                                                                        background: selected ? '#eff6ff' : '#ffffff',
                                                                                        color: selected ? '#1d4ed8' : '#334155',
                                                                                        fontWeight: selected ? 700 : 500,
                                                                                        fontSize: '0.84rem',
                                                                                        cursor: 'pointer',
                                                                                        transition: 'all 0.15s ease',
                                                                                    }}
                                                                                >
                                                                                    {selected ? `✓ ${rank}` : rank}
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>

                                                    <div style={{ marginTop: 8, fontSize: '0.78rem', color: '#64748b' }}>
                                                        Chọn đúng mức ghi trên học bạ THPT. Nếu có năm học dưới mức Khá, vui lòng chuyển sang <strong>Điều kiện 2</strong> bên dưới.
                                                    </div>

                                                    {stemY1ThptStatus === true && (
                                                        <div
                                                            style={{
                                                                marginTop: 8,
                                                                padding: '6px 10px',
                                                                borderRadius: 6,
                                                                fontSize: '0.82rem',
                                                                fontWeight: 600,
                                                                background: '#ecfdf5',
                                                                color: '#065f46',
                                                                border: '1px solid #a7f3d0',
                                                            }}
                                                        >
                                                            ✓ Đạt Điều kiện 1 ({stemThptCurriculum.shortLabel}: Lớp 10 {formData.XEP_LOAI_LOP_10} • Lớp 11 {formData.XEP_LOAI_LOP_11} • Lớp 12 {formData.XEP_LOAI_LOP_12})
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        <div
                                            style={{
                                                padding: '10px 12px',
                                                borderRadius: 8,
                                                background: stemY1Condition === 'grade12_scores' ? '#ffffff' : 'transparent',
                                                border: `1px solid ${stemY1Condition === 'grade12_scores' ? '#3b82f6' : '#e2e8f0'}`,
                                            }}
                                        >
                                            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: '0.87rem' }}>
                                                <input
                                                    type="radio"
                                                    name="STEM_Y1_CONDITION"
                                                    value="grade12_scores"
                                                    checked={stemY1Condition === 'grade12_scores'}
                                                    onChange={handleChange}
                                                    style={{ marginTop: 3 }}
                                                />
                                                <span>
                                                    <strong>Điều kiện 2:</strong> Điểm trung bình năm <strong>lớp 12 THPT</strong> của 4 môn <strong>Toán, Vật lí, Hóa học, Sinh học</strong> đạt từ <strong>8,0 điểm trở lên</strong>
                                                </span>
                                            </label>

                                            {stemY1Condition === 'grade12_scores' && (
                                                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #cbd5e1' }}>
                                                    <div
                                                        style={{
                                                            display: 'grid',
                                                            gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))',
                                                            gap: 10,
                                                        }}
                                                    >
                                                        {[
                                                            { key: 'DIEM_TOAN_12', label: 'Điểm TB Toán (lớp 12)' },
                                                            { key: 'DIEM_LY_12', label: 'Điểm TB Vật lí (lớp 12)' },
                                                            { key: 'DIEM_HOA_12', label: 'Điểm TB Hóa học (lớp 12)' },
                                                            { key: 'DIEM_SINH_12', label: 'Điểm TB Sinh học (lớp 12)' },
                                                        ].map(({ key, label }) => (
                                                            <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                                                                    {label}
                                                                </span>
                                                                <input
                                                                    type="text"
                                                                    inputMode="decimal"
                                                                    name={key}
                                                                    className="detail-value-box"
                                                                    placeholder="VD: 8.5"
                                                                    value={formData[key] || ''}
                                                                    onChange={handleChange}
                                                                    style={{ width: '100%' }}
                                                                />
                                                            </div>
                                                        ))}
                                                    </div>

                                                    <div style={{ marginTop: 8, fontSize: '0.78rem', color: '#64748b' }}>
                                                        Nhập điểm TB cả năm lớp 12 môn Toán và các môn có học trong tổ hợp CT GDPT 2018 (môn không học để trống).
                                                    </div>

                                                    {stemGrade12Stats !== null && (
                                                        <div
                                                            style={{
                                                                marginTop: 8,
                                                                padding: '6px 10px',
                                                                borderRadius: 6,
                                                                fontSize: '0.82rem',
                                                                fontWeight: 600,
                                                                background: stemGrade12Stats.avg >= 8 ? '#ecfdf5' : '#fef2f2',
                                                                color: stemGrade12Stats.avg >= 8 ? '#065f46' : '#991b1b',
                                                                border: `1px solid ${stemGrade12Stats.avg >= 8 ? '#a7f3d0' : '#fecaca'}`,
                                                            }}
                                                        >
                                                            Điểm TB {stemGrade12Stats.count} môn lớp 12 ({stemGrade12Stats.labels.join(', ')}): {stemGrade12Stats.avg.toFixed(2)} —{' '}
                                                            {stemGrade12Stats.avg >= 8 ? '✓ Đạt Điều kiện 2 (≥ 8,00)' : '✕ Chưa đạt Điều kiện 2 (< 8,00)'}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {isStemYear2Plus && (
                                <div
                                    style={{
                                        margin: '0 0 16px',
                                        padding: '14px',
                                        borderRadius: 8,
                                        background: '#f8fafc',
                                        border: '1px solid #cbd5e1',
                                    }}
                                >
                                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a', marginBottom: 6 }}>
                                        Mục 2b — Điều kiện vay vốn (HSSV từ năm thứ hai trở đi)
                                    </div>
                                    <div style={{ fontSize: '0.83rem', color: '#475569', marginBottom: 10 }}>
                                        Nhập kết quả năm học liền kề trước (yêu cầu xếp loại từ <strong>Giỏi</strong> trở lên).
                                    </div>
                                    <div
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))',
                                            gap: 10,
                                        }}
                                    >
                                        <div
                                            data-field-error={missingFieldKeys.has('DIEM_TB_NAM_TRUOC') ? 'true' : undefined}
                                            className={missingFieldKeys.has('DIEM_TB_NAM_TRUOC') ? 'detail-group-error' : undefined}
                                            style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                                        >
                                            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                                                Điểm TB các môn năm học liền kề trước
                                                <span className="detail-required-star" aria-hidden="true">*</span>
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                name="DIEM_TB_NAM_TRUOC"
                                                className="detail-value-box"
                                                placeholder="Nhập điểm TB (thang 4 hoặc thang 10)"
                                                value={formData.DIEM_TB_NAM_TRUOC || ''}
                                                onChange={handleChange}
                                                style={{ width: '100%' }}
                                            />
                                        </div>
                                        <div
                                            data-field-error={missingFieldKeys.has('XEP_LOAI_NAM_TRUOC') ? 'true' : undefined}
                                            className={missingFieldKeys.has('XEP_LOAI_NAM_TRUOC') ? 'detail-group-error' : undefined}
                                            style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                                        >
                                            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                                                Xếp loại học tập năm học liền kề trước
                                                <span className="detail-required-star" aria-hidden="true">*</span>
                                            </span>
                                            <div className="lam-don-dropdown">
                                                <i className="fa-solid fa-award lam-don-dropdown-icon" />
                                                <select
                                                    name="XEP_LOAI_NAM_TRUOC"
                                                    className="detail-value-box lam-don-dropdown-select"
                                                    value={formData.XEP_LOAI_NAM_TRUOC || ''}
                                                    onChange={handleChange}
                                                >
                                                    <option value="">-- Chọn xếp loại (ĐH) --</option>
                                                    {STEM_UNI_RANK_OPTIONS.map((rank) => (
                                                        <option key={rank} value={rank}>
                                                            {rank}
                                                        </option>
                                                    ))}
                                                </select>
                                                <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                            </div>
                                        </div>
                                    </div>
                                    {formData.XEP_LOAI_NAM_TRUOC && (
                                        <div
                                            style={{
                                                marginTop: 10,
                                                padding: '6px 10px',
                                                borderRadius: 6,
                                                fontSize: '0.83rem',
                                                fontWeight: 600,
                                                background: isUniRankEligible(formData.XEP_LOAI_NAM_TRUOC) ? '#ecfdf5' : '#fef2f2',
                                                color: isUniRankEligible(formData.XEP_LOAI_NAM_TRUOC) ? '#065f46' : '#991b1b',
                                                border: `1px solid ${isUniRankEligible(formData.XEP_LOAI_NAM_TRUOC) ? '#a7f3d0' : '#fecaca'}`,
                                            }}
                                        >
                                            {isUniRankEligible(formData.XEP_LOAI_NAM_TRUOC)
                                                ? '✓ Đạt điều kiện Mục 2b (xếp loại năm học liền kề trước từ Giỏi trở lên)'
                                                : '✕ Chưa đạt điều kiện Mục 2b (yêu cầu xếp loại năm học liền kề trước từ Giỏi trở lên)'}
                                        </div>
                                    )}
                                </div>
                            )}

                            {stemLoanKind === 'stem_first' && (
                                <div
                                    data-field-error={missingFieldKeys.has('MINH_CHUNG') ? 'true' : undefined}
                                    className={`detail-group ${evidenceRequired && evidenceFiles.length === 0 ? 'detail-group-evidence' : ''}`}
                                    style={{
                                        margin: '0 0 16px',
                                        padding: '12px 14px',
                                        borderRadius: 8,
                                        background: missingFieldKeys.has('MINH_CHUNG')
                                            ? '#fef2f2'
                                            : evidenceRequired ? '#fffbeb' : '#f8fafc',
                                        border: `1.5px solid ${
                                            missingFieldKeys.has('MINH_CHUNG')
                                                ? '#dc2626'
                                                : evidenceRequired ? '#fcd34d' : '#e2e8f0'
                                        }`,
                                    }}
                                >
                                    <span className="detail-label" style={{ display: 'block', marginBottom: 8 }}>
                                        <i className="fa-solid fa-paperclip" style={{ marginRight: 6 }} />
                                        {evidenceRequired
                                            ? stemY1Condition === 'grade12_scores'
                                                ? 'Minh chứng bảng điểm lớp 12 (PDF/ảnh — Bắt buộc *)'
                                                : 'Minh chứng học bạ 3 năm THPT (PDF/ảnh — Bắt buộc *)'
                                            : 'Minh chứng kết quả học tập (tùy chọn)'}
                                    </span>
                                    <input
                                        type="file"
                                        accept=".pdf,image/jpeg,image/png,image/webp"
                                        multiple
                                        className="detail-value-box"
                                        style={{ width: '100%', background: '#fff' }}
                                        onChange={(e) => {
                                            const picked = Array.from(e.target.files || []);
                                            e.target.value = '';
                                            if (!picked.length) return;
                                            setMissingFieldKeys((prev) => {
                                                if (!prev.has('MINH_CHUNG')) return prev;
                                                const next = new Set(prev);
                                                next.delete('MINH_CHUNG');
                                                return next;
                                            });
                                            setEvidenceFiles((prev) => {
                                                const merged = [...prev];
                                                for (const f of picked) {
                                                    if (f.size > 25 * 1024 * 1024) {
                                                        toast.warning(`Tệp "${f.name}" vượt quá 25MB, vui lòng nén nhỏ hơn trước khi tải lên.`);
                                                        continue;
                                                    }
                                                    if (merged.length >= 5) {
                                                        toast.warning('Chỉ đính kèm tối đa 5 tệp minh chứng.');
                                                        break;
                                                    }
                                                    if (!merged.some((x) => x.name === f.name && x.size === f.size)) {
                                                        merged.push(f);
                                                    }
                                                }
                                                return merged;
                                            });
                                        }}
                                    />
                                    {evidenceFiles.length > 0 && (
                                        <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                                            {evidenceFiles.map((file, idx) => (
                                                <li
                                                    key={`${file.name}-${file.size}-${idx}`}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        gap: 8,
                                                        padding: '6px 10px',
                                                        borderRadius: 6,
                                                        background: '#fff',
                                                        border: '1px solid #e2e8f0',
                                                        fontSize: '0.84rem',
                                                        overflow: 'hidden',
                                                        maxWidth: '100%',
                                                    }}
                                                >
                                                    <span
                                                        title={`${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`}
                                                        style={{
                                                            flex: 1,
                                                            minWidth: 0,
                                                            overflow: 'hidden',
                                                            textOverflow: 'ellipsis',
                                                            whiteSpace: 'nowrap',
                                                        }}
                                                    >
                                                        <i className={`fa-solid ${file.type === 'application/pdf' ? 'fa-file-pdf' : 'fa-file-image'}`} style={{ marginRight: 6, color: '#0b5ed7' }} />
                                                        {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setEvidenceFiles((prev) => prev.filter((_, i) => i !== idx))}
                                                        style={{
                                                            border: 'none',
                                                            background: 'transparent',
                                                            color: '#dc2626',
                                                            cursor: 'pointer',
                                                            fontSize: '0.82rem',
                                                            fontWeight: 600,
                                                            flexShrink: 0,
                                                            whiteSpace: 'nowrap',
                                                        }}
                                                    >
                                                        Xóa
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}

                            {stemLoanKind === 'stem_annual' && (
                                <div className="detail-group">
                                    <span className="detail-label">
                                        Có thay đổi ngành, lĩnh vực đào tạo so với năm trước không?
                                    </span>
                                    <div className="lam-don-dropdown">
                                        <i className="fa-solid fa-shuffle lam-don-dropdown-icon" />
                                        <select
                                            name="DOI_NGANH"
                                            className="detail-value-box lam-don-dropdown-select"
                                            value={formData.DOI_NGANH || 'khong'}
                                            onChange={handleChange}
                                        >
                                            <option value="khong">Không thay đổi ngành</option>
                                            <option value="co">Có thay đổi ngành (chọn ngành STEM mới bên dưới)</option>
                                        </select>
                                        <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                    </div>
                                </div>
                            )}

                            {loaiDon?.chiTiet?.some((c) => c?.placeHolder === 'TICK_DANG_HOC') && (
                                <div
                                    className={`detail-group ${missingFieldKeys.has('TRANG_THAI_KHAC') ? 'detail-group-error' : ''}`}
                                    data-field-error={missingFieldKeys.has('TRANG_THAI_KHAC') || undefined}
                                >
                                    <span className="detail-label">
                                        Trạng thái học tập
                                        <span className="detail-required-star" aria-hidden="true">*</span>
                                    </span>
                                    <div className="lam-don-dropdown">
                                        <i className="fa-solid fa-user-graduate lam-don-dropdown-icon" />
                                        <select
                                            name="TRANG_THAI_HOC_TAP"
                                            className="detail-value-box lam-don-dropdown-select"
                                            value={formData.TRANG_THAI_HOC_TAP || 'dang_hoc'}
                                            onChange={handleChange}
                                        >
                                            <option value="dang_hoc">Đang theo học</option>
                                            <option value="bao_luu">Nghỉ học tạm thời</option>
                                            <option value="khac">Khác (ghi rõ)</option>
                                        </select>
                                        <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                    </div>
                                    {formData.TRANG_THAI_HOC_TAP === 'khac' && (
                                        <div className="detail-status-inline-extra">
                                            <label
                                                htmlFor="input-trang-thai-khac"
                                                className="detail-label"
                                                style={{ marginBottom: 6 }}
                                            >
                                                <span>Ghi rõ trạng thái học tập khác *</span>
                                            </label>
                                            <input
                                                id="input-trang-thai-khac"
                                                type="text"
                                                name="TRANG_THAI_KHAC"
                                                className="detail-value-box"
                                                value={formData.TRANG_THAI_KHAC || ''}
                                                onChange={handleChange}
                                                placeholder="VD: Đang chờ xét tốt nghiệp, tạm hoãn học tập..."
                                                maxLength={120}
                                                style={{ width: '100%' }}
                                            />
                                            {missingFieldKeys.has('TRANG_THAI_KHAC') && (
                                                <p className="detail-field-error-message">
                                                    Vui lòng ghi rõ trạng thái học tập khác.
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="detail-fields-grid">
                            {loaiDon?.chiTiet
                                ?.filter((item) => !signaturePlaceholderFields.has(item.placeHolder?.replace(/^%/, '')))
                                .filter((item) => !staffOnlyPlaceholderFields.has(item.placeHolder?.replace(/^%/, '')))
                                .filter((item) => !shouldHideStemField(item.placeHolder))
                                .filter((item) => item.placeHolder !== 'TRANG_THAI_KHAC')
                                .filter((item) => !combinedDateFields.has(item.placeHolder) || combinedDateGroups[item.placeHolder])
                                .filter((item) => !combinedMonthYearFields.has(item.placeHolder) || combinedMonthYearGroups[item.placeHolder])
                                .map((item) => {
                                    const isFullWidthField =
                                        [
                                            'HO_KHAU_THUONG_TRU',
                                            'NOI_TAM_TRU',
                                            'NOI_CAP_CCCD',
                                            'NOI_CAP',
                                            'DON_VI_THUC_TAP',
                                            'DON_VI_CONG_TAC',
                                            'LY_DO',
                                            'HOAN_CANH_GIA_DINH',
                                            'HOC_PHI_THANG',
                                            'HO_TRO_TAI_CHINH',
                                            'HOC_BONG',
                                            'MIEN_GIAM_KHAC',
                                            'HOC_PHI_CON_LAI',
                                            'TONG_HOC_PHI_DA_NOP',
                                            'SO_THANG_BAO_LUU',
                                        ].includes(item.placeHolder) || item.placeHolder.includes('%');
                                    const isSystemDateLocked = SYSTEM_DATE_LOCKED_FIELDS.has(item.placeHolder);
                                    const isAutoComputedReadOnly =
                                        item.placeHolder === 'HOC_PHI_CON_LAI' ||
                                        item.placeHolder === 'TONG_HOC_PHI_DA_NOP' ||
                                        item.placeHolder === 'MA_NGANH_THAY_DOI' ||
                                        (item.placeHolder === 'HOC_PHI_THANG' && isTuitionLockedByOffice);
                                    const isProfileReadOnly = isLockedProfileField(item.placeHolder);
                                    const isReadOnlyField = isSystemDateLocked || isAutoComputedReadOnly || isProfileReadOnly;
                                    const isRequiredEditable =
                                        !isReadOnlyField &&
                                        !optionalPlaceholderFields.has(item.placeHolder) &&
                                        !item.placeHolder.includes('%');
                                    const todayIso = new Date().toISOString().slice(0, 10);
                                    const maxDobIso = `${new Date().getFullYear() - 15}-12-31`;
                                    const systemDateDisplay = (() => {
                                        if (!isSystemDateLocked) return '';
                                        const group = combinedDateGroups[item.placeHolder];
                                        if (group) {
                                            const iso = getCombinedDateValue(formData, group);
                                            if (iso) return toDisplayDateValue(iso);
                                            const now = new Date();
                                            return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
                                        }
                                        return formData[item.placeHolder] || '';
                                    })();
                                    return (
                                <div
                                    className={`detail-group ${isFullWidthField ? 'detail-group-full' : ''} ${missingFieldKeys.has(item.placeHolder.replace(/^%/, '')) ? 'detail-group-error' : ''}`}
                                    data-field-error={missingFieldKeys.has(item.placeHolder.replace(/^%/, '')) || undefined}
                                    key={item._id}
                                >
                                    <span className="detail-label">
                                        {labelMapping[item.placeHolder] || item.moTa}
                                        {isRequiredEditable && (
                                            <span className="detail-required-star" aria-hidden="true">*</span>
                                        )}
                                    </span>

                                    {item.placeHolder.includes("%") ? (
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="detail-value-box"
                                            onChange={(e) => {
                                                invalidatePreview();
                                                clearMissingField(item.placeHolder.replace(/^%/, ''));
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    [item.placeHolder.replace(/^%/, '')]: e.target.files[0]
                                                }));
                                            }}
                                            style={{ width: '100%' }}
                                        />
                                    ) : isSystemDateLocked ? (
                                        <div className="detail-readonly-wrap">
                                            <input
                                                type="text"
                                                name={item.placeHolder}
                                                className="detail-value-box is-readonly"
                                                value={systemDateDisplay}
                                                readOnly
                                                title="Ngày lập đơn được khóa theo ngày hiện tại của hệ thống"
                                                style={{ width: '100%' }}
                                            />
                                            <i className="fa-solid fa-lock detail-readonly-icon" aria-hidden="true" />
                                        </div>
                                    ) : isProfileReadOnly ? (
                                        <div className="detail-readonly-wrap">
                                            <input
                                                type="text"
                                                name={item.placeHolder}
                                                className="detail-value-box is-readonly"
                                                value={formData[item.placeHolder] || ''}
                                                readOnly
                                                title="Dữ liệu đồng bộ từ hồ sơ sinh viên (liên hệ Phòng CTCT-QLSV-KN nếu cần cập nhật)"
                                                style={{ width: '100%' }}
                                            />
                                            <i className="fa-solid fa-lock detail-readonly-icon" aria-hidden="true" />
                                        </div>
                                    ) : combinedDateGroups[item.placeHolder] ? (
                                        <DisplayDateInput
                                            name={item.placeHolder}
                                            value={getCombinedDateValue(formData, combinedDateGroups[item.placeHolder])}
                                            onChange={(e) => handleCombinedDateChange(combinedDateGroups[item.placeHolder], e)}
                                        />
                                    ) : combinedMonthYearGroups[item.placeHolder] ? (
                                        <DisplayMonthYearInput
                                            name={item.placeHolder}
                                            value={getCombinedMonthYearValue(formData, combinedMonthYearGroups[item.placeHolder])}
                                            min={item.placeHolder === 'THANG_KET_THUC'
                                                ? shiftMonthInputValue(getCombinedMonthYearValue(formData, combinedMonthYearGroups.THANG_BAT_DAU), 1)
                                                : undefined}
                                            max={item.placeHolder === 'THANG_BAT_DAU'
                                                ? shiftMonthInputValue(getCombinedMonthYearValue(formData, combinedMonthYearGroups.THANG_KET_THUC), -1)
                                                : undefined}
                                            onChange={(e) => handleCombinedMonthYearChange(combinedMonthYearGroups[item.placeHolder], e)}
                                        />
                                    ) : displayDateInputFields.has(item.placeHolder) ? (
                                        <DisplayDateInput
                                            name={item.placeHolder}
                                            value={formData[item.placeHolder]}
                                            min={
                                                item.placeHolder === 'NGAY_SINH'
                                                    ? '1950-01-01'
                                                    : internshipDateRangeFields[item.placeHolder]?.type === 'end'
                                                        ? toDateInputValue(formData[internshipDateRangeFields[item.placeHolder].partner])
                                                        : undefined
                                            }
                                            max={
                                                item.placeHolder === 'NGAY_SINH'
                                                    ? maxDobIso
                                                    : item.placeHolder === 'NGAY_CAP_CCCD'
                                                        ? todayIso
                                                        : internshipDateRangeFields[item.placeHolder]?.type === 'start'
                                                            ? toDateInputValue(formData[internshipDateRangeFields[item.placeHolder].partner])
                                                            : undefined
                                            }
                                            onChange={handleChange}
                                        />
                                    ) : monthYearInputFields.has(item.placeHolder) ? (
                                        <DisplayMonthYearInput
                                            name={item.placeHolder}
                                            value={formData[item.placeHolder]}
                                            min={item.placeHolder === 'THOI_GIAN_RA_TRUONG'
                                                ? shiftMonthInputValue(formData.NGAY_NHAP_HOC, 1)
                                                : undefined}
                                            max={item.placeHolder === 'NGAY_NHAP_HOC'
                                                ? shiftMonthInputValue(formData.THOI_GIAN_RA_TRUONG, -1)
                                                : undefined}
                                            onChange={handleChange}
                                        />
                                    ) : dateDropdownFields.has(item.placeHolder) ? (
                                        <div className="lam-don-dropdown">
                                            <i className="fa-regular fa-calendar-days lam-don-dropdown-icon" />
                                            <select
                                                name={item.placeHolder}
                                                className="detail-value-box lam-don-dropdown-select"
                                                value={getDateDropdownValue(item.placeHolder, formData[item.placeHolder])}
                                                onChange={handleChange}
                                            >
                                                <option value="">Chọn {labelMapping[item.placeHolder]?.toLowerCase() || item.moTa}</option>
                                                {getDateDropdownOptions(item.placeHolder, formData).map((option) => (
                                                    <option key={option} value={option}>
                                                        {option}
                                                    </option>
                                                ))}
                                            </select>
                                            <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                        </div>
                                    ) : item.placeHolder === 'GIOI_TINH' ? (
                                        <div className="lam-don-dropdown">
                                            <i className="fa-solid fa-venus-mars lam-don-dropdown-icon" />
                                            <select
                                                name={item.placeHolder}
                                                className="detail-value-box lam-don-dropdown-select"
                                                value={formData[item.placeHolder] || ''}
                                                onChange={handleChange}
                                            >
                                                <option value="">Chọn giới tính</option>
                                                {gioiTinhOptions.map((gender) => (
                                                    <option key={gender} value={gender}>
                                                        {gender}
                                                    </option>
                                                ))}
                                            </select>
                                            <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                        </div>
                                    ) : item.placeHolder === 'THUOC_DOI_TUONG' ? (
                                        <div className="lam-don-dropdown">
                                            <i className="fa-solid fa-people-roof lam-don-dropdown-icon" />
                                            <select
                                                name={item.placeHolder}
                                                className="detail-value-box lam-don-dropdown-select"
                                                value={formData[item.placeHolder] || ''}
                                                onChange={handleChange}
                                            >
                                                <option value="">Chọn thuộc đối tượng</option>
                                                {thuocDoiTuongOptions.map((option) => (
                                                    <option key={option} value={option}>
                                                        {option}
                                                    </option>
                                                ))}
                                            </select>
                                            <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                        </div>
                                    ) : item.placeHolder === 'SO_HOC_KY_TAM_NGHI' || item.placeHolder === 'SO_HOC_KY_BAO_LUU' ? (
                                        <div className="lam-don-dropdown">
                                            <i className="fa-solid fa-list-ol lam-don-dropdown-icon" />
                                            <select
                                                name={item.placeHolder}
                                                className="detail-value-box lam-don-dropdown-select"
                                                value={formData[item.placeHolder] || ''}
                                                onChange={handleChange}
                                            >
                                                <option value="">Chọn {labelMapping[item.placeHolder]?.toLowerCase() || item.moTa}</option>
                                                {hocKyTamNghiOptions.map((semester) => (
                                                    <option key={semester} value={semester}>
                                                        {semester}
                                                    </option>
                                                ))}
                                            </select>
                                            <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                        </div>
                                    ) : item.placeHolder === 'SO_QUYET_DINH' ? (
                                        <div className="lam-don-dropdown">
                                            <i className="fa-solid fa-list-ol lam-don-dropdown-icon" />
                                            <select
                                                name={item.placeHolder}
                                                className="detail-value-box lam-don-dropdown-select"
                                                value={formData[item.placeHolder] || ''}
                                                onChange={handleChange}
                                            >
                                                <option value="">Chọn số quyết định</option>
                                                {soQuyetDinhOptions.map((number) => (
                                                    <option key={number} value={number}>
                                                        {number}
                                                    </option>
                                                ))}
                                            </select>
                                            <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                        </div>
                                     ) : ['XEP_LOAI_LOP_10', 'XEP_LOAI_LOP_11', 'XEP_LOAI_LOP_12'].includes(item.placeHolder) ? (
                                        <div className="lam-don-dropdown">
                                            <i className="fa-solid fa-award lam-don-dropdown-icon" />
                                            <select
                                                name={item.placeHolder}
                                                className="detail-value-box lam-don-dropdown-select"
                                                value={formData[item.placeHolder] || ''}
                                                onChange={handleChange}
                                            >
                                                <option value="">Chọn xếp loại học lực</option>
                                                {STEM_THPT_RANK_GROUPS.map((group) => (
                                                    <optgroup key={group.label} label={group.label}>
                                                        {group.options.map((opt) => (
                                                            <option key={`${group.label}-${opt.value}`} value={opt.value}>
                                                                {opt.label}
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                ))}
                                            </select>
                                            <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                        </div>
                                     ) : item.placeHolder === 'XEP_LOAI_NAM_TRUOC' ? (
                                        <div className="lam-don-dropdown">
                                            <i className="fa-solid fa-award lam-don-dropdown-icon" />
                                            <select
                                                name={item.placeHolder}
                                                className="detail-value-box lam-don-dropdown-select"
                                                value={formData[item.placeHolder] || ''}
                                                onChange={handleChange}
                                            >
                                                <option value="">Chọn xếp loại năm học liền kề trước</option>
                                                {STEM_UNI_RANK_OPTIONS.map((rank) => (
                                                    <option key={rank} value={rank}>
                                                        {rank}
                                                    </option>
                                                ))}
                                            </select>
                                            <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                        </div>
                                     ) : item.placeHolder === 'NGANH_THAY_DOI' ? (
                                        <div className="lam-don-dropdown">
                                            <i className="fa-solid fa-book-open lam-don-dropdown-icon" />
                                            <select
                                                name={item.placeHolder}
                                                className="detail-value-box lam-don-dropdown-select"
                                                value={formData[item.placeHolder] || ''}
                                                onChange={handleChange}
                                            >
                                                <option value="">Chọn ngành STEM mới</option>
                                                {STEM_MAJORS_CTUT.map((major) => (
                                                    <option key={major.maNganh} value={major.tenNganh}>
                                                        {major.maNganh} — {major.tenNganh}
                                                    </option>
                                                ))}
                                            </select>
                                            <i className="fa-solid fa-chevron-down lam-don-dropdown-caret" />
                                        </div>
                                     ) : item.placeHolder === 'HOC_PHI_CON_LAI' || item.placeHolder === 'TONG_HOC_PHI_DA_NOP' || item.placeHolder === 'MA_NGANH_THAY_DOI' || (item.placeHolder === 'HOC_PHI_THANG' && isTuitionLockedByOffice) ? (
                                        <div style={{ width: '100%' }}>
                                            {(() => {
                                                const isPendingFinanceField =
                                                    isFinanceTuitionForm &&
                                                    (item.placeHolder === 'HOC_PHI_THANG' || item.placeHolder === 'TONG_HOC_PHI_DA_NOP');
                                                return (
                                                    <>
                                                        <div className="detail-readonly-wrap">
                                                            <input
                                                                type="text"
                                                                name={item.placeHolder}
                                                                className="detail-value-box is-readonly"
                                                                value={
                                                                    isPendingFinanceField
                                                                        ? 'Chờ Phòng KH-TC xác nhận'
                                                                        : (formData[item.placeHolder] || '')
                                                                }
                                                                readOnly
                                                                title={
                                                                    isPendingFinanceField
                                                                        ? 'Phòng CTCT-QLSV-KN sẽ tổng hợp danh sách gửi Phòng KH-TC cập nhật số liệu học phí chính xác trước khi trình ký'
                                                                        : item.placeHolder === 'HOC_PHI_THANG'
                                                                            ? 'Mức học phí quy định do Phòng CTCT-QLSV-KN cập nhật vào khoảng tháng 8 hằng năm'
                                                                            : item.placeHolder === 'HOC_PHI_CON_LAI'
                                                                                ? 'Tự tính = Học phí quy định − (Hỗ trợ tài chính + Học bổng + Miễn giảm khác)'
                                                                                : undefined
                                                                }
                                                                style={{
                                                                    width: '100%',
                                                                    fontWeight: isPendingFinanceField ? 500 : 600,
                                                                    fontStyle: isPendingFinanceField ? 'italic' : 'normal',
                                                                    color: isPendingFinanceField ? '#64748b' : undefined,
                                                                }}
                                                            />
                                                            <i className="fa-solid fa-lock detail-readonly-icon" aria-hidden="true" />
                                                        </div>
                                                        {isPendingFinanceField && item.placeHolder === 'TONG_HOC_PHI_DA_NOP' && (
                                                            <div style={{ marginTop: 4, fontSize: '0.78rem', color: '#475569' }}>
                                                                Số liệu học phí sẽ được Phòng CTCT-QLSV-KN phối hợp Phòng KH-TC cập nhật vào Thứ 2 và Thứ 5 hằng tuần trước khi trình ký.
                                                            </div>
                                                        )}
                                                    </>
                                                );
                                            })()}
                                            {stemLoanKind && item.placeHolder === 'HOC_PHI_CON_LAI' && (() => {
                                                const gross = parseVndAmount(formData.HOC_PHI_THANG);
                                                const support = parseVndAmount(formData.HO_TRO_TAI_CHINH);
                                                const scholarship = parseVndAmount(formData.HOC_BONG);
                                                const other = parseVndAmount(formData.MIEN_GIAM_KHAC);
                                                const totalDeduct = support + scholarship + other;
                                                if (gross <= 0 || totalDeduct <= 0) return null;
                                                return (
                                                    <div style={{ marginTop: 4, fontSize: '0.78rem', color: '#475569' }}>
                                                        = {formatVndAmount(gross)} − ({formatVndAmount(support)} + {formatVndAmount(scholarship)} + {formatVndAmount(other)}) ={' '}
                                                        <strong>{formData.HOC_PHI_CON_LAI} đ/tháng</strong>
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                     ) : ['LY_DO', 'HOAN_CANH_GIA_DINH'].includes(item.placeHolder) ? (
                                         <div style={{ width: '100%' }}>
                                             <textarea
                                                 name={item.placeHolder}
                                                 className="detail-value-box"
                                                 value={formData[item.placeHolder] || ''}
                                                 onChange={handleChange}
                                                 maxLength={300}
                                                 rows={4}
                                                 style={{ width: '100%', resize: 'vertical', minHeight: 100 }}
                                             />
                                             <div style={{ marginTop: 4, textAlign: 'right', fontSize: '0.8rem', color: '#64748b' }}>
                                                 {String(formData[item.placeHolder] || '').length}/300 ký tự
                                             </div>
                                         </div>
                                     ) : (
                                        <input
                                            type="text"
                                            name={item.placeHolder}
                                            className="detail-value-box"
                                            value={formData[item.placeHolder] || ''}
                                            onChange={handleChange}
                                            onBlur={
                                                STEM_TUITION_INPUT_FIELDS.has(item.placeHolder)
                                                    ? () => {
                                                          const rawVal = String(formData[item.placeHolder] ?? '').trim();
                                                          if (!rawVal) return;
                                                          const parsed = parseVndAmount(rawVal);
                                                          setFormData((prev) =>
                                                              applyStemDerivedFields(
                                                                  {
                                                                      ...prev,
                                                                      [item.placeHolder]: parsed > 0 ? formatVndAmount(parsed) : '',
                                                                  },
                                                                  { loaiDon, studentProfile, stemConfig },
                                                              ),
                                                          );
                                                      }
                                                    : undefined
                                            }
                                            placeholder={
                                                PROFILE_LOCKED_FIELDS.has(item.placeHolder)
                                                    ? 'Hồ sơ chưa có, vui lòng nhập'
                                                    : stemLoanKind && optionalPlaceholderFields.has(item.placeHolder)
                                                        ? 'Để trống nếu không có'
                                                        : undefined
                                            }
                                            style={{ width: '100%' }}
                                        />
                                    )}
                                    {missingFieldKeys.has(item.placeHolder.replace(/^%/, '')) && (
                                        <p className="detail-field-error-message">Vui lòng kiểm tra lại thông tin này.</p>
                                    )}
                                </div>
                                    );
                                })}
                            </div>
                            {requiresStudentSignature && (
                                <div
                                    data-field-error={missingFieldKeys.has('CHU_KY_SV') ? 'true' : undefined}
                                    style={{
                                        marginTop: 14,
                                        padding: '14px',
                                        borderRadius: 8,
                                        background: missingFieldKeys.has('CHU_KY_SV') ? '#fef2f2' : '#f8fafc',
                                        border: `1.5px solid ${missingFieldKeys.has('CHU_KY_SV') ? '#dc2626' : '#cbd5e1'}`,
                                    }}
                                >
                                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a', marginBottom: 8 }}>
                                        <i className="fa-solid fa-signature" style={{ marginRight: 6, color: '#0b5ed7' }} />
                                        Chữ ký Người học <span className="detail-required-star" aria-hidden="true">*</span>
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 10, fontSize: '0.86rem' }}>
                                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                                            <input
                                                type="radio"
                                                name="inlineSignMethod"
                                                value="handwritten"
                                                checked={inlineSignMethod === 'handwritten'}
                                                onChange={() => {
                                                    setInlineSignMethod('handwritten');
                                                    invalidatePreview();
                                                }}
                                            />
                                            <span><strong>Ký tay</strong></span>
                                        </label>
                                        {STUDENT_SMARTCA_ENABLED && (
                                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                                                <input
                                                    type="radio"
                                                    name="inlineSignMethod"
                                                    value="smartca"
                                                    checked={inlineSignMethod === 'smartca'}
                                                    onChange={() => {
                                                        setInlineSignMethod('smartca');
                                                        invalidatePreview();
                                                    }}
                                                />
                                                <span>
                                                    <strong>Ký số VNPT SmartCA</strong>
                                                </span>
                                            </label>
                                        )}
                                    </div>

                                    {inlineSignMethod === 'smartca' && STUDENT_SMARTCA_ENABLED && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                                                    Số CCCD / MST thuê bao VNPT SmartCA
                                                </span>
                                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                                    <input
                                                        type="text"
                                                        inputMode="numeric"
                                                        className="detail-value-box"
                                                        placeholder="Nhập số CCCD/MST (9–13 chữ số)"
                                                        value={studentSmartCaId}
                                                        maxLength={13}
                                                        onChange={(e) => {
                                                            setStudentSmartCaId(e.target.value.replace(/\D/g, '').slice(0, 13));
                                                            setMissingFieldKeys((prev) => {
                                                                if (!prev.has('CHU_KY_SV')) return prev;
                                                                const next = new Set(prev);
                                                                next.delete('CHU_KY_SV');
                                                                return next;
                                                            });
                                                            invalidatePreview();
                                                        }}
                                                        style={{ flex: '1 1 200px' }}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary"
                                                        disabled={smartCaSaving || !isSmartCaIdValid}
                                                        onClick={handleSaveStudentSmartCa}
                                                        style={{ padding: '6px 12px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
                                                    >
                                                        <i className="fa-solid fa-link" />
                                                        {smartCaSaving
                                                            ? 'Đang lưu...'
                                                            : smartCaSavedId === cleanSmartCaId && cleanSmartCaId
                                                                ? 'Đã liên kết'
                                                                : 'Lưu vào hồ sơ'}
                                                    </button>
                                                </div>
                                                {!isSmartCaIdValid && studentSmartCaId && (
                                                    <span style={{ fontSize: '0.78rem', color: '#dc2626' }}>
                                                        Số CCCD/MST SmartCA cần đủ 9–13 chữ số.
                                                    </span>
                                                )}
                                            </div>

                                            {digitalStampPreviewUrl && (
                                                <div
                                                    style={{
                                                        padding: 8,
                                                        borderRadius: 6,
                                                        background: '#fff',
                                                        border: '1px solid #e2e8f0',
                                                        display: 'flex',
                                                        justifyContent: 'center',
                                                    }}
                                                >
                                                    <img
                                                        src={digitalStampPreviewUrl}
                                                        alt="Xem trước tem chữ ký số"
                                                        style={{ maxWidth: 260, width: '100%', height: 'auto' }}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {inlineSignMethod === 'handwritten' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                            {!inlineUploadedSigFile ? (
                                                <HandwrittenSignaturePad
                                                    width={420}
                                                    height={140}
                                                    value={inlineDrawnDataUrl}
                                                    onChange={(val) => {
                                                        setInlineDrawnDataUrl(val);
                                                        if (val) {
                                                            setMissingFieldKeys((prev) => {
                                                                if (!prev.has('CHU_KY_SV')) return prev;
                                                                const next = new Set(prev);
                                                                next.delete('CHU_KY_SV');
                                                                return next;
                                                            });
                                                        }
                                                        invalidatePreview();
                                                    }}
                                                />
                                            ) : (
                                                <div
                                                    style={{
                                                        display: 'flex',
                                                        flexWrap: 'wrap',
                                                        alignItems: 'center',
                                                        gap: 10,
                                                        padding: 10,
                                                        background: '#fff',
                                                        borderRadius: 6,
                                                        border: '1px solid #e2e8f0',
                                                        overflow: 'hidden',
                                                        maxWidth: '100%',
                                                    }}
                                                >
                                                    {inlineUploadedSigPreview && (
                                                        <img
                                                            src={inlineUploadedSigPreview}
                                                            alt="Chữ ký đã chọn"
                                                            style={{ maxHeight: 56, maxWidth: 160, objectFit: 'contain', flexShrink: 0 }}
                                                        />
                                                    )}
                                                    <span
                                                        title={inlineUploadedSigFile.name}
                                                        style={{
                                                            fontSize: '0.84rem',
                                                            flex: 1,
                                                            minWidth: 0,
                                                            overflow: 'hidden',
                                                            textOverflow: 'ellipsis',
                                                            whiteSpace: 'nowrap',
                                                        }}
                                                    >
                                                        {inlineUploadedSigFile.name}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary"
                                                        style={{ padding: '4px 10px', fontSize: '0.8rem', flexShrink: 0, whiteSpace: 'nowrap' }}
                                                        onClick={() => {
                                                            if (inlineUploadedSigPreview) URL.revokeObjectURL(inlineUploadedSigPreview);
                                                            setInlineUploadedSigFile(null);
                                                            setInlineUploadedSigPreview('');
                                                            invalidatePreview();
                                                        }}
                                                    >
                                                        Vẽ tay lại
                                                    </button>
                                                </div>
                                            )}

                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                                                <label style={{ cursor: 'pointer', color: '#0b5ed7', fontWeight: 600 }}>
                                                    <i className="fa-solid fa-upload" style={{ marginRight: 5 }} />
                                                    Tải ảnh chữ ký (PNG/JPG)
                                                    <input
                                                        type="file"
                                                        accept="image/png,image/jpeg,image/webp"
                                                        style={{ display: 'none' }}
                                                        onChange={(e) => {
                                                            const file = e.target.files?.[0];
                                                            e.target.value = '';
                                                            if (!file) return;
                                                            if (!file.type?.startsWith('image/')) {
                                                                toast.warning('Chỉ chấp nhận tệp hình ảnh (PNG, JPG, WebP) cho chữ ký.');
                                                                return;
                                                            }
                                                            if (file.size > 3 * 1024 * 1024) {
                                                                toast.warning('Ảnh chữ ký không được vượt quá 3MB.');
                                                                return;
                                                            }
                                                            if (inlineUploadedSigPreview) URL.revokeObjectURL(inlineUploadedSigPreview);
                                                            setInlineUploadedSigFile(file);
                                                            setInlineUploadedSigPreview(URL.createObjectURL(file));
                                                            setInlineDrawnDataUrl(null);
                                                            setMissingFieldKeys((prev) => {
                                                                if (!prev.has('CHU_KY_SV')) return prev;
                                                                const next = new Set(prev);
                                                                next.delete('CHU_KY_SV');
                                                                return next;
                                                            });
                                                            invalidatePreview();
                                                        }}
                                                    />
                                                </label>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="detail-action-bar" ref={pdfSectionRef}>
                                <div className="detail-action-status">
                                    {hasPreviewed && previewBlob ? (
                                        <span className="detail-status-pill is-ready">
                                            <i className="fa-solid fa-circle-check" aria-hidden="true" />
                                            Đã kiểm tra bản xem trước PDF — Sẵn sàng nộp hồ sơ
                                        </span>
                                    ) : (
                                        <span className="detail-status-pill">
                                            <i className="fa-regular fa-file-pdf" aria-hidden="true" />
                                            Xem trước bản PDF để kiểm tra nội dung trước khi nộp hồ sơ
                                        </span>
                                    )}
                                </div>
                                <div className="detail-action-buttons">
                                    <button
                                        type="button"
                                        className="btn btn-primary detail-form-action-button detail-preview-button"
                                        onClick={handlePreview}
                                        disabled={isProcessing}
                                    >
                                        <i
                                            className={`detail-form-action-icon fa-solid ${previewLoading ? 'fa-spinner fa-spin' : 'fa-eye'}`}
                                            aria-hidden="true"
                                        ></i>
                                        {previewLoading
                                            ? 'Đang tạo PDF…'
                                            : hasPreviewed && previewBlob
                                                ? 'Xem lại PDF'
                                                : 'Xem trước PDF'}
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-success detail-form-action-button detail-submit-button"
                                        onClick={handleSubmitClick}
                                        disabled={isProcessing || !hasPreviewed || stepsMissing}
                                        title={
                                            stepsMissing
                                                ? 'Biểu mẫu chưa có quy trình phê duyệt'
                                                : !hasPreviewed
                                                    ? 'Vui lòng xem trước PDF trước khi nộp hồ sơ'
                                                    : undefined
                                        }
                                    >
                                        <i
                                            className={`detail-form-action-icon fa-solid ${uploadLoading ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}
                                            aria-hidden="true"
                                        ></i>
                                        {uploadLoading ? 'Đang nộp hồ sơ…' : 'Nộp hồ sơ'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>
                </div>

            </div>

            {previewModalOpen && (
                <div
                    className="custom-modal-overlay show pdf-viewer-modal-overlay"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Xem trước hồ sơ PDF"
                    onClick={() => !isProcessing && setPreviewModalOpen(false)}
                >
                    <div className="pdf-viewer-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="pdf-viewer-modal-header">
                            <div className="pdf-viewer-modal-title-wrap">
                                <i className="fa-solid fa-file-pdf" aria-hidden="true" />
                                <h3 className="pdf-viewer-modal-title">
                                    Bản xem trước — {loaiDon?.tenDon || 'Hồ sơ'}
                                </h3>
                            </div>
                            <button
                                type="button"
                                className="pdf-viewer-modal-close"
                                onClick={() => setPreviewModalOpen(false)}
                                disabled={isProcessing}
                                aria-label="Đóng xem trước"
                            >
                                <i className="fa-solid fa-xmark" />
                            </button>
                        </div>

                        <div className="pdf-viewer-modal-body">
                            {previewBlob ? (
                                <PdfPreview blob={previewBlob} />
                            ) : (
                                <div className="pdf-viewer-modal-loading">
                                    <i className="fa-solid fa-spinner fa-spin" />
                                    <span>Đang tải bản xem trước PDF…</span>
                                </div>
                            )}
                        </div>

                        <div className="pdf-viewer-modal-footer detail-preview-modal-footer">
                            <span className="detail-preview-modal-hint">
                                Kiểm tra kỹ toàn bộ thông tin trên bản PDF trước khi xác nhận nộp.
                            </span>
                            <div className="detail-preview-modal-actions">
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={() => setPreviewModalOpen(false)}
                                    disabled={isProcessing}
                                >
                                    <i className="fa-solid fa-pen-to-square" /> Quay lại chỉnh sửa
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-primary"
                                    disabled={isProcessing || !hasPreviewed || stepsMissing}
                                    onClick={() => {
                                        setPreviewModalOpen(false);
                                        void handleSubmitClick();
                                    }}
                                >
                                    <i className="fa-solid fa-paper-plane" /> Xác nhận &amp; Nộp hồ sơ
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <StudentSignModal
                open={signModalOpen}
                formName={loaiDon?.tenDon?.replace(/-/g, ' ').toUpperCase()}
                previewBlob={previewBlob}
                purpose="submit"
                savedSignatureUrl={savedSignatureUrl}
                requiresStudentSignature={requiresStudentSignature}
                requiresParentSignature={requiresParentSignature}
                loading={uploadLoading}
                showAlert={showAlert}
                studentName={formData.HO_TEN || formData.HO_VA_TEN || formData.TEN_SINH_VIEN || ''}
                defaultParentName={
                    formData.TEN_PHU_HUYNH
                    || formData.HO_TEN_PHU_HUYNH
                    || formData.HO_TEN_CHA
                    || formData.HO_TEN_ME
                    || ''
                }
                onCancel={() => setSignModalOpen(false)}
                onConfirm={handleConfirmSignAndSubmit}
            />
        </main>
    );
}
