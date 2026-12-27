import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';

import { AutoComplete, Card, Button, Input, Space, Modal, Form, Select, Row, Col, message, Tabs, DatePicker, Descriptions, Tag, Dropdown } from 'antd';

import { ResponsiveTable } from '@/shared/components/ui/ResponsiveTable';

import { PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined, EyeOutlined, DownOutlined, CheckCircleOutlined, KeyOutlined, TeamOutlined, StopOutlined } from '@ant-design/icons';

import dayjs, { type Dayjs } from 'dayjs';

import { useSearchParams } from 'react-router-dom';

import { PageHeader } from '@/shared/components/ui/PageHeader';

import { getApiErrorMessage } from '@/shared/utils/getApiErrorMessage';
import { ctutEmailRule } from '@/shared/utils/ctutEmail';
import { createOrgEmailDuplicateRule } from '../constants/organizationValidation';
import { loadAllOrgEmails as fetchAllOrgEmails } from '../utils/orgEmails';
import { normalizePhoneInput, optionalPhoneRule, PHONE_MAX_LENGTH } from '@/shared/utils/phoneInput';
import {
  DATE_DISPLAY_FORMAT,
  disableDateOfBirth,
  disableHistoricalDate,
  normalizeCccdInput,
  normalizeBankAccountInput,
  normalizeBirthYearInput,
  optionalCccdRule,
  optionalBankAccountRule,
  createOptionalBirthYearRule,
  BANK_ACCOUNT_MAX,
  CCCD_MAX_LENGTH,
} from '@/shared/utils/identityInput';

import { noWhitespaceOnlyRule, restrictDigitsInput } from '@/shared/utils/formInput';

import {
  ACADEMIC_YEAR_LENGTH,
  academicYearRule,
  LOP_FIELD_MAX_LENGTH,
  lopMaxLengthRule,
  lopNamePatternRule,
} from '../constants/lopValidation';
import {
  SV_CODE_MAX_LENGTH,
  SV_FIELD_MAX_LENGTH,
  svNameMaxLengthRule,
  svNamePatternRule,
} from '../constants/sinhVienValidation';

import { organizationApi } from '../services/organizationApi';

import { ImportExcelButton } from '../components/ImportExcelButton';
import { DownloadExcelTemplateButton } from '../components/DownloadExcelTemplateButton';
import { ActivityStatusTag } from '../components/ActivityStatusTag';
import { previewMaHoSo } from '../utils/orgCodePreview';

import type { BoMon, Khoa, Lop, SinhVien } from '../types/organization.types';
import { refName } from '../types/organization.types';

const toDayjs = (value?: string | null) => (value ? dayjs(value) : null);

const toIsoOrNull = (value?: Dayjs | null) =>
  value ? `${value.format('YYYY-MM-DD')}T00:00:00.000Z` : null;

const SV_DATE_FIELDS = [
  'ngayVaoTruong',
  'dateOfBirth',
  'ngayCapCCCD',
  'ngayVaoDoan',
  'ngayVaoDang',
] as const;



export function LopSinhVienPage() {

  const [searchParams, setSearchParams] = useSearchParams();

  const [khoas, setKhoas] = useState<Khoa[]>([]);

  const [boMons, setBoMons] = useState<BoMon[]>([]);

  const [lops, setLops] = useState<Lop[]>([]);

  const [sinhViens, setSinhViens] = useState<SinhVien[]>([]);

  const [khoaId, setKhoaId] = useState<string>();

  const [boMonId, setBoMonId] = useState<string>();

  const [selectedLop, setSelectedLop] = useState<Lop | null>(null);

  const [loading, setLoading] = useState(false);

  const [lopModal, setLopModal] = useState<{ open: boolean; editing?: Lop }>({ open: false });
  const [lopDetailModal, setLopDetailModal] = useState<{ open: boolean; lop?: Lop }>({ open: false });
  const [lopDetailStudentCount, setLopDetailStudentCount] = useState<number | null>(null);
  const [lopDetailCountLoading, setLopDetailCountLoading] = useState(false);
  const [svModal, setSvModal] = useState<{ open: boolean; editing?: SinhVien }>({ open: false });
  const [svDetailModal, setSvDetailModal] = useState<{ open: boolean; sv?: SinhVien }>({ open: false });
  const [selectedSvIds, setSelectedSvIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [lopForm] = Form.useForm();

  const [svForm] = Form.useForm();
  const svLopIdWatch = Form.useWatch('lopId', svForm) as string | undefined;

  const [search, setSearch] = useState(() => searchParams.get('q') || '');

  const [allOrgEmails, setAllOrgEmails] = useState<string[]>([]);

  const [allMaHoSo, setAllMaHoSo] = useState<string[]>([]);

  useEffect(() => {
    if (!svModal.open || svModal.editing) return;
    svForm.setFieldValue('maHoSo', previewMaHoSo(allMaHoSo));
  }, [svModal.open, svModal.editing, allMaHoSo, svForm]);



  useEffect(() => {
    organizationApi.khoas
      .all()
      .then((r) => {
        setKhoas(r.data.data);
        // Mặc định không lọc khoa → hiện tất cả lớp trên hệ thống
      })
      .catch((err) => message.error(getApiErrorMessage(err, 'Không tải được danh sách khoa')));
  }, []);

  useEffect(() => {
    setBoMons([]);
    setBoMonId(undefined);
  }, [khoaId]);



  const [mainTab, setMainTab] = useState<'lop' | 'sinh-vien'>('lop');

  const refId = (ref: string | { _id: string } | null | undefined) => {
    if (!ref) return undefined;
    return typeof ref === 'string' ? ref : ref._id;
  };

  const handleKhoaChange = (value?: string) => {
    setKhoaId(value);
    setBoMonId(undefined);
    setSelectedLop(null);
  };

  /** Chọn lớp nhanh → đồng bộ lọc khoa/bộ môn + mở tab sinh viên của lớp đó */
  const selectLopAndShowStudents = (lop: Lop | null) => {
    if (!lop) {
      setSelectedLop(null);
      return;
    }
    const nextKhoaId = refId(lop.khoaId as string | { _id: string });
    const nextBoMonId = refId(lop.boMonId as string | { _id: string });
    setSelectedLop(lop);
    if (nextKhoaId) setKhoaId(nextKhoaId);
    if (nextBoMonId) setBoMonId(nextBoMonId);
    // Hiển thị nhãn bộ môn ngay nếu API đã populate (trước khi list boMons tải xong)
    if (typeof lop.boMonId === 'object' && lop.boMonId?._id) {
      const bm = lop.boMonId as BoMon;
      setBoMons((prev) => (prev.some((b) => b._id === bm._id) ? prev : [...prev, bm]));
    }
    setMainTab('sinh-vien');
  };

  const handleSelectLopById = (lopId?: string) => {
    if (!lopId) {
      setSelectedLop(null);
      return;
    }
    const lop = lops.find((item) => item._id === lopId) ?? null;
    if (lop) selectLopAndShowStudents(lop);
    else setSelectedLop(null);
  };

  const genderLabel = (gender?: SinhVien['gender']) => {
    if (gender === 'male') return 'Nam';
    if (gender === 'female') return 'Nữ';
    if (gender === 'other') return 'Khác';
    return '—';
  };

  const textOrDash = (value?: string | null) => {
    const text = String(value ?? '').trim();
    return text || '—';
  };

  const dateOrDash = (value?: string | null) =>
    value ? dayjs(value).format(DATE_DISPLAY_FORMAT) : '—';

  const getLopCode = (sv: SinhVien) => {
    if (typeof sv.lopId === 'object' && sv.lopId?.code) return sv.lopId.code;
    const id = refId(sv.lopId);
    return lops.find((l) => l._id === id)?.code || selectedLop?.code || '';
  };

  const getLopDisplayName = (sv: SinhVien) => {
    if (typeof sv.lopId === 'object' && sv.lopId?.name) return sv.lopId.name;
    const id = refId(sv.lopId);
    const matched = lops.find((l) => l._id === id);
    if (matched?.name) return matched.name;
    if (sv.lopHoc) return sv.lopHoc;
    return selectedLop?.name || '—';
  };

  /** Niên khóa 2022 → K22 */
  const academicYearToKhoaHoc = (academicYear?: string | null) => {
    const year = String(academicYear ?? '').trim();
    if (/^\d{4}$/.test(year)) return `K${year.slice(2)}`;
    return '';
  };

  const getContextKhoaName = (lop?: Lop | null) => {
    const source = lop || selectedLop;
    if (source && typeof source.khoaId === 'object' && source.khoaId?.name) {
      return source.khoaId.name;
    }
    const id =
      source && typeof source.khoaId === 'string'
        ? source.khoaId
        : khoaId;
    return khoas.find((k) => k._id === id)?.name || '';
  };

  const getContextBoMonName = (lop?: Lop | null) => {
    const source = lop || selectedLop;
    if (source && typeof source.boMonId === 'object' && source.boMonId?.name) {
      return source.boMonId.name;
    }
    const id =
      source && typeof source.boMonId === 'string'
        ? source.boMonId
        : boMonId;
    return boMons.find((b) => b._id === id)?.name || '';
  };

  const SV_STATUS_OPTIONS = [
    { value: 'Đang học', label: 'Đang học' },
    { value: 'Bảo lưu', label: 'Bảo lưu' },
    { value: 'Thôi học', label: 'Thôi học' },
    { value: 'Đã tốt nghiệp', label: 'Đã tốt nghiệp' },
    { value: 'Đình chỉ', label: 'Đình chỉ' },
  ];

  const CO_SO_OPTIONS = [
    { value: '1', label: 'Cơ sở 1' },
    { value: '2', label: 'Cơ sở 2' },
    { value: '3', label: 'Cơ sở 3' },
  ];

  const LOAI_HINH_DAO_TAO_OPTIONS = [
    { value: 'Chính quy', label: 'Chính quy' },
    { value: 'Liên thông', label: 'Liên thông' },
    { value: 'Văn bằng 2', label: 'Văn bằng 2' },
    { value: 'Vừa làm vừa học', label: 'Vừa làm vừa học' },
    { value: 'Đào tạo ngắn hạn, bồi dưỡng, cấp chứng chỉ', label: 'Đào tạo ngắn hạn, bồi dưỡng, cấp chứng chỉ' },
    { value: 'Liên kết đào tạo', label: 'Liên kết đào tạo' },
  ];

  const NOI_CAP_CCCD_DEFAULT =
    'CỤC TRƯỞNG CỤC CẢNH SÁT QUẢN LÝ HÀNH CHÍNH VỀ TRẬT TỰ XÃ HỘI';

  const NOI_CAP_CCCD_OPTIONS = [
    {
      value: NOI_CAP_CCCD_DEFAULT,
      label: NOI_CAP_CCCD_DEFAULT,
    },
    {
      value: 'CỤC TRƯỞNG CỤC CẢNH SÁT ĐĂNG KÝ, QUẢN LÝ CƯ TRÚ VÀ DỮ LIỆU QUỐC GIA VỀ DÂN CƯ',
      label: 'CỤC TRƯỞNG CỤC CẢNH SÁT ĐĂNG KÝ, QUẢN LÝ CƯ TRÚ VÀ DỮ LIỆU QUỐC GIA VỀ DÂN CƯ',
    },
    {
      value: 'BỘ CÔNG AN',
      label: 'BỘ CÔNG AN',
    },
  ];

  const requiredMsg = (label: string) => ({ required: true, message: `Vui lòng nhập ${label}` });
  const requiredSelectMsg = (label: string) => ({ required: true, message: `Vui lòng chọn ${label}` });

  const openLopDetail = async (lop: Lop) => {
    setLopDetailModal({ open: true, lop });
    setLopDetailStudentCount(null);
    setLopDetailCountLoading(true);
    try {
      const res = await organizationApi.sinhViens.list({
        lopId: lop._id,
        limit: 1,
        isActive: 'all',
      });
      setLopDetailStudentCount(res.data.meta.total);
    } catch {
      setLopDetailStudentCount(null);
    } finally {
      setLopDetailCountLoading(false);
    }
  };

  const loadLops = useCallback(async () => {
    try {
      // Không chọn khoa/bộ môn → tất cả lớp; có lọc thì theo khoa/bộ môn
      const res = await organizationApi.lops.list({
        ...(khoaId ? { khoaId } : {}),
        ...(boMonId ? { boMonId } : {}),
        limit: 500,
        isActive: 'all',
      });
      const list = res.data.data;
      setLops(list);
      setSelectedLop((prev) => {
        if (prev && list.some((l) => l._id === prev._id)) return prev;
        return null;
      });
    } catch (err) {
      message.error(getApiErrorMessage(err, 'Không tải được danh sách lớp'));
    }
  }, [khoaId, boMonId]);

  const loadSinhViens = useCallback(async () => {
    setLoading(true);
    try {
      const res = await organizationApi.sinhViens.list({
        ...(selectedLop ? { lopId: selectedLop._id } : {}),
        ...(!selectedLop && khoaId ? { khoaId } : {}),
        search: search || undefined,
        limit: 200,
        isActive: 'all',
      });
      setSinhViens(res.data.data);
      setSelectedSvIds([]);
    } catch (err) {
      message.error(getApiErrorMessage(err, 'Không tải được danh sách sinh viên'));
    } finally {
      setLoading(false);
    }
  }, [selectedLop, khoaId, search]);

  useEffect(() => { loadLops(); }, [loadLops]);
  useEffect(() => { loadSinhViens(); }, [loadSinhViens]);

  /** Deep-link từ thanh tìm kiếm header: ?lopId=&q= */
  useEffect(() => {
    const lopIdParam = searchParams.get('lopId');
    const qParam = searchParams.get('q');
    if (!lopIdParam && !qParam) return;

    let cancelled = false;
    (async () => {
      if (qParam) setSearch(qParam);

      if (lopIdParam) {
        try {
          let lop = lops.find((item) => item._id === lopIdParam) ?? null;
          if (!lop) {
            const res = await organizationApi.lops.list({ limit: 500, isActive: 'all' });
            if (cancelled) return;
            lop = res.data.data.find((item) => item._id === lopIdParam) ?? null;
          }
          if (lop) selectLopAndShowStudents(lop);
          else setMainTab('sinh-vien');
        } catch (err) {
          if (!cancelled) {
            message.error(getApiErrorMessage(err, 'Không mở được lớp từ tìm kiếm'));
          }
        }
      } else {
        setMainTab('sinh-vien');
      }

      if (!cancelled) {
        const next = new URLSearchParams(searchParams);
        next.delete('lopId');
        next.delete('q');
        setSearchParams(next, { replace: true });
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const refreshOrgEmails = useCallback(async () => {
    setAllOrgEmails(await fetchAllOrgEmails());
  }, []);

  const loadAllSvCodes = useCallback(async () => {
    const res = await organizationApi.sinhViens.list({ limit: 500, isActive: 'all' });
    setAllMaHoSo(
      res.data.data
        .map((sv) => String(sv.maHoSo || '').toUpperCase())
        .filter(Boolean),
    );
  }, []);



  const buildSvDerivedFields = (lop?: Lop | null) => {
    const source = lop || selectedLop;
    return {
      lopHoc: source?.name || '',
      nganh: getContextKhoaName(source),
      chuyenNganh: getContextBoMonName(source),
      khoaHoc: academicYearToKhoaHoc(source?.academicYear),
    };
  };

  const openCreateSvModal = () => {
    svForm.resetFields();
    svForm.setFieldsValue({
      lopId: selectedLop?._id,
      ...buildSvDerivedFields(selectedLop),
      gender: 'male',
      status: 'Đang học',
      loaiHinhDaoTao: 'Chính quy',
      noiCapCCCD: NOI_CAP_CCCD_DEFAULT,
      quocTich: 'Việt Nam',
    });
    void refreshOrgEmails();
    void loadAllSvCodes();
    setSvModal({ open: true });
  };

  const openEditSvModal = (sv: SinhVien) => {
    const svLopId = refId(sv.lopId);
    const svLopObj =
      (typeof sv.lopId === 'object' && sv.lopId ? (sv.lopId as Lop) : null) ??
      lops.find((l) => l._id === svLopId) ??
      selectedLop;
    const values: Record<string, unknown> = { ...sv, lopId: svLopId };
    for (const field of SV_DATE_FIELDS) {
      values[field] = toDayjs(sv[field]);
    }
    const derived = buildSvDerivedFields(svLopObj);
    values.lopHoc = svLopObj?.name || sv.lopHoc || derived.lopHoc;
    if (!values.nganh) values.nganh = derived.nganh;
    if (!values.chuyenNganh) values.chuyenNganh = derived.chuyenNganh;
    if (!values.khoaHoc) values.khoaHoc = derived.khoaHoc;
    if (!values.gender) values.gender = 'male';
    if (!values.status) values.status = 'Đang học';
    if (!values.loaiHinhDaoTao) values.loaiHinhDaoTao = 'Chính quy';
    if (!values.quocTich) values.quocTich = 'Việt Nam';
    svForm.setFieldsValue(values);
    void refreshOrgEmails();
    void loadAllSvCodes();
    setSvModal({ open: true, editing: sv });
  };

  const openCreateLopModal = () => {
    lopForm.resetFields();
    if (khoaId) {
      lopForm.setFieldValue('khoaId', khoaId);
    }
    setLopModal({ open: true });
  };

  const openEditLopModal = (lop: Lop) => {
    lopForm.setFieldsValue({
      ...lop,
      khoaId: refId(lop.khoaId as string | { _id: string }),
    });
    setLopModal({ open: true, editing: lop });
  };



  const handleSaveLop = async (values: {
    khoaId?: string;
    code?: string;
    name: string;
    academicYear?: string;
  }) => {

    const editingKhoaId = lopModal.editing
      ? typeof lopModal.editing.khoaId === 'string'
        ? lopModal.editing.khoaId
        : lopModal.editing.khoaId?._id
      : undefined;
    const editingBoMonId = lopModal.editing
      ? typeof lopModal.editing.boMonId === 'string'
        ? lopModal.editing.boMonId
        : lopModal.editing.boMonId?._id
      : undefined;

    const targetKhoaId = values.khoaId || (lopModal.editing ? editingKhoaId || khoaId : khoaId);
    const khoaChanged = Boolean(lopModal.editing && targetKhoaId && editingKhoaId && targetKhoaId !== editingKhoaId);
    const targetBoMonId = khoaChanged ? undefined : lopModal.editing ? editingBoMonId || boMonId : boMonId;

    if (!targetKhoaId) {
      message.warning('Vui lòng chọn Khoa cho lớp');
      throw new Error('missing_context');
    }

    try {
      const cleanedCode = String(values.code || '').trim().toUpperCase();
      const payload = {
        ...values,
        ...(cleanedCode ? { code: cleanedCode } : {}),
        name: String(values.name).trim(),
        academicYear: values.academicYear ? String(values.academicYear).trim() : '',
        khoaId: targetKhoaId,
        ...(targetBoMonId ? { boMonId: targetBoMonId } : {}),
      };

      if (lopModal.editing) {

        await organizationApi.lops.update(lopModal.editing._id, payload);

        message.success('Cập nhật lớp thành công (đã đồng bộ tên lớp sang sinh viên)');

      } else {

        await organizationApi.lops.create(payload);

        message.success('Thêm lớp thành công');

      }

      setLopModal({ open: false });

      void loadLops();
      void loadSinhViens();

    } catch (err) {

      if ((err as { errorFields?: unknown }).errorFields) {

        throw err;

      }

      if ((err as Error).message === 'missing_context') {

        throw err;

      }

      message.error(getApiErrorMessage(err, 'Không thể lưu thông tin lớp'));

      throw err;

    }

  };



  const confirmSaveLop = () =>

    lopForm

      .validateFields()

      .then(handleSaveLop)

      .catch((err) => Promise.reject(err));



  const handleLopEnterSave = (event: KeyboardEvent<HTMLInputElement>) => {

    event.preventDefault();

    void confirmSaveLop();

  };



  const handleSaveSv = async (values: Record<string, unknown>) => {
    const editingSv = svModal.editing;
    const editingLopId = editingSv ? refId(editingSv.lopId) : undefined;
    const pickedLopId = (values.lopId as string | undefined) || selectedLop?._id || editingLopId;
    const targetLop = pickedLopId
      ? lops.find((l) => l._id === pickedLopId) ?? (selectedLop?._id === pickedLopId ? selectedLop : null)
      : null;
    if (!pickedLopId) {
      message.warning('Vui lòng chọn lớp cho sinh viên.');
      return;
    }
    try {
      const derived = targetLop ? buildSvDerivedFields(targetLop) : null;
      const resolvedLopId = targetLop?._id ?? pickedLopId;
      const resolvedKhoaId =
        (targetLop
          ? typeof targetLop.khoaId === 'string'
            ? targetLop.khoaId
            : targetLop.khoaId?._id
          : undefined) ?? (editingSv ? refId(editingSv.khoaId) : undefined);
      const resolvedBoMonId =
        (targetLop
          ? typeof targetLop.boMonId === 'string'
            ? targetLop.boMonId
            : targetLop.boMonId?._id
          : undefined) ?? (editingSv ? refId(editingSv.boMonId) : undefined);

      const cleanedMaSV = String(values.maSV || '').trim().toUpperCase();
      const payload: Record<string, unknown> = {
        ...values,
        ...(cleanedMaSV ? { maSV: cleanedMaSV } : {}),
        lopHoc: targetLop?.name || values.lopHoc || derived?.lopHoc || editingSv?.lopHoc,
        nganh: values.nganh || derived?.nganh || editingSv?.nganh,
        chuyenNganh: values.chuyenNganh || derived?.chuyenNganh || editingSv?.chuyenNganh,
        khoaHoc: values.khoaHoc || derived?.khoaHoc || editingSv?.khoaHoc,
        ...(resolvedLopId ? { lopId: resolvedLopId } : {}),
        ...(resolvedKhoaId ? { khoaId: resolvedKhoaId } : {}),
        ...(resolvedBoMonId ? { boMonId: resolvedBoMonId } : {}),
      };
      for (const key of ['_id', 'createdAt', 'updatedAt', '__v', 'userId', 'maHoSo']) {
        delete payload[key];
      }
      if (!cleanedMaSV) delete payload.maSV;
      for (const field of SV_DATE_FIELDS) {
        payload[field] = toIsoOrNull(values[field] as Dayjs | null | undefined);
      }
      if (svModal.editing) {
        await organizationApi.sinhViens.update(svModal.editing._id, payload);
      } else {
        await organizationApi.sinhViens.create(payload);
      }
      message.success('Lưu thành công');
      setSvModal({ open: false });
      void loadSinhViens();
    } catch (err) {
      if ((err as { errorFields?: unknown }).errorFields) {
        throw err;
      }
      message.error(getApiErrorMessage(err, 'Không thể lưu thông tin sinh viên'));
      throw err;
    }
  };

  const handleBulkDeleteSv = () => {
    if (!selectedSvIds.length) return;
    Modal.confirm({
      title: `Xóa vĩnh viễn ${selectedSvIds.length} sinh viên đã chọn?`,
      content: (
        <div className="space-y-1.5 text-sm">
          <p className="mb-0">
            Hệ thống sẽ <strong>xóa vĩnh viễn</strong> hồ sơ sinh viên và tài khoản đăng nhập tương ứng
            đối với các sinh viên <strong>chưa phát sinh hồ sơ/đơn</strong> (phù hợp dọn dữ liệu import nhầm/sai).
          </p>
          <p className="mb-0 text-xs text-[var(--app-text-muted)]">
            Những sinh viên đã từng nộp hồ sơ sẽ được tự động giữ lại để bảo toàn chứng cứ pháp lý.
          </p>
        </div>
      ),
      okText: `Xóa ${selectedSvIds.length} sinh viên`,
      cancelText: 'Hủy',
      okButtonProps: { danger: true },
      onOk: async () => {
        setBulkDeleting(true);
        try {
          const res = await organizationApi.sinhViens.bulkDelete(selectedSvIds);
          const { deletedCount, blocked } = res.data.data;
          if (deletedCount > 0 && blocked.length === 0) {
            message.success(`Đã xóa vĩnh viễn ${deletedCount} sinh viên.`);
          } else if (deletedCount > 0 && blocked.length > 0) {
            message.warning(
              `Đã xóa vĩnh viễn ${deletedCount} sinh viên; giữ lại ${blocked.length} sinh viên đã có hồ sơ trên hệ thống.`,
            );
          } else {
            message.warning(
              `Không xóa được sinh viên nào do tất cả (${blocked.length}) đều đã có hồ sơ trên hệ thống. Hãy dùng «Ngừng hoạt động».`,
            );
          }
          setSelectedSvIds([]);
          void loadSinhViens();
        } catch (err) {
          message.error(getApiErrorMessage(err, 'Không thể xóa hàng loạt sinh viên'));
        } finally {
          setBulkDeleting(false);
        }
      },
    });
  };

  const SV_FIELD_LABELS: Record<string, string> = {
    maSV: 'Mã SV',
    maHoSo: 'Mã hồ sơ',
    fullName: 'Họ và tên',
    gender: 'Giới tính',
    status: 'Trạng thái',
    ngayVaoTruong: 'Ngày vào trường',
    lopHoc: 'Lớp học',
    coSo: 'Cơ sở',
    dienDaoTao: 'Diện đào tạo',
    loaiHinhDaoTao: 'Loại hình đào tạo',
    nganh: 'Ngành',
    chuyenNganh: 'Chuyên ngành',
    khoaHoc: 'Khóa học',
    nguyenQuan: 'Nguyên quán',
    quanHuyen: 'Quận/Huyện',
    phuongXa: 'Phường/Xã',
    tenTinh: 'Tên tỉnh',
    tenHuyen: 'Tên huyện',
    tenPhanHe: 'Tên phân hệ',
    truongTotNghiep: 'Trường tốt nghiệp',
    nienKhoa: 'Niên khóa',
    ghiChu: 'Ghi chú',
    dateOfBirth: 'Ngày sinh',
    danToc: 'Dân tộc',
    tonGiao: 'Tôn giáo',
    quocTich: 'Quốc tịch',
    khuVuc: 'Khu vực',
    soCCCD: 'Số CCCD',
    ngayCapCCCD: 'Ngày cấp',
    noiCapCCCD: 'Nơi cấp',
    doiTuong: 'Đối tượng',
    chinhSach: 'Chính sách',
    ngayVaoDoan: 'Ngày vào Đoàn',
    ngayVaoDang: 'Ngày vào Đảng',
    email: 'Email',
    phone: 'Điện thoại',
    diaChiLienHe: 'Địa chỉ liên hệ',
    noiSinh: 'Nơi sinh',
    diaChiThuongTru: 'Địa chỉ thường trú',
    tenNganHang: 'Tên ngân hàng',
    tenChiNhanh: 'Tên chi nhánh',
    tenChuTaiKhoan: 'Tên chủ tài khoản',
    soTaiKhoan: 'Số tài khoản',
    hoTenCha: 'Họ tên cha',
    namSinhCha: 'Năm sinh (cha)',
    ngheNgiepCha: 'Nghề nghiệp (cha)',
    sdtCha: 'SĐT cha',
    hoTenMe: 'Họ tên mẹ',
    namSinhMe: 'Năm sinh (mẹ)',
    ngheNgiepMe: 'Nghề nghiệp (mẹ)',
    sdtMe: 'SĐT mẹ',
  };

  const showSvMissingFieldsPopup = (errorFields: Array<{ name: (string | number)[]; errors: string[] }>) => {
    const labels = errorFields
      .filter((field) =>
        (field.errors || []).some((msg) => /vui lòng nhập|vui lòng chọn/i.test(String(msg))),
      )
      .map((field) => {
        const key = String(field.name?.[0] ?? '');
        return SV_FIELD_LABELS[key] || key;
      })
      .filter(Boolean);
    const uniqueLabels = [...new Set(labels)];
    if (!uniqueLabels.length) {
      // Lỗi định dạng (CCCD, SĐT…) — vẫn nhắc tổng quan
      const formatLabels = [
        ...new Set(
          errorFields
            .map((field) => SV_FIELD_LABELS[String(field.name?.[0] ?? '')] || String(field.name?.[0] ?? ''))
            .filter(Boolean),
        ),
      ];
      if (!formatLabels.length) return;
      Modal.warning({
        title: 'Thông tin chưa hợp lệ',
        content: (
          <div>
            <p className="mb-2">Vui lòng kiểm tra lại các trường:</p>
            <ul className="m-0 pl-5">
              {formatLabels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          </div>
        ),
        okText: 'Đã hiểu',
        centered: true,
        width: 480,
      });
      return;
    }

    Modal.warning({
      title: 'Thiếu thông tin bắt buộc',
      content: (
        <div>
          <p className="mb-2">Vui lòng bổ sung các trường sau trước khi lưu:</p>
          <ul className="m-0 pl-5">
            {uniqueLabels.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </div>
      ),
      okText: 'Đã hiểu',
      centered: true,
      width: 480,
    });
  };

  const confirmSaveSv = () =>
    svForm
      .validateFields()
      .then(handleSaveSv)
      .catch((err: { errorFields?: Array<{ name: (string | number)[]; errors: string[] }> }) => {
        if (err?.errorFields?.length) {
          showSvMissingFieldsPopup(err.errorFields);
        }
        return Promise.reject(err);
      });

  const handleSvEnterSave = (event: KeyboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    void confirmSaveSv();
  };



  return (

    <div className="space-y-6">

      <PageHeader title="Quản lý Lớp & Sinh viên" subtitle="Mặc định xem tất cả lớp trên hệ thống; chọn Khoa để lọc hoặc nhập thẳng danh sách sinh viên từ Excel" />

      <div className="p-4 bg-[var(--app-surface)] rounded-xl border border-[var(--app-border)]">
        <div className="flex flex-wrap gap-2">
          <Select
            placeholder="Tất cả các khoa"
            className="w-full sm:w-[280px]"
            allowClear
            value={khoaId}
            onChange={handleKhoaChange}
            options={khoas.map((k) => ({ value: k._id, label: k.name }))}
          />
        </div>
      </div>

      <Tabs
        activeKey={mainTab}
        onChange={(key) => setMainTab(key as 'lop' | 'sinh-vien')}
        items={[
          {
            key: 'lop',
            label: 'Lớp',
            children: (
              <Card
                className="org-card-stack-header border border-[var(--app-border)] shadow-none rounded-xl"
                title={
                  <div className="flex flex-col gap-2 py-0.5">
                    <span className="whitespace-normal break-words leading-snug">Danh sách lớp</span>
                    <Space wrap size={[8, 8]}>
                      <DownloadExcelTemplateButton
                        kind="lop"
                        size="small"
                        khoaName={khoas.find((k) => k._id === khoaId)?.name}
                      />
                      <ImportExcelButton
                        size="small"
                        onImport={(file) => organizationApi.lops.import(file, khoaId ? { khoaId } : {})}
                        onDone={loadLops}
                      />
                      <Button type="primary" size="small" icon={<PlusOutlined />} onClick={openCreateLopModal}>
                        Thêm
                      </Button>
                    </Space>
                  </div>
                }
              >
                <p className="text-xs text-[var(--app-text-muted)] mb-2">
                  Mặc định hiển thị <strong>tất cả lớp trên hệ thống</strong>. Chọn Khoa phía trên để lọc hoặc khi bấm <strong>Thêm</strong> lớp mới.
                  Mẹo nhanh: có thể chuyển ngay sang tab <strong>Sinh viên</strong> → chọn <strong>Nhập Excel</strong> để hệ thống <strong>tự động tạo Lớp</strong> và tài khoản sinh viên cùng lúc.
                </p>
                <ResponsiveTable
                  rowKey="_id"
                  size="small"
                  dataSource={lops}
                  pagination={{ pageSize: 15, hideOnSinglePage: true }}
                  locale={{ emptyText: 'Chưa có lớp' }}
                  columns={[
                    {
                      title: 'Mã lớp',
                      dataIndex: 'code',
                      width: 130,
                      render: (code: string) => (
                        <Tag className="font-mono font-semibold">{code || '—'}</Tag>
                      ),
                    },
                    {
                      title: 'Tên lớp',
                      dataIndex: 'name',
                      render: (name: string, r: Lop) => (
                        <button
                          type="button"
                          onClick={() => selectLopAndShowStudents(r)}
                          className="text-left font-medium text-[var(--app-accent)] hover:underline cursor-pointer bg-transparent border-0 p-0"
                        >
                          {name}
                        </button>
                      ),
                    },
                    {
                      title: 'Khoa',
                      key: 'khoa',
                      ellipsis: true,
                      render: (_, r: Lop) => refName(r.khoaId as Khoa),
                    },
                    {
                      title: 'Niên khóa',
                      dataIndex: 'academicYear',
                      width: 100,
                      render: (val?: string) => val || '—',
                    },
                    {
                      title: 'Trạng thái',
                      width: 140,
                      render: (_: unknown, r: Lop) => <ActivityStatusTag active={r.isActive} />,
                    },
                    {
                      title: 'Thao tác',
                      width: 150,
                      render: (_, r) => (
                        <Dropdown.Button
                          size="small"
                          icon={<DownOutlined />}
                          onClick={(e) => {
                            e.stopPropagation();
                            void openLopDetail(r);
                          }}
                          menu={{
                            onClick: ({ domEvent }) => domEvent.stopPropagation(),
                            items: [
                              {
                                key: 'students',
                                icon: <TeamOutlined className="text-blue-500" />,
                                label: 'Xem sinh viên',
                                onClick: () => selectLopAndShowStudents(r),
                              },
                              {
                                key: 'edit',
                                icon: <EditOutlined className="text-amber-500" />,
                                label: 'Sửa mã / tên lớp',
                                onClick: () => openEditLopModal(r),
                              },
                              r.isActive !== false
                                ? {
                                    key: 'deactivate',
                                    icon: <StopOutlined className="text-amber-600" />,
                                    label: 'Ngừng hoạt động',
                                    onClick: () => {
                                      Modal.confirm({
                                        title: 'Ngừng hoạt động lớp?',
                                        content:
                                          'Lớp sẽ hiển thị trạng thái Ngừng hoạt động, không bị xóa khỏi danh sách.',
                                        okText: 'Ngừng hoạt động',
                                        okButtonProps: { danger: true },
                                        onOk: async () => {
                                          try {
                                            await organizationApi.lops.remove(r._id, false);
                                            message.success('Đã chuyển sang ngừng hoạt động');
                                            void loadLops();
                                          } catch (err) {
                                            message.error(
                                              getApiErrorMessage(err, 'Không thể ngừng hoạt động lớp'),
                                            );
                                            throw err;
                                          }
                                        },
                                      });
                                    },
                                  }
                                : {
                                    key: 'activate',
                                    icon: <CheckCircleOutlined className="text-emerald-500" />,
                                    label: <span className="text-emerald-600 dark:text-emerald-400">Kích hoạt lại</span>,
                                    onClick: () => {
                                      Modal.confirm({
                                        title: 'Kích hoạt lại lớp?',
                                        content: 'Lớp sẽ trở lại trạng thái Đang hoạt động.',
                                        okText: 'Kích hoạt lại',
                                        onOk: async () => {
                                          try {
                                            await organizationApi.lops.update(r._id, { isActive: true });
                                            message.success('Đã kích hoạt lại');
                                            void loadLops();
                                          } catch (err) {
                                            message.error(
                                              getApiErrorMessage(err, 'Không thể kích hoạt lại lớp'),
                                            );
                                            throw err;
                                          }
                                        },
                                      });
                                    },
                                  },
                              { type: 'divider' as const },
                              {
                                key: 'hard-delete',
                                icon: <DeleteOutlined />,
                                label: 'Xóa vĩnh viễn',
                                danger: true,
                                onClick: () => {
                                  Modal.confirm({
                                    title: `Xóa vĩnh viễn lớp ${r.code} — ${r.name}?`,
                                    content:
                                      'Chỉ xóa được lớp không còn sinh viên nào (phù hợp dọn lớp tạo nhầm/import sai).',
                                    okText: 'Xóa vĩnh viễn',
                                    cancelText: 'Hủy',
                                    okButtonProps: { danger: true },
                                    onOk: async () => {
                                      try {
                                        await organizationApi.lops.remove(r._id, true);
                                        message.success('Đã xóa vĩnh viễn lớp');
                                        void loadLops();
                                      } catch (err) {
                                        message.error(
                                          getApiErrorMessage(err, 'Không thể xóa vĩnh viễn lớp'),
                                        );
                                        throw err;
                                      }
                                    },
                                  });
                                },
                              },
                            ],
                          }}
                        >
                          <EyeOutlined /> Chi tiết
                        </Dropdown.Button>
                      ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'sinh-vien',
            label: selectedLop ? `Sinh viên — ${selectedLop.name}` : 'Sinh viên',
            children: (
              <Card
                className="org-card-stack-header border border-[var(--app-border)] shadow-none rounded-xl"
                title={
                  <div className="flex flex-col gap-2 py-0.5">
                    <span className="whitespace-normal break-words leading-snug">
                      {selectedLop ? `Danh sách sinh viên — ${selectedLop.name}` : 'Danh sách sinh viên'}
                    </span>
                    <Space wrap size={[8, 8]}>
                      <DownloadExcelTemplateButton
                        kind="sinh-vien"
                        size="small"
                        lopName={selectedLop?.name}
                        khoaName={getContextKhoaName(selectedLop)}
                        khoaHoc={academicYearToKhoaHoc(selectedLop?.academicYear)}
                      />
                      <ImportExcelButton
                        size="small"
                        onImport={(file) =>
                          organizationApi.sinhViens.import(file, selectedLop ? { lopId: selectedLop._id } : {})
                        }
                        onDone={() => {
                          void loadLops();
                          void loadSinhViens();
                        }}
                      />
                      <Button type="primary" size="small" icon={<PlusOutlined />} onClick={openCreateSvModal}>
                        Thêm
                      </Button>
                      {selectedSvIds.length > 0 && (
                        <Button
                          danger
                          size="small"
                          icon={<DeleteOutlined />}
                          loading={bulkDeleting}
                          onClick={handleBulkDeleteSv}
                        >
                          Xóa {selectedSvIds.length} sinh viên đã chọn
                        </Button>
                      )}
                    </Space>
                  </div>
                }
              >
                <div className="flex flex-wrap gap-2 mb-3 w-full">
                  <Select
                    placeholder="Tất cả các lớp"
                    className="w-full sm:w-[280px]"
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    value={selectedLop?._id}
                    onChange={handleSelectLopById}
                    options={lops.map((lop) => ({
                      value: lop._id,
                      label: `${lop.code} — ${lop.name}`,
                    }))}
                  />
                  <Input
                    prefix={<SearchOutlined />}
                    placeholder="Tìm theo MSSV, họ tên, email..."
                    className="w-full sm:w-[260px]"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                <p className="text-xs text-[var(--app-text-muted)] mb-2">
                  Bấm <strong>Import Excel</strong> trực tiếp (không cần chọn lớp trước nếu tệp đã có cột <strong>Khoa</strong> và <strong>Lớp</strong> — hệ thống tự tạo Lớp và tài khoản sinh viên, mật khẩu mặc định <strong>Pmtthc@123</strong>). Nếu import nhầm, có thể tick chọn nhiều dòng rồi bấm <strong>Xóa</strong> (chỉ áp dụng sinh viên chưa có hồ sơ).
                </p>

                <ResponsiveTable
                    rowKey="_id"
                    size="small"
                    loading={loading}
                    dataSource={sinhViens}
                    pagination={{ pageSize: 10 }}
                    rowSelection={{
                      selectedRowKeys: selectedSvIds,
                      onChange: (keys) => setSelectedSvIds(keys.map(String)),
                    }}
                    columns={[
                      { title: 'Mã SV', dataIndex: 'maSV', width: 120 },
                      { title: 'Họ tên', dataIndex: 'fullName' },
                      {
                        title: 'Lớp',
                        width: 240,
                        ellipsis: false,
                        render: (_, r) => {
                          const code = getLopCode(r);
                          const name = getLopDisplayName(r);
                          return (
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {code ? <Tag className="font-mono text-[11px] m-0 shrink-0">{code}</Tag> : null}
                              <span className="text-xs break-words min-w-0">{name}</span>
                            </div>
                          );
                        },
                      },
                      {
                        title: 'Email',
                        dataIndex: 'email',
                        ellipsis: true,
                        render: (email?: string) => (
                          <span className="font-mono text-xs text-[var(--app-text-muted)]">{email || '—'}</span>
                        ),
                      },
                      {
                        title: 'Trạng thái',
                        width: 130,
                        render: (_: unknown, r: SinhVien) => <ActivityStatusTag active={r.isActive} />,
                      },
                      {
                        title: 'Thao tác',
                        width: 150,
                        render: (_, r) => (
                          <Dropdown.Button
                            size="small"
                            icon={<DownOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSvDetailModal({ open: true, sv: r });
                            }}
                            menu={{
                              onClick: ({ domEvent }) => domEvent.stopPropagation(),
                              items: [
                                {
                                  key: 'edit',
                                  icon: <EditOutlined className="text-amber-500" />,
                                  label: 'Sửa',
                                  onClick: () => openEditSvModal(r),
                                },
                                {
                                  key: 'reset-password',
                                  icon: <KeyOutlined className="text-cyan-500" />,
                                  label: 'Đặt lại mật khẩu',
                                  onClick: () =>
                                    Modal.confirm({
                                      title: 'Đặt lại mật khẩu sinh viên?',
                                      content: `Mật khẩu tài khoản của ${r.fullName} (${r.email}) sẽ được đặt lại về mặc định (Pmtthc@123).`,
                                      okText: 'Đặt lại mật khẩu',
                                      cancelText: 'Hủy',
                                      onOk: async () => {
                                        try {
                                          const res = await organizationApi.sinhViens.resetPassword(r._id);
                                          message.success(
                                            res.data.message ||
                                              `Đã đặt lại mật khẩu mặc định (Pmtthc@123) cho ${r.fullName}`,
                                          );
                                        } catch (err) {
                                          message.error(
                                            getApiErrorMessage(err, 'Không thể đặt lại mật khẩu sinh viên'),
                                          );
                                          throw err;
                                        }
                                      },
                                    }),
                                },
                                r.isActive !== false
                                  ? {
                                      key: 'deactivate',
                                      icon: <StopOutlined className="text-amber-600" />,
                                      label: 'Ngừng hoạt động',
                                      onClick: () =>
                                        Modal.confirm({
                                          title: 'Ngừng hoạt động sinh viên?',
                                          content:
                                            'Sinh viên sẽ bị khóa đăng nhập và hiển thị Ngừng hoạt động, vẫn giữ nguyên lịch sử hồ sơ.',
                                          okText: 'Ngừng hoạt động',
                                          okButtonProps: { danger: true },
                                          onOk: async () => {
                                            try {
                                              await organizationApi.sinhViens.remove(r._id, false);
                                              message.success('Đã chuyển sang ngừng hoạt động');
                                              void loadSinhViens();
                                            } catch (err) {
                                              message.error(
                                                getApiErrorMessage(err, 'Không thể ngừng hoạt động sinh viên'),
                                              );
                                              throw err;
                                            }
                                          },
                                        }),
                                    }
                                  : {
                                      key: 'activate',
                                      icon: <CheckCircleOutlined className="text-emerald-500" />,
                                      label: <span className="text-emerald-600 dark:text-emerald-400">Kích hoạt lại</span>,
                                      onClick: () =>
                                        Modal.confirm({
                                          title: 'Kích hoạt lại sinh viên?',
                                          content: 'Sinh viên sẽ trở lại trạng thái Đang hoạt động.',
                                          okText: 'Kích hoạt lại',
                                          onOk: async () => {
                                            try {
                                              await organizationApi.sinhViens.update(r._id, { isActive: true });
                                              message.success('Đã kích hoạt lại');
                                              void loadSinhViens();
                                            } catch (err) {
                                              message.error(
                                                getApiErrorMessage(err, 'Không thể kích hoạt lại sinh viên'),
                                              );
                                              throw err;
                                            }
                                          },
                                        }),
                                    },
                                { type: 'divider' as const },
                                {
                                  key: 'hard-delete',
                                  icon: <DeleteOutlined />,
                                  label: 'Xóa vĩnh viễn',
                                  danger: true,
                                  onClick: () =>
                                    Modal.confirm({
                                      title: `Xóa vĩnh viễn sinh viên ${r.fullName} (${r.maSV})?`,
                                      content:
                                        'Xóa hẳn hồ sơ sinh viên và tài khoản đăng nhập (chỉ áp dụng khi sinh viên chưa từng nộp hồ sơ).',
                                      okText: 'Xóa vĩnh viễn',
                                      cancelText: 'Hủy',
                                      okButtonProps: { danger: true },
                                      onOk: async () => {
                                        try {
                                          await organizationApi.sinhViens.remove(r._id, true);
                                          message.success('Đã xóa vĩnh viễn sinh viên');
                                          void loadSinhViens();
                                        } catch (err) {
                                          message.error(
                                            getApiErrorMessage(err, 'Không thể xóa vĩnh viễn sinh viên'),
                                          );
                                          throw err;
                                        }
                                      },
                                    }),
                                },
                              ],
                            }}
                          >
                            <EyeOutlined /> Chi tiết
                          </Dropdown.Button>
                        ),
                      },
                    ]}
                  />
              </Card>
            ),
          },
        ]}
      />



      <Modal
        open={lopDetailModal.open}
        title={lopDetailModal.lop ? `Chi tiết lớp — ${lopDetailModal.lop.name}` : 'Chi tiết lớp'}
        onCancel={() => {
          setLopDetailModal({ open: false });
          setLopDetailStudentCount(null);
        }}
        footer={[
          <Button
            key="close"
            type="primary"
            onClick={() => {
              setLopDetailModal({ open: false });
              setLopDetailStudentCount(null);
            }}
          >
            Đóng
          </Button>,
        ]}
        width={520}
        destroyOnClose
      >
        {lopDetailModal.lop && (
          <Descriptions bordered size="small" column={1} className="mt-2">
            <Descriptions.Item label="Mã lớp">{lopDetailModal.lop.code || '—'}</Descriptions.Item>
            <Descriptions.Item label="Tên lớp">{lopDetailModal.lop.name || '—'}</Descriptions.Item>
            <Descriptions.Item label="Khoa">{refName(lopDetailModal.lop.khoaId as Khoa)}</Descriptions.Item>
            <Descriptions.Item label="Niên khóa">
              {lopDetailModal.lop.academicYear || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Số sinh viên">
              {lopDetailCountLoading
                ? 'Đang tải...'
                : lopDetailStudentCount == null
                  ? '—'
                  : `${lopDetailStudentCount} sinh viên`}
            </Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <Tag color={lopDetailModal.lop.isActive ? 'success' : 'default'}>
                {lopDetailModal.lop.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'}
              </Tag>
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>

      <Modal
        open={svDetailModal.open}
        title={svDetailModal.sv ? `Chi tiết sinh viên — ${svDetailModal.sv.fullName}` : 'Chi tiết sinh viên'}
        onCancel={() => setSvDetailModal({ open: false })}
        footer={[
          <Button key="close" onClick={() => setSvDetailModal({ open: false })}>
            Đóng
          </Button>,
          svDetailModal.sv ? (
            <Button
              key="edit"
              type="primary"
              icon={<EditOutlined />}
              onClick={() => {
                const sv = svDetailModal.sv!;
                setSvDetailModal({ open: false });
                openEditSvModal(sv);
              }}
            >
              Sửa
            </Button>
          ) : null,
        ]}
        width={920}
        centered
        styles={{ body: { maxHeight: 'calc(100dvh - 210px)', overflowY: 'auto' } }}
        destroyOnClose
      >
        {svDetailModal.sv && (() => {
          const sv = svDetailModal.sv;
          const descProps = { bordered: true, size: 'small' as const, column: { xs: 1, sm: 2 } };
          return (
            <Tabs
              items={[
                {
                  key: 'basic',
                  label: 'Thông tin chung',
                  children: (
                    <Descriptions {...descProps} className="mt-1">
                      <Descriptions.Item label="Mã SV">{textOrDash(sv.maSV)}</Descriptions.Item>
                      <Descriptions.Item label="Mã hồ sơ">{textOrDash(sv.maHoSo)}</Descriptions.Item>
                      <Descriptions.Item label="Họ và tên">{textOrDash(sv.fullName)}</Descriptions.Item>
                      <Descriptions.Item label="Giới tính">{genderLabel(sv.gender)}</Descriptions.Item>
                      <Descriptions.Item label="Trạng thái">{textOrDash(sv.status)}</Descriptions.Item>
                      <Descriptions.Item label="Ngày vào trường">{dateOrDash(sv.ngayVaoTruong)}</Descriptions.Item>
                      <Descriptions.Item label="Lớp học">{textOrDash(sv.lopHoc || getLopDisplayName(sv))}</Descriptions.Item>
                      <Descriptions.Item label="Cơ sở">{textOrDash(sv.coSo)}</Descriptions.Item>
                      <Descriptions.Item label="Diện đào tạo">{textOrDash(sv.dienDaoTao)}</Descriptions.Item>
                      <Descriptions.Item label="Loại hình đào tạo">{textOrDash(sv.loaiHinhDaoTao)}</Descriptions.Item>
                      <Descriptions.Item label="Khoa">{textOrDash(typeof sv.khoaId === 'object' ? sv.khoaId?.name : '')}</Descriptions.Item>
                      <Descriptions.Item label="Ngành">{textOrDash(sv.nganh)}</Descriptions.Item>
                      <Descriptions.Item label="Chuyên ngành">{textOrDash(sv.chuyenNganh)}</Descriptions.Item>
                      <Descriptions.Item label="Khóa học">{textOrDash(sv.khoaHoc)}</Descriptions.Item>
                      <Descriptions.Item label="Niên khóa">{textOrDash(sv.nienKhoa)}</Descriptions.Item>
                      <Descriptions.Item label="Tên phân hệ">{textOrDash(sv.tenPhanHe)}</Descriptions.Item>
                      <Descriptions.Item label="Trường tốt nghiệp">{textOrDash(sv.truongTotNghiep)}</Descriptions.Item>
                      <Descriptions.Item label="Nguyên quán">{textOrDash(sv.nguyenQuan)}</Descriptions.Item>
                      <Descriptions.Item label="Quận/Huyện">{textOrDash(sv.quanHuyen)}</Descriptions.Item>
                      <Descriptions.Item label="Phường/Xã">{textOrDash(sv.phuongXa)}</Descriptions.Item>
                      <Descriptions.Item label="Tên tỉnh">{textOrDash(sv.tenTinh)}</Descriptions.Item>
                      <Descriptions.Item label="Tên huyện">{textOrDash(sv.tenHuyen)}</Descriptions.Item>
                      <Descriptions.Item label="Ghi chú" span={2}>{textOrDash(sv.ghiChu)}</Descriptions.Item>
                      <Descriptions.Item label="Hoạt động">
                        <ActivityStatusTag active={sv.isActive} />
                      </Descriptions.Item>
                    </Descriptions>
                  ),
                },
                {
                  key: 'personal',
                  label: 'Cá nhân & CCCD',
                  children: (
                    <Descriptions {...descProps} className="mt-1">
                      <Descriptions.Item label="Ngày sinh">{dateOrDash(sv.dateOfBirth)}</Descriptions.Item>
                      <Descriptions.Item label="Dân tộc">{textOrDash(sv.danToc)}</Descriptions.Item>
                      <Descriptions.Item label="Tôn giáo">{textOrDash(sv.tonGiao)}</Descriptions.Item>
                      <Descriptions.Item label="Quốc tịch">{textOrDash(sv.quocTich)}</Descriptions.Item>
                      <Descriptions.Item label="Khu vực">{textOrDash(sv.khuVuc)}</Descriptions.Item>
                      <Descriptions.Item label="Số CCCD">{textOrDash(sv.soCCCD)}</Descriptions.Item>
                      <Descriptions.Item label="Ngày cấp">{dateOrDash(sv.ngayCapCCCD)}</Descriptions.Item>
                      <Descriptions.Item label="Nơi cấp">{textOrDash(sv.noiCapCCCD)}</Descriptions.Item>
                      <Descriptions.Item label="Đối tượng">{textOrDash(sv.doiTuong)}</Descriptions.Item>
                      <Descriptions.Item label="Chính sách">{textOrDash(sv.chinhSach)}</Descriptions.Item>
                      <Descriptions.Item label="Ngày vào Đoàn">{dateOrDash(sv.ngayVaoDoan)}</Descriptions.Item>
                      <Descriptions.Item label="Ngày vào Đảng">{dateOrDash(sv.ngayVaoDang)}</Descriptions.Item>
                    </Descriptions>
                  ),
                },
                {
                  key: 'contact',
                  label: 'Liên hệ',
                  children: (
                    <Descriptions {...descProps} className="mt-1">
                      <Descriptions.Item label="Email">{textOrDash(sv.email)}</Descriptions.Item>
                      <Descriptions.Item label="Điện thoại">{textOrDash(sv.phone)}</Descriptions.Item>
                      <Descriptions.Item label="Địa chỉ liên hệ" span={2}>{textOrDash(sv.diaChiLienHe)}</Descriptions.Item>
                      <Descriptions.Item label="Nơi sinh" span={2}>{textOrDash(sv.noiSinh)}</Descriptions.Item>
                      <Descriptions.Item label="Địa chỉ thường trú" span={2}>{textOrDash(sv.diaChiThuongTru)}</Descriptions.Item>
                    </Descriptions>
                  ),
                },
                {
                  key: 'bank',
                  label: 'Ngân hàng',
                  children: (
                    <Descriptions {...descProps} className="mt-1">
                      <Descriptions.Item label="Tên ngân hàng">{textOrDash(sv.tenNganHang)}</Descriptions.Item>
                      <Descriptions.Item label="Tên chi nhánh">{textOrDash(sv.tenChiNhanh)}</Descriptions.Item>
                      <Descriptions.Item label="Tên chủ tài khoản">{textOrDash(sv.tenChuTaiKhoan)}</Descriptions.Item>
                      <Descriptions.Item label="Số tài khoản">{textOrDash(sv.soTaiKhoan)}</Descriptions.Item>
                    </Descriptions>
                  ),
                },
                {
                  key: 'family',
                  label: 'Gia đình',
                  children: (
                    <Descriptions {...descProps} className="mt-1">
                      <Descriptions.Item label="Họ tên cha">{textOrDash(sv.hoTenCha)}</Descriptions.Item>
                      <Descriptions.Item label="Họ tên mẹ">{textOrDash(sv.hoTenMe)}</Descriptions.Item>
                      <Descriptions.Item label="Năm sinh (cha)">{textOrDash(sv.namSinhCha)}</Descriptions.Item>
                      <Descriptions.Item label="Nghề nghiệp (cha)">{textOrDash(sv.ngheNgiepCha)}</Descriptions.Item>
                      <Descriptions.Item label="SĐT cha">{textOrDash(sv.sdtCha)}</Descriptions.Item>
                      <Descriptions.Item label="Năm sinh (mẹ)">{textOrDash(sv.namSinhMe)}</Descriptions.Item>
                      <Descriptions.Item label="Nghề nghiệp (mẹ)">{textOrDash(sv.ngheNgiepMe)}</Descriptions.Item>
                      <Descriptions.Item label="SĐT mẹ">{textOrDash(sv.sdtMe)}</Descriptions.Item>
                    </Descriptions>
                  ),
                },
              ]}
            />
          );
        })()}
      </Modal>

      <Modal

        open={lopModal.open}

        title={lopModal.editing ? 'Sửa lớp' : 'Thêm lớp'}

        onCancel={() => setLopModal({ open: false })}

        onOk={confirmSaveLop}

        okText="Lưu"

        keyboard={false}

      >

        <Form form={lopForm} layout="vertical">

          <Form.Item
            name="khoaId"
            label="Khoa"
            rules={[{ required: true, message: 'Vui lòng chọn Khoa' }]}
          >
            <Select
              placeholder="Chọn Khoa"
              showSearch
              optionFilterProp="label"
              options={khoas.map((k) => ({ value: k._id, label: k.name }))}
            />
          </Form.Item>

          <Form.Item
            name="code"
            label="Mã lớp"
            extra="VD: KTPM0121 (nếu để trống khi thêm mới, hệ thống tự sinh mã)"
          >
            <Input
              placeholder="VD: KTPM0121"
              maxLength={15}
              onPressEnter={handleLopEnterSave}
            />
          </Form.Item>
          <Form.Item
            name="name"
            label="Tên lớp"
            validateFirst
            extra={lopModal.editing ? 'Sửa tên lớp sẽ tự động cập nhật đồng bộ sang toàn bộ sinh viên trong lớp.' : undefined}
            rules={[
              { required: true, message: 'Vui lòng nhập tên lớp' },
              noWhitespaceOnlyRule,
              lopMaxLengthRule,
              lopNamePatternRule,
            ]}
          >
            <Input maxLength={LOP_FIELD_MAX_LENGTH} onPressEnter={handleLopEnterSave} />
          </Form.Item>

          <Form.Item
            name="academicYear"
            label="Niên khóa"
            validateFirst
            rules={[noWhitespaceOnlyRule, academicYearRule]}
            normalize={(value) => restrictDigitsInput(value, ACADEMIC_YEAR_LENGTH)}
          >
            <Input
              placeholder="VD: 2026"
              maxLength={ACADEMIC_YEAR_LENGTH}
              inputMode="numeric"
              onPressEnter={handleLopEnterSave}
            />
          </Form.Item>

        </Form>

      </Modal>

      <Modal
        open={svModal.open}
        title={svModal.editing ? 'Sửa sinh viên' : 'Thêm sinh viên'}
        onCancel={() => setSvModal({ open: false })}
        onOk={confirmSaveSv}
        okText="Lưu"
        keyboard={false}
        width={920}
        centered
        styles={{ body: { maxHeight: 'calc(100dvh - 210px)', overflowY: 'auto' } }}
        destroyOnClose
      >
        <Form
          form={svForm}
          layout="vertical"
          initialValues={{
            quocTich: 'Việt Nam',
            gender: 'male',
            status: 'Đang học',
            loaiHinhDaoTao: 'Chính quy',
            noiCapCCCD: NOI_CAP_CCCD_DEFAULT,
          }}
        >
          <Tabs
            destroyInactiveTabPane={false}
            items={[
              {
                key: 'basic',
                label: 'Thông tin chung',
                forceRender: true,
                children: (
                  <Row gutter={16}>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="maSV"
                        label="Mã SV"
                        extra="Để trống khi thêm mới để tự sinh, hoặc nhập đúng MSSV (VD: 2100885)"
                      >
                        <Input placeholder="VD: 2100885" maxLength={SV_CODE_MAX_LENGTH} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="maHoSo"
                        label="Mã hồ sơ"
                        rules={svModal.editing ? [] : [requiredMsg('mã hồ sơ')]}
                      >
                        <Input disabled placeholder="Tự sinh theo năm hiện tại" maxLength={50} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="fullName"
                        label="Họ và tên"
                        validateFirst
                        rules={[
                          requiredMsg('họ tên'),
                          noWhitespaceOnlyRule,
                          svNameMaxLengthRule,
                          svNamePatternRule,
                        ]}
                      >
                        <Input maxLength={SV_FIELD_MAX_LENGTH} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="gender" label="Giới tính" rules={[requiredSelectMsg('giới tính')]}>
                        <Select
                          options={[
                            { value: 'male', label: 'Nam' },
                            { value: 'female', label: 'Nữ' },
                            { value: 'other', label: 'Khác' },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="status" label="Trạng thái" rules={[requiredSelectMsg('trạng thái')]}>
                        <Select options={SV_STATUS_OPTIONS} placeholder="Chọn trạng thái" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="ngayVaoTruong" label="Ngày vào trường">
                        <DatePicker
                          className="w-full"
                          format={DATE_DISPLAY_FORMAT}
                          disabledDate={disableHistoricalDate}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="lopId"
                        label="Lớp"
                        rules={[requiredSelectMsg('lớp')]}
                      >
                        <Select
                          placeholder="Chọn lớp (Mã lớp — Tên lớp)"
                          showSearch
                          optionFilterProp="label"
                          options={lops.map((l) => ({
                            value: l._id,
                            label: `${l.code} — ${l.name}`,
                          }))}
                          onChange={(nextLopId: string) => {
                            const matched = lops.find((l) => l._id === nextLopId);
                            if (matched) {
                              svForm.setFieldValue('lopHoc', matched.name);
                              const kh = academicYearToKhoaHoc(matched.academicYear);
                              if (kh && !svForm.getFieldValue('khoaHoc')) {
                                svForm.setFieldValue('khoaHoc', kh);
                              }
                            }
                          }}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="coSo" label="Cơ sở">
                        <Select options={CO_SO_OPTIONS} placeholder="Chọn cơ sở" allowClear />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="dienDaoTao" label="Diện đào tạo">
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="loaiHinhDaoTao"
                        label="Loại hình đào tạo"
                        rules={[requiredSelectMsg('loại hình đào tạo')]}
                      >
                        <Select
                          options={LOAI_HINH_DAO_TAO_OPTIONS}
                          placeholder="Chọn loại hình đào tạo"
                          showSearch
                          optionFilterProp="label"
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item label="Khoa">
                        <Input
                          disabled
                          value={
                            getContextKhoaName(
                              (svLopIdWatch ? lops.find((l) => l._id === svLopIdWatch) ?? null : null) ??
                                selectedLop ??
                                (svModal.editing
                                  ? lops.find((l) => l._id === refId(svModal.editing?.lopId)) ?? null
                                  : null),
                            ) ||
                            (typeof svModal.editing?.khoaId === 'object' && svModal.editing?.khoaId
                              ? svModal.editing.khoaId.name
                              : '')
                          }
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="nganh" label="Ngành" rules={[requiredMsg('ngành')]}>
                        <Input maxLength={150} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="chuyenNganh" label="Chuyên ngành" rules={[requiredMsg('chuyên ngành')]}>
                        <Input maxLength={150} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="khoaHoc" label="Khóa học" rules={[requiredMsg('khóa học')]}>
                        <Input
                          disabled={Boolean(selectedLop?.academicYear)}
                          maxLength={50}
                          placeholder={selectedLop?.academicYear ? 'Theo niên khóa lớp' : 'VD: K22'}
                          onPressEnter={handleSvEnterSave}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="nienKhoa" label="Niên khóa">
                        <Input maxLength={50} placeholder="VD: 2019 - 2023" onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="tenPhanHe" label="Tên phân hệ">
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="truongTotNghiep" label="Trường tốt nghiệp">
                        <Input maxLength={255} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="nguyenQuan" label="Nguyên quán">
                        <Input maxLength={255} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="quanHuyen" label="Quận/Huyện">
                        <Input maxLength={150} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="phuongXa" label="Phường/Xã">
                        <Input maxLength={150} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="tenTinh" label="Tên tỉnh">
                        <Input maxLength={150} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="tenHuyen" label="Tên huyện">
                        <Input maxLength={150} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item name="ghiChu" label="Ghi chú">
                        <Input.TextArea rows={2} maxLength={500} />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
              {
                key: 'personal',
                label: 'Cá nhân & CCCD',
                forceRender: true,
                children: (
                  <Row gutter={16}>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="dateOfBirth"
                        label="Ngày sinh"
                        rules={[requiredSelectMsg('ngày sinh')]}
                      >
                        <DatePicker
                          className="w-full"
                          format={DATE_DISPLAY_FORMAT}
                          disabledDate={disableDateOfBirth}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="danToc" label="Dân tộc">
                        <Input maxLength={50} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="tonGiao" label="Tôn giáo">
                        <Input maxLength={50} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="quocTich" label="Quốc tịch" rules={[requiredMsg('quốc tịch')]}>
                        <Input maxLength={50} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="khuVuc" label="Khu vực">
                        <Input maxLength={50} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="soCCCD"
                        label="Số CCCD"
                        normalize={normalizeCccdInput}
                        rules={[optionalCccdRule]}
                      >
                        <Input
                          maxLength={CCCD_MAX_LENGTH}
                          inputMode="numeric"
                          placeholder="9 hoặc 12 số"
                          onPressEnter={handleSvEnterSave}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="ngayCapCCCD" label="Ngày cấp">
                        <DatePicker
                          className="w-full"
                          format={DATE_DISPLAY_FORMAT}
                          disabledDate={disableHistoricalDate}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="noiCapCCCD" label="Nơi cấp">
                        <AutoComplete
                          options={NOI_CAP_CCCD_OPTIONS}
                          placeholder="Chọn hoặc nhập nơi cấp"
                          filterOption={(input, option) =>
                            String(option?.label || '').toLowerCase().includes(input.toLowerCase())
                          }
                        >
                          <Input maxLength={150} onPressEnter={handleSvEnterSave} />
                        </AutoComplete>
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="doiTuong" label="Đối tượng">
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="chinhSach" label="Chính sách">
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="ngayVaoDoan" label="Ngày vào Đoàn">
                        <DatePicker
                          className="w-full"
                          format={DATE_DISPLAY_FORMAT}
                          disabledDate={disableHistoricalDate}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item name="ngayVaoDang" label="Ngày vào Đảng">
                        <DatePicker
                          className="w-full"
                          format={DATE_DISPLAY_FORMAT}
                          disabledDate={disableHistoricalDate}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
              {
                key: 'contact',
                label: 'Liên hệ',
                forceRender: true,
                children: (
                  <Row gutter={16}>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="email"
                        label="Email"
                        validateFirst
                        rules={[
                          { required: true, message: 'Vui lòng nhập Email' },
                          noWhitespaceOnlyRule,
                          ctutEmailRule,
                          createOrgEmailDuplicateRule(allOrgEmails, svModal.editing?.email),
                        ]}
                      >
                        <Input placeholder="Nhập email sinh viên" onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="phone"
                        label="Điện thoại"
                        normalize={normalizePhoneInput}
                        rules={[optionalPhoneRule]}
                      >
                        <Input placeholder="Nhập số điện thoại" maxLength={PHONE_MAX_LENGTH} inputMode="numeric" onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item
                        name="diaChiLienHe"
                        label="Địa chỉ liên hệ"
                      >
                        <Input.TextArea rows={2} maxLength={255} />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item name="noiSinh" label="Nơi sinh">
                        <Input.TextArea rows={2} maxLength={255} />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item
                        name="diaChiThuongTru"
                        label="Địa chỉ thường trú"
                      >
                        <Input.TextArea rows={2} maxLength={255} />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
              {
                key: 'bank',
                label: 'Ngân hàng',
                forceRender: true,
                children: (
                  <Row gutter={16}>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="tenNganHang"
                        label="Tên ngân hàng"
                      >
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="tenChiNhanh"
                        label="Tên chi nhánh"
                      >
                        <Input maxLength={150} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="tenChuTaiKhoan"
                        label="Tên chủ tài khoản"
                      >
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="soTaiKhoan"
                        label="Số tài khoản"
                        normalize={normalizeBankAccountInput}
                        rules={[optionalBankAccountRule]}
                      >
                        <Input
                          maxLength={BANK_ACCOUNT_MAX}
                          inputMode="numeric"
                          placeholder="6–20 chữ số"
                          onPressEnter={handleSvEnterSave}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
              {
                key: 'family',
                label: 'Gia đình',
                forceRender: true,
                children: (
                  <Row gutter={16}>
                    <Col xs={24} md={12}>
                      <Form.Item name="hoTenCha" label="Họ tên cha">
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item name="hoTenMe" label="Họ tên mẹ">
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="namSinhCha"
                        label="Năm sinh (cha)"
                        normalize={normalizeBirthYearInput}
                        rules={[createOptionalBirthYearRule('Năm sinh (cha)')]}
                      >
                        <Input maxLength={4} inputMode="numeric" placeholder="VD: 1975" onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="ngheNgiepCha"
                        label="Nghề nghiệp (cha)"
                      >
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="sdtCha"
                        label="SĐT cha"
                        normalize={normalizePhoneInput}
                        rules={[optionalPhoneRule]}
                      >
                        <Input maxLength={PHONE_MAX_LENGTH} inputMode="numeric" onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="namSinhMe"
                        label="Năm sinh (mẹ)"
                        normalize={normalizeBirthYearInput}
                        rules={[createOptionalBirthYearRule('Năm sinh (mẹ)')]}
                      >
                        <Input maxLength={4} inputMode="numeric" placeholder="VD: 1978" onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="ngheNgiepMe"
                        label="Nghề nghiệp (mẹ)"
                      >
                        <Input maxLength={100} onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="sdtMe"
                        label="SĐT mẹ"
                        normalize={normalizePhoneInput}
                        rules={[optionalPhoneRule]}
                      >
                        <Input maxLength={PHONE_MAX_LENGTH} inputMode="numeric" onPressEnter={handleSvEnterSave} />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
            ]}
          />
        </Form>
      </Modal>

    </div>

  );

}


