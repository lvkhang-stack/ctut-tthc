import { useEffect, useState } from 'react';
import { Modal, Form, Input, Select, Switch } from 'antd';
import { ROLES, USER_ROLE_OPTIONS } from '@/shared/constants/roles';
import { ctutEmailRule, standardEmailRule } from '@/shared/utils/ctutEmail';
import { normalizePhoneInput, optionalPhoneRule, PHONE_MAX_LENGTH } from '@/shared/utils/phoneInput';
import { organizationApi } from '@/features/organization/services/organizationApi';
import type { BoMon, Khoa, Lop, PhongBan } from '@/features/organization/types/organization.types';
import { previewGiangVienMa, previewSinhVienMa } from '@/features/organization/utils/orgCodePreview';
import type { UserListItem } from '../types/users.types';

interface UserFormModalProps {
  open: boolean;
  onCancel: () => void;
  onSave: (values: any) => void;
  editingUser: UserListItem | null;
  currentUserId?: string;
  submitting: boolean;
}

/** Hiệu trưởng / Phó hiệu trưởng thuộc cấp trường — không gắn khoa/bộ môn */
const isSchoolLevelRole = (role?: string) =>
  role === ROLES.PRINCIPAL || role === ROLES.VICE_PRINCIPAL;

/** Trưởng khoa / Phó trưởng khoa / Trợ lý khoa — chỉ cần khoa, không cần bộ môn */
const isFacultyLevelRole = (role?: string) =>
  role === ROLES.FACULTY_MANAGER ||
  role === ROLES.DEPUTY_FACULTY_MANAGER ||
  role === ROLES.KHOA_ASSISTANT;

/** Trưởng bộ môn / Phó trưởng bộ môn — bắt buộc khoa và bộ môn */
const isDepartmentLevelRole = (role?: string) =>
  role === ROLES.DEPARTMENT_CHAIR || role === ROLES.DEPUTY_DEPARTMENT_CHAIR;

/** Phòng / Trung tâm / Hành chính / Trợ lý phòng-TT — nhập đơn vị, không gắn khoa/bộ môn */
const isOfficeLevelRole = (role?: string) =>
  role === ROLES.DEPARTMENT_HEAD ||
  role === ROLES.DEPUTY_DEPARTMENT_HEAD ||
  role === ROLES.CENTER_DIRECTOR ||
  role === ROLES.DEPUTY_CENTER_DIRECTOR ||
  role === ROLES.PHONG_ASSISTANT ||
  role === ROLES.TRUNG_TAM_ASSISTANT ||
  role === ROLES.OFFICE_STAFF;

const PRIMARY_ADMIN_EMAIL = 'admintthc@ctuet.edu.vn';

export function UserFormModal({ open, onCancel, onSave, editingUser, currentUserId, submitting }: UserFormModalProps) {
  const isEditingSelf = Boolean(editingUser && currentUserId && editingUser._id === currentUserId);
  const isPrimaryAdmin =
    String(editingUser?.email || '').trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
  const isProtectedAccount = isEditingSelf || isPrimaryAdmin;
  const [form] = Form.useForm();
  const selectedRole = Form.useWatch('role', form);
  const khoaId = Form.useWatch('khoaId', form);
  const lopId = Form.useWatch('lopId', form);
  const [khoas, setKhoas] = useState<Khoa[]>([]);
  const [boMons, setBoMons] = useState<BoMon[]>([]);
  const [lops, setLops] = useState<Lop[]>([]);
  const [existingGvCodes, setExistingGvCodes] = useState<string[]>([]);
  const [existingSvCodes, setExistingSvCodes] = useState<string[]>([]);
  const [phongBans, setPhongBans] = useState<PhongBan[]>([]);

  const schoolLevel = isSchoolLevelRole(selectedRole);
  const facultyLevel = isFacultyLevelRole(selectedRole);
  const departmentLevel = isDepartmentLevelRole(selectedRole);
  const officeLevel = isOfficeLevelRole(selectedRole);
  const isStudent = selectedRole === ROLES.STUDENT;
  const isLecturer = selectedRole === ROLES.LECTURER;
  const showKhoaBoMon = Boolean(selectedRole) && !schoolLevel && !officeLevel;
  const showBoMon = showKhoaBoMon && !facultyLevel && !isStudent;
  const showPhongBan = officeLevel;
  const showLopStudent = isStudent;

  useEffect(() => {
    if (open) organizationApi.khoas.all().then((r) => setKhoas(r.data.data));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    organizationApi.phongBans
      .all()
      .then((r) => setPhongBans(r.data.data))
      .catch(() => setPhongBans([]));
  }, [open]);

  useEffect(() => {
    if (!khoaId || schoolLevel || facultyLevel || officeLevel) {
      setBoMons([]);
      return;
    }
    organizationApi.boMons.list({ khoaId, limit: 200 }).then((r) => setBoMons(r.data.data));
  }, [khoaId, schoolLevel, facultyLevel, officeLevel]);

  useEffect(() => {
    if (schoolLevel || facultyLevel || officeLevel || !isStudent) {
      setLops([]);
      return;
    }
    if (!khoaId) {
      setLops([]);
      return;
    }
    organizationApi.lops.list({ khoaId, limit: 200 }).then((r) => setLops(r.data.data));
  }, [khoaId, schoolLevel, facultyLevel, officeLevel, isStudent]);

  useEffect(() => {
    if (!open || !officeLevel) return;
    const currentId = form.getFieldValue('phongBanId');
    if (!currentId) return;
    const unit = phongBans.find((item) => item._id === currentId);
    if (!unit) return;
    const isCenterRole =
      selectedRole === ROLES.CENTER_DIRECTOR ||
      selectedRole === ROLES.DEPUTY_CENTER_DIRECTOR ||
      selectedRole === ROLES.TRUNG_TAM_ASSISTANT;
    const isPhongRole = selectedRole !== ROLES.OFFICE_STAFF && !isCenterRole;
    if ((isCenterRole && unit.kind !== 'trung_tam') || (isPhongRole && unit.kind !== 'phong')) {
      form.setFieldValue('phongBanId', undefined);
    }
  }, [open, officeLevel, selectedRole, phongBans, form]);

  useEffect(() => {
    if (!open || editingUser) return;
    if (isLecturer && khoaId) {
      organizationApi.giangViens
        .list({ khoaId, limit: 500, isActive: 'all' })
        .then((r) => setExistingGvCodes(r.data.data.map((g) => g.maGV)))
        .catch(() => setExistingGvCodes([]));
    } else {
      setExistingGvCodes([]);
    }
  }, [open, editingUser, isLecturer, khoaId]);

  useEffect(() => {
    if (!open || editingUser) return;
    if (isStudent && lopId) {
      organizationApi.sinhViens
        .list({ lopId, limit: 500, isActive: 'all' })
        .then((r) => setExistingSvCodes(r.data.data.map((s) => s.maSV)))
        .catch(() => setExistingSvCodes([]));
    } else {
      setExistingSvCodes([]);
    }
  }, [open, editingUser, isStudent, lopId]);

  useEffect(() => {
    if (!open || editingUser) return;
    if (isLecturer) {
      const khoa = khoas.find((k) => k._id === khoaId);
      form.setFieldValue('maGV', previewGiangVienMa(khoa?.code, existingGvCodes));
    }
  }, [open, editingUser, isLecturer, khoaId, khoas, existingGvCodes, form]);

  useEffect(() => {
    if (!open || editingUser) return;
    if (isStudent) {
      const lop = lops.find((l) => l._id === lopId);
      form.setFieldValue('studentId', previewSinhVienMa(lop?.code, existingSvCodes));
    }
  }, [open, editingUser, isStudent, lopId, lops, existingSvCodes, form]);

  useEffect(() => {
    if (!open) return;

    const load = async () => {
      if (editingUser) {
        form.setFieldsValue({
          fullName: editingUser.fullName,
          email: editingUser.email,
          role: editingUser.role === ROLES.ACADEMIC_ADVISOR ? ROLES.LECTURER : editingUser.role,
          department: editingUser.department || '',
          phongBanId: editingUser.phongBanId || undefined,
          faculty: editingUser.faculty || '',
          khoaId: editingUser.khoaId,
          boMonId: editingUser.boMonId,
          lopId: editingUser.lopId,
          studentId: editingUser.studentId || '',
          phone: editingUser.phone || '',
          isActive: editingUser.isActive,
        });

        if (
          (editingUser.role === ROLES.LECTURER || editingUser.role === ROLES.ACADEMIC_ADVISOR) &&
          editingUser.giangVienId
        ) {
          try {
            const gvRes = await organizationApi.giangViens.list({ limit: 500 });
            const gv = gvRes.data.data.find((item) => item._id === editingUser.giangVienId);
            if (gv) {
              form.setFieldsValue({
                maGV: gv.maGV,
                khoaId: typeof gv.khoaId === 'object' ? gv.khoaId?._id : gv.khoaId || editingUser.khoaId,
                boMonId: typeof gv.boMonId === 'object' ? gv.boMonId?._id : gv.boMonId || editingUser.boMonId,
              });
            }
          } catch {
            // bỏ qua
          }
        }
      } else {
        form.resetFields();
        form.setFieldsValue({ isActive: true });
      }
    };

    void load();
  }, [open, editingUser, form]);

  useEffect(() => {
    if (!open) return;
    const email = form.getFieldValue('email');
    if (email) {
      form.validateFields(['email']).catch(() => undefined);
    } else {
      form.setFields([{ name: 'email', errors: [] }]);
    }
  }, [selectedRole, open, form]);

  useEffect(() => {
    if (!open || !schoolLevel) return;
    form.setFieldsValue({
      khoaId: undefined,
      boMonId: undefined,
      lopId: undefined,
      faculty: '',
      department: '',
    });
  }, [schoolLevel, open, form]);

  useEffect(() => {
    if (!open || !facultyLevel) return;
    form.setFieldsValue({
      boMonId: undefined,
      lopId: undefined,
      department: '',
    });
  }, [facultyLevel, open, form]);

  useEffect(() => {
    if (!open || !officeLevel) return;
    form.setFieldsValue({
      khoaId: undefined,
      boMonId: undefined,
      lopId: undefined,
      faculty: '',
    });
  }, [officeLevel, open, form]);

  useEffect(() => {
    if (!open || !officeLevel || !editingUser || !phongBans.length) return;
    const current = form.getFieldValue('phongBanId');
    if (current) return;
    const matched = phongBans.find(
      (item) =>
        item.name.trim().toLowerCase() === String(editingUser.department || '').trim().toLowerCase(),
    );
    if (matched) form.setFieldValue('phongBanId', matched._id);
  }, [open, officeLevel, editingUser, phongBans, form]);

  const withOrgNames = (values: {
    khoaId?: string;
    boMonId?: string;
    faculty?: string;
    department?: string;
  }) => {
    const khoa = khoas.find((k) => k._id === values.khoaId);
    const boMon = boMons.find((b) => b._id === values.boMonId);
    return {
      ...values,
      faculty: khoa?.name || '',
      department: boMon?.name || '',
    };
  };

  const handleSubmit = () => {
    form
      .validateFields()
      .then((values) => {
        if (isSchoolLevelRole(values.role)) {
          onSave({
            ...values,
            khoaId: null,
            boMonId: null,
            lopId: null,
            faculty: '',
            department: '',
          });
          return;
        }
        if (isFacultyLevelRole(values.role)) {
          const khoa = khoas.find((k) => k._id === values.khoaId);
          onSave({
            ...values,
            boMonId: null,
            lopId: null,
            department: '',
            faculty: khoa?.name || '',
          });
          return;
        }
        if (isOfficeLevelRole(values.role)) {
          const unit = phongBans.find((item) => item._id === values.phongBanId);
          onSave({
            ...values,
            khoaId: null,
            boMonId: null,
            lopId: null,
            faculty: '',
            phongBanId: values.phongBanId || null,
            department: unit?.name || String(values.department || '').trim(),
          });
          return;
        }
        if (values.role === ROLES.LECTURER) {
          onSave({
            ...withOrgNames(values),
            lopId: null,
            studentId: undefined,
            maGV: undefined,
          });
          return;
        }
        if (values.role === ROLES.STUDENT) {
          onSave({
            ...withOrgNames(values),
            studentId: undefined,
            maGV: undefined,
          });
          return;
        }
        onSave({ ...withOrgNames(values), maGV: undefined, studentId: undefined });
      })
      .catch(() => {
        // Lỗi validation đã hiển thị trực tiếp trên từng trường
      });
  };

  const emailRules = [
    { required: true, message: 'Vui lòng nhập Email' },
    isStudent ? ctutEmailRule : standardEmailRule,
  ];

  const roleSelectOptions =
    editingUser?.role === ROLES.STUDENT
      ? USER_ROLE_OPTIONS
      : USER_ROLE_OPTIONS.map((group) => ({
          ...group,
          options: group.options.filter((opt) => opt.value !== ROLES.STUDENT),
        })).filter((group) => group.options.length > 0);

  return (
    <Modal
      open={open}
      title={
        <span className="text-base font-semibold text-[var(--app-text)]">
          {editingUser ? 'Cập nhật tài khoản' : 'Thêm tài khoản mới'}
        </span>
      }
      okText={editingUser ? 'Cập nhật' : 'Thêm mới'}
      cancelText="Hủy bỏ"
      onCancel={onCancel}
      onOk={handleSubmit}
      confirmLoading={submitting}
      destroyOnClose
      okButtonProps={{ className: 'bg-blue-600 font-bold' }}
      cancelButtonProps={{ className: 'font-semibold' }}
      width={520}
    >
      <Form
        form={form}
        layout="vertical"
        name="userForm"
        className="pt-4"
        initialValues={{ isActive: true }}
      >
        <Form.Item
          name="fullName"
          label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Họ và tên</span>}
          rules={[{ required: true, message: 'Vui lòng nhập họ và tên' }]}
        >
          <Input
            placeholder="Nhập họ và tên"
            className="h-10 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
          />
        </Form.Item>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Form.Item
            name="role"
            label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Vai trò hệ thống</span>}
            rules={[{ required: true, message: 'Vui lòng chọn vai trò' }]}
            extra={
              !editingUser
                ? 'Tài khoản sinh viên được tạo tự động khi nhập Excel tại Lớp & Sinh viên.'
                : undefined
            }
          >
            <Select
              placeholder="Chọn vai trò"
              className="h-10 rounded-lg"
              disabled={editingUser?.role === ROLES.STUDENT || isProtectedAccount}
              options={roleSelectOptions}
            />
          </Form.Item>

          <Form.Item
            name="phone"
            label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Số điện thoại</span>}
            normalize={normalizePhoneInput}
            rules={[optionalPhoneRule]}
          >
            <Input
              placeholder="Nhập số điện thoại"
              maxLength={PHONE_MAX_LENGTH}
              inputMode="numeric"
              className="h-10 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
            />
          </Form.Item>
        </div>

        <Form.Item
          key={`email-rule-${isStudent ? 'student' : 'staff'}`}
          name="email"
          label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Địa chỉ Email</span>}
          dependencies={['role']}
          validateFirst
          rules={emailRules}
          extra={
            isStudent
              ? 'Sinh viên phải dùng email @student.ctuet.edu.vn. Hồ sơ chi tiết quản lý tại Lớp & Sinh viên; các trường cơ bản (họ tên, email, SĐT, mã SV, lớp) đồng bộ tự động.'
              : isLecturer
                ? 'Sẽ tự tạo/cập nhật hồ sơ trên trang Giảng viên (cùng email)'
                : schoolLevel
                  ? 'Cấp Ban Giám hiệu — không cần chọn đơn vị'
                  : facultyLevel
                    ? selectedRole === ROLES.KHOA_ASSISTANT
                      ? 'Chuyên viên khoa — theo dõi đơn thuộc khoa được chọn'
                      : 'Cấp khoa — chọn đúng khoa phụ trách'
                    : officeLevel
                      ? selectedRole === ROLES.PHONG_ASSISTANT
                        ? 'Chuyên viên phòng — chọn đúng phòng ban phụ trách'
                        : selectedRole === ROLES.TRUNG_TAM_ASSISTANT
                          ? 'Chuyên viên trung tâm — chọn đúng trung tâm phụ trách'
                          : 'Cấp phòng ban — chọn đúng phòng ban phụ trách'
                      : 'Dùng email công vụ (@ctuet.edu.vn) hoặc email hợp lệ'
          }
        >
          <Input
            placeholder="Nhập địa chỉ email"
            disabled={isProtectedAccount}
            className="h-10 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
          />
        </Form.Item>

        {isStudent && (
          <Form.Item
            name="studentId"
            label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Mã sinh viên</span>}
          >
            <Input
              disabled
              placeholder="Chọn lớp để xem mã"
              className="h-10 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
            />
          </Form.Item>
        )}

        {showPhongBan && (
          <Form.Item
            name="phongBanId"
            label={
              <span className="text-[var(--app-text-muted)] font-semibold text-xs">
                {selectedRole === ROLES.CENTER_DIRECTOR ||
                selectedRole === ROLES.DEPUTY_CENTER_DIRECTOR ||
                selectedRole === ROLES.TRUNG_TAM_ASSISTANT
                  ? 'Trung tâm'
                  : 'Phòng / đơn vị'}
              </span>
            }
            rules={
              selectedRole === ROLES.OFFICE_STAFF
                ? undefined
                : [
                    {
                      required: true,
                      message:
                        selectedRole === ROLES.TRUNG_TAM_ASSISTANT ||
                        selectedRole === ROLES.CENTER_DIRECTOR ||
                        selectedRole === ROLES.DEPUTY_CENTER_DIRECTOR
                          ? 'Vui lòng chọn trung tâm'
                          : 'Vui lòng chọn phòng ban',
                    },
                  ]
            }
            extra={
              selectedRole === ROLES.PHONG_ASSISTANT ||
              selectedRole === ROLES.TRUNG_TAM_ASSISTANT
                ? 'Chọn đúng đơn vị gắn trên bước quy trình của phòng ban này.'
                : 'Chọn đúng phòng ban mà cán bộ đang công tác.'
            }
          >
            <Select
              allowClear={selectedRole === ROLES.OFFICE_STAFF}
              showSearch
              optionFilterProp="label"
              placeholder="Chọn đơn vị trong danh mục"
              className="h-10"
              options={phongBans
                .filter((item) => {
                  if (
                    selectedRole === ROLES.CENTER_DIRECTOR ||
                    selectedRole === ROLES.DEPUTY_CENTER_DIRECTOR ||
                    selectedRole === ROLES.TRUNG_TAM_ASSISTANT
                  ) {
                    return item.kind === 'trung_tam';
                  }
                  if (selectedRole === ROLES.OFFICE_STAFF) return true;
                  return item.kind === 'phong';
                })
                .map((item) => ({
                  value: item._id,
                  label: `${item.name}${item.kind === 'trung_tam' ? ' (Trung tâm)' : ''}`,
                }))}
            />
          </Form.Item>
        )}

        {isLecturer && (
          <Form.Item
            name="maGV"
            label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Mã giảng viên</span>}
          >
            <Input
              disabled
              placeholder="Chọn khoa để xem mã"
              maxLength={15}
              className="h-10 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
            />
          </Form.Item>
        )}

        {showKhoaBoMon && (
          <div className={`grid grid-cols-1 ${showBoMon ? 'sm:grid-cols-2' : ''} gap-4`}>
            <Form.Item
              name="khoaId"
              label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Khoa</span>}
              rules={
                isLecturer || isStudent || facultyLevel || departmentLevel
                  ? [
                      {
                        required: true,
                        message:
                          selectedRole === ROLES.KHOA_ASSISTANT
                            ? 'Chuyên viên khoa phải chọn đúng khoa phụ trách'
                            : 'Vui lòng chọn khoa',
                      },
                    ]
                  : undefined
              }
              extra={
                selectedRole === ROLES.KHOA_ASSISTANT
                  ? 'Chỉ xem/theo dõi đơn sinh viên thuộc khoa này.'
                  : undefined
              }
            >
              <Select
                allowClear={!(isLecturer || isStudent || facultyLevel || departmentLevel)}
                placeholder="Chọn khoa"
                options={khoas.map((k) => ({ value: k._id, label: k.name }))}
                onChange={() => {
                  form.setFieldValue('boMonId', undefined);
                  form.setFieldValue('lopId', undefined);
                }}
              />
            </Form.Item>
            {showBoMon && (
              <Form.Item
                name="boMonId"
                label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Bộ môn</span>}
                rules={
                  isLecturer || isStudent || departmentLevel
                    ? [{ required: true, message: 'Vui lòng chọn bộ môn' }]
                    : undefined
                }
                extra={
                  departmentLevel
                    ? 'Trưởng bộ môn và phó trưởng bộ môn chỉ nhận hồ sơ đúng bộ môn này.'
                    : undefined
                }
              >
                <Select
                  allowClear={!(isLecturer || isStudent || departmentLevel)}
                  placeholder="Chọn bộ môn"
                  disabled={!khoaId}
                  options={boMons.map((b) => ({ value: b._id, label: b.name }))}
                  onChange={() => form.setFieldValue('lopId', undefined)}
                />
              </Form.Item>
            )}
          </div>
        )}

        {showLopStudent && (
          <Form.Item
            name="lopId"
            label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Lớp</span>}
            rules={[{ required: true, message: 'Vui lòng chọn lớp để đồng bộ hồ sơ sinh viên' }]}
            extra="Bắt buộc — tạo/cập nhật hồ sơ tại Lớp & Sinh viên cùng các trường cơ bản trên form này"
          >
            <Select
              placeholder="Chọn lớp"
              disabled={!khoaId}
              options={lops.map((l) => ({ value: l._id, label: `${l.code} — ${l.name}` }))}
            />
          </Form.Item>
        )}

        <Form.Item
          name="isActive"
          label={<span className="text-[var(--app-text-muted)] font-semibold text-xs">Trạng thái hoạt động</span>}
          valuePropName="checked"
          className="mb-0"
        >
          <Switch
            disabled={isProtectedAccount}
            checkedChildren="Hoạt động"
            unCheckedChildren="Bị khóa"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
