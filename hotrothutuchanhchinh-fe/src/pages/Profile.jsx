import React, { useEffect, useRef, useState } from 'react';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import AvatarCropModal from '../components/AvatarCropModal';
import { profileApi } from '../services/profileApi';
import { authApi } from '../services/authApi';
import { accountApi } from '../services/accountApi';
import './Profile.css';
import HomeBackButton from '../components/HomeBackButton';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp';
const AVATAR_MAX_MB = 3;

const TABS = [
    { key: 'basic', label: 'Thông tin chung' },
    { key: 'personal', label: 'Cá nhân & CCCD' },
    { key: 'contact', label: 'Liên hệ' },
    { key: 'bank', label: 'Ngân hàng' },
    { key: 'family', label: 'Gia đình' },
    { key: 'security', label: 'Bảo mật & Liên kết' },
];

function ReadField({ label, value }) {
    return (
        <div className="form-group">
            <label className="form-label-read">{label}</label>
            <input type="text" className="form-control-read" value={value || '—'} readOnly />
        </div>
    );
}

function ReadAreaField({ label, value }) {
    return (
        <div className="form-group">
            <label className="form-label-read">{label}</label>
            <textarea className="form-control-area form-control-read" rows={2} value={value || '—'} readOnly />
        </div>
    );
}

export default function Profile({ studentUser, setCurrentPage, showAlert, showConfirm, onAvatarUpdated, onUserUpdated }) {
    const [profile, setProfile] = useState(null);
    const [activeTab, setActiveTab] = useState('basic');
    const [loading, setLoading] = useState(true);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [cropModalOpen, setCropModalOpen] = useState(false);
    const [cropImageSrc, setCropImageSrc] = useState('');
    const avatarInputRef = useRef(null);

    // Đổi mật khẩu, liên kết Google & VNPT SmartCA
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [changingPassword, setChangingPassword] = useState(false);
    const [linkingGoogle, setLinkingGoogle] = useState(false);
    const [localGoogleEmail, setLocalGoogleEmail] = useState(null);
    const googleEmail = localGoogleEmail !== null ? localGoogleEmail : studentUser?.googleEmail || '';
    const [smartCaInput, setSmartCaInput] = useState(studentUser?.smartCaUserId || '');
    const [smartCaId, setSmartCaId] = useState(studentUser?.smartCaUserId || '');
    const [smartCaCertSubject, setSmartCaCertSubject] = useState(studentUser?.smartCaCertSubject || '');
    const [smartCaLoading, setSmartCaLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                setLoading(true);
                setLoadError('');
                const [data, session] = await Promise.all([
                    profileApi.getMyProfile(),
                    authApi.ensureValidSession().catch(() => null),
                ]);
                if (!cancelled) {
                    setProfile(data);
                    const savedSmartCa = session?.user?.smartCaUserId || '';
                    if (savedSmartCa) {
                        setSmartCaId(savedSmartCa);
                        setSmartCaInput(savedSmartCa);
                        setSmartCaCertSubject(session?.user?.smartCaCertSubject || '');
                    } else if (data?.soCCCD) {
                        setSmartCaInput(String(data.soCCCD).replace(/\D/g, '').slice(0, 13));
                    }
                }
            } catch (err) {
                if (!cancelled) {
                    setLoadError(err.message || 'Không tải được thông tin cá nhân');
                    showAlert('Lỗi', err.message || 'Không tải được thông tin cá nhân', 'error');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleLinkSmartCa = async (e) => {
        e.preventDefault();
        const digits = String(smartCaInput || '').replace(/\D/g, '');
        if (!/^\d{9,13}$/.test(digits)) {
            showAlert('Lỗi', 'Vui lòng nhập số CCCD/MST VNPT SmartCA hợp lệ (9–13 chữ số).', 'error');
            return;
        }
        try {
            setSmartCaLoading(true);
            const updatedUser = await accountApi.verifySmartCa(digits);
            setSmartCaId(updatedUser?.smartCaUserId || digits);
            setSmartCaInput(updatedUser?.smartCaUserId || digits);
            setSmartCaCertSubject(updatedUser?.smartCaCertSubject || '');
            onUserUpdated?.(updatedUser);
            showAlert('Thành công', 'Đã liên kết thuê bao VNPT SmartCA cho tài khoản sinh viên.', 'success');
        } catch (err) {
            showAlert('Lỗi', err.message || 'Không thể liên kết VNPT SmartCA', 'error');
        } finally {
            setSmartCaLoading(false);
        }
    };

    const handleUnlinkSmartCa = () => {
        showConfirm(
            'Hủy liên kết VNPT SmartCA',
            'Bạn có chắc muốn gỡ thuê bao VNPT SmartCA khỏi tài khoản này?',
            async () => {
                try {
                    setSmartCaLoading(true);
                    const updatedUser = await accountApi.unlinkSmartCa();
                    setSmartCaId('');
                    setSmartCaCertSubject('');
                    onUserUpdated?.(updatedUser);
                    showAlert('Thành công', 'Đã hủy liên kết VNPT SmartCA.', 'success');
                } catch (err) {
                    showAlert('Lỗi', err.message || 'Không thể hủy liên kết VNPT SmartCA', 'error');
                } finally {
                    setSmartCaLoading(false);
                }
            },
            null,
        );
    };

    const validateAvatarFile = (file) => {
        if (!file) return 'Vui lòng chọn ảnh đại diện';
        if (!AVATAR_ACCEPT.split(',').includes(file.type)) {
            return 'Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP';
        }
        if (file.size / 1024 / 1024 >= AVATAR_MAX_MB) {
            return `Ảnh đại diện phải nhỏ hơn ${AVATAR_MAX_MB}MB`;
        }
        return '';
    };

    useEffect(() => {
        return () => {
            if (cropImageSrc) URL.revokeObjectURL(cropImageSrc);
        };
    }, [cropImageSrc]);

    const closeCropModal = () => {
        setCropModalOpen(false);
        if (cropImageSrc) {
            URL.revokeObjectURL(cropImageSrc);
            setCropImageSrc('');
        }
    };

    const syncAvatar = (avatarUrl) => {
        setProfile((prev) => (prev ? { ...prev, avatar: avatarUrl || '' } : prev));
        if (onAvatarUpdated) {
            onAvatarUpdated(avatarUrl || '');
        }
    };

    const handleAvatarFileChange = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        const validationError = validateAvatarFile(file);
        if (validationError) {
            showAlert('Ảnh không hợp lệ', validationError, 'error');
            return;
        }

        if (cropImageSrc) URL.revokeObjectURL(cropImageSrc);
        setCropImageSrc(URL.createObjectURL(file));
        setCropModalOpen(true);
    };

    const handleCropConfirm = async (file) => {
        try {
            setUploadingAvatar(true);
            const result = await profileApi.uploadAvatar(file);
            syncAvatar(result?.avatar || result?.data?.avatar || '');
            closeCropModal();
            showAlert('Thành công', 'Đã cập nhật ảnh đại diện', 'success');
        } catch (err) {
            showAlert('Lỗi', err.message || 'Không thể cập nhật ảnh đại diện', 'error');
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleDeleteAvatar = () => {
        showConfirm(
            'Xóa ảnh đại diện',
            'Bạn có chắc muốn xóa ảnh đại diện hiện tại?',
            async () => {
                try {
                    setUploadingAvatar(true);
                    await profileApi.deleteAvatar();
                    syncAvatar('');
                    showAlert('Thành công', 'Đã xóa ảnh đại diện', 'success');
                } catch (err) {
                    showAlert('Lỗi', err.message || 'Không thể xóa ảnh đại diện', 'error');
                } finally {
                    setUploadingAvatar(false);
                }
            },
            null,
            'warning',
            'Xóa ảnh',
            'Hủy',
        );
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        if (!currentPassword || !newPassword || !confirmPassword) {
            showAlert('Thiếu thông tin', 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.', 'warning');
            return;
        }
        if (newPassword.length < 8) {
            showAlert('Mật khẩu chưa hợp lệ', 'Mật khẩu mới phải có ít nhất 8 ký tự.', 'warning');
            return;
        }
        if (newPassword !== confirmPassword) {
            showAlert('Không khớp', 'Xác nhận mật khẩu mới không trùng khớp.', 'warning');
            return;
        }
        try {
            setChangingPassword(true);
            await authApi.changePassword({ currentPassword, newPassword, confirmPassword });
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            showAlert('Thành công', 'Đã đổi mật khẩu thành công.', 'success');
        } catch (err) {
            showAlert('Lỗi', err.message || 'Không thể đổi mật khẩu.', 'error');
        } finally {
            setChangingPassword(false);
        }
    };

    const handleLinkGoogle = async (credentialResponse) => {
        if (!credentialResponse?.credential) {
            showAlert('Lỗi', 'Không nhận được xác thực từ Google.', 'error');
            return;
        }
        try {
            setLinkingGoogle(true);
            const updated = await accountApi.linkGoogle(credentialResponse.credential);
            const linked = updated?.googleEmail || '';
            setLocalGoogleEmail(linked);
            onUserUpdated?.({ googleEmail: linked });
            showAlert('Thành công', `Đã liên kết tài khoản Google (${linked}).`, 'success');
        } catch (err) {
            showAlert('Lỗi', err.message || 'Không thể liên kết tài khoản Google.', 'error');
        } finally {
            setLinkingGoogle(false);
        }
    };

    const handleUnlinkGoogle = () => {
        showConfirm(
            'Hủy liên kết Google',
            'Bạn có chắc muốn hủy liên kết tài khoản Google khỏi tài khoản sinh viên này?',
            async () => {
                try {
                    setLinkingGoogle(true);
                    await accountApi.unlinkGoogle();
                    setLocalGoogleEmail('');
                    onUserUpdated?.({ googleEmail: '' });
                    showAlert('Thành công', 'Đã hủy liên kết tài khoản Google.', 'success');
                } catch (err) {
                    showAlert('Lỗi', err.message || 'Không thể hủy liên kết Google.', 'error');
                } finally {
                    setLinkingGoogle(false);
                }
            },
            null,
            'warning',
            'Hủy liên kết',
            'Đóng',
        );
    };

    const renderTabContent = () => {
        if (activeTab === 'security') {
            return (
                <div className="profile-form-grid-2" style={{ gap: 24, alignItems: 'start' }}>
                    <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: '#1e293b' }}>
                            <i className="fa-solid fa-key" style={{ marginRight: 8, color: '#0b5ed7' }} />
                            Đổi mật khẩu
                        </h3>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label-read" htmlFor="profileCurrentPw">Mật khẩu hiện tại</label>
                            <input
                                id="profileCurrentPw"
                                type="password"
                                className="form-control"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                autoComplete="current-password"
                                disabled={changingPassword}
                            />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label-read" htmlFor="profileNewPw">Mật khẩu mới (tối thiểu 8 ký tự)</label>
                            <input
                                id="profileNewPw"
                                type="password"
                                className="form-control"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                autoComplete="new-password"
                                disabled={changingPassword}
                            />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label-read" htmlFor="profileConfirmPw">Xác nhận mật khẩu mới</label>
                            <input
                                id="profileConfirmPw"
                                type="password"
                                className="form-control"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                autoComplete="new-password"
                                disabled={changingPassword}
                            />
                        </div>
                        <div>
                            <button type="submit" className="btn btn-primary" disabled={changingPassword}>
                                <i className="fa-solid fa-shield-halved" />
                                {changingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
                            </button>
                        </div>
                    </form>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: '#1e293b' }}>
                            <i className="fa-brands fa-google" style={{ marginRight: 8, color: '#ea4335' }} />
                            Liên kết tài khoản Google
                        </h3>
                        <p style={{ margin: 0, fontSize: '0.9rem', color: '#475569' }}>
                            Liên kết email sinh viên Google (<code>@student.ctuet.edu.vn</code>) để đăng nhập nhanh bằng tài khoản Google của Trường.
                        </p>
                        {googleEmail ? (
                            <div style={{ padding: 14, borderRadius: 8, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                                <p style={{ margin: '0 0 10px', color: '#166534', fontWeight: 600, overflowWrap: 'anywhere' }}>
                                    <i className="fa-solid fa-circle-check" style={{ marginRight: 6 }} />
                                    Đã liên kết: {googleEmail}
                                </p>
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    disabled={linkingGoogle}
                                    onClick={handleUnlinkGoogle}
                                >
                                    <i className="fa-solid fa-link-slash" />
                                    {linkingGoogle ? 'Đang xử lý...' : 'Hủy liên kết Google'}
                                </button>
                            </div>
                        ) : GOOGLE_CLIENT_ID ? (
                            <div style={{ display: 'flex', alignItems: 'center', minHeight: 44, padding: '2px 0', overflow: 'visible' }}>
                                <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
                                    <GoogleLogin
                                        onSuccess={handleLinkGoogle}
                                        onError={() => showAlert('Lỗi', 'Xác thực Google thất bại.', 'error')}
                                        size="large"
                                        shape="pill"
                                        text="signin_with"
                                    />
                                </GoogleOAuthProvider>
                            </div>
                        ) : (
                            <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                                Tính năng đăng nhập bằng Google hiện đang tạm ngưng trên hệ thống.
                            </p>
                        )}
                    </div>

                    {import.meta.env.VITE_ENABLE_STUDENT_SMARTCA !== 'false' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, gridColumn: '1 / -1', borderTop: '1px solid #e2e8f0', paddingTop: 16 }}>
                            <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: '#1e293b' }}>
                                <i className="fa-solid fa-file-signature" style={{ marginRight: 8, color: '#0b5ed7' }} />
                                Chữ ký số điện tử (VNPT SmartCA)
                            </h3>
                            <p style={{ margin: 0, fontSize: '0.9rem', color: '#475569' }}>
                                Liên kết số CCCD/MST thuê bao VNPT SmartCA để sử dụng ký số PAdES trực tiếp khi nộp các biểu mẫu hành chính (như Vay vốn STEM).
                            </p>
                            {smartCaId ? (
                                <div style={{ padding: 14, borderRadius: 8, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                                    <p style={{ margin: '0 0 6px', color: '#166534', fontWeight: 600 }}>
                                        <i className="fa-solid fa-circle-check" style={{ marginRight: 6 }} />
                                        Đã liên kết VNPT SmartCA: {smartCaId}
                                    </p>
                                    {smartCaCertSubject && (
                                        <p style={{ margin: '0 0 10px', fontSize: '0.83rem', color: '#15803d', overflowWrap: 'anywhere' }}>
                                            Chứng thư: {smartCaCertSubject}
                                        </p>
                                    )}
                                    <button
                                        type="button"
                                        className="btn btn-secondary"
                                        disabled={smartCaLoading}
                                        onClick={handleUnlinkSmartCa}
                                    >
                                        <i className="fa-solid fa-link-slash" />
                                        {smartCaLoading ? 'Đang xử lý...' : 'Hủy liên kết SmartCA'}
                                    </button>
                                </div>
                            ) : (
                                <form onSubmit={handleLinkSmartCa} className="profile-smartca-form">
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        className="form-control"
                                        placeholder="Nhập số CCCD / MST (9–13 số)"
                                        value={smartCaInput}
                                        maxLength={13}
                                        onChange={(e) => setSmartCaInput(e.target.value.replace(/\D/g, '').slice(0, 13))}
                                    />
                                    <button
                                        type="submit"
                                        className="btn btn-primary"
                                        disabled={smartCaLoading}
                                    >
                                        <i className="fa-solid fa-shield-halved" />
                                        {smartCaLoading ? 'Đang xác thực...' : 'Liên kết VNPT SmartCA'}
                                    </button>
                                </form>
                            )}
                        </div>
                    )}
                </div>
            );
        }

        if (!profile) return null;

        switch (activeTab) {
            case 'basic':
                return (
                    <div className="profile-form-grid-3">
                        <ReadField label="Mã SV / Mã hồ sơ học vụ" value={profile.maSV} />
                        <ReadField label="Mã hồ sơ" value={profile.maHoSo} />
                        <ReadField label="Họ và tên" value={profile.fullName} />
                        <ReadField label="Giới tính" value={profile.genderDisplay || profile.gender} />
                        <ReadField label="Trạng thái" value={profile.status} />
                        <ReadField label="Ngày vào trường" value={profile.ngayVaoTruongDisplay} />
                        <ReadField label="Lớp học" value={profile.lopHoc || profile.lopName} />
                        <ReadField label="Cơ sở" value={profile.coSo} />
                        <ReadField label="Diện đào tạo" value={profile.dienDaoTao} />
                        <ReadField label="Loại hình đào tạo" value={profile.loaiHinhDaoTao} />
                        <ReadField label="Ngành" value={profile.nganh} />
                        <ReadField label="Chuyên ngành" value={profile.chuyenNganh} />
                        <ReadField label="Khóa học" value={profile.khoaHoc} />
                        <ReadField label="Khoa" value={profile.khoaName} />
                        {/* Tạm ẩn bộ môn trên hồ sơ sinh viên. Dữ liệu boMonName vẫn giữ trên hệ thống. */}
                        <ReadField label="Email" value={profile.email} />
                    </div>
                );

            case 'personal':
                return (
                    <div className="profile-form-grid-3">
                        <ReadField label="Ngày sinh" value={profile.dateOfBirthDisplay} />
                        <ReadField label="Dân tộc" value={profile.danToc} />
                        <ReadField label="Tôn giáo" value={profile.tonGiao} />
                        <ReadField label="Quốc tịch" value={profile.quocTich} />
                        <ReadField label="Khu vực" value={profile.khuVuc} />
                        <ReadField label="Số CCCD" value={profile.soCCCD} />
                        <ReadField label="Ngày cấp CCCD" value={profile.ngayCapCCCDDisplay} />
                        <ReadField label="Nơi cấp CCCD" value={profile.noiCapCCCD} />
                        <ReadField label="Đối tượng" value={profile.doiTuong} />
                        <ReadField label="Chính sách" value={profile.chinhSach} />
                        <ReadField label="Ngày vào Đoàn" value={profile.ngayVaoDoanDisplay} />
                        <ReadField label="Ngày vào Đảng" value={profile.ngayVaoDangDisplay} />
                    </div>
                );

            case 'contact':
                return (
                    <div className="profile-form-grid-2">
                        <ReadField label="Email" value={profile.email} />
                        <ReadField label="Điện thoại" value={profile.phone} />
                        <div className="profile-form-grid-1" style={{ gridColumn: '1 / -1' }}>
                            <ReadAreaField label="Địa chỉ liên hệ" value={profile.diaChiLienHe} />
                            <ReadAreaField label="Nơi sinh" value={profile.noiSinh} />
                            <ReadAreaField label="Địa chỉ thường trú" value={profile.diaChiThuongTru} />
                        </div>
                    </div>
                );

            case 'bank':
                return (
                    <div className="profile-form-grid-2">
                        <ReadField label="Tên ngân hàng" value={profile.tenNganHang} />
                        <ReadField label="Tên chi nhánh" value={profile.tenChiNhanh} />
                        <ReadField label="Tên chủ tài khoản" value={profile.tenChuTaiKhoan} />
                        <ReadField label="Số tài khoản" value={profile.soTaiKhoan} />
                    </div>
                );

            case 'family':
                return (
                    <div className="profile-form-grid-3">
                        <ReadField label="Họ tên cha" value={profile.hoTenCha} />
                        <ReadField label="Họ tên mẹ" value={profile.hoTenMe} />
                        <div className="profile-grid-spacer" />
                        <ReadField label="Năm sinh (cha)" value={profile.namSinhCha} />
                        <ReadField label="Nghề nghiệp (cha)" value={profile.ngheNgiepCha} />
                        <ReadField label="SĐT cha" value={profile.sdtCha} />
                        <ReadField label="Năm sinh (mẹ)" value={profile.namSinhMe} />
                        <ReadField label="Nghề nghiệp (mẹ)" value={profile.ngheNgiepMe} />
                        <ReadField label="SĐT mẹ" value={profile.sdtMe} />
                    </div>
                );

            default:
                return null;
        }
    };

    if (loading) {
        return (
            <main className="page-content-wrapper">
                <div className="content-container">
                    <p className="profile-section-note">Đang tải thông tin cá nhân...</p>
                </div>
            </main>
        );
    }

    return (
        <main className="page-content-wrapper">
            <div className="content-container">
                <nav className="breadcrumbs-nav">
                    <HomeBackButton setCurrentPage={setCurrentPage} />
                </nav>

                <div className="page-main-header">
                    <h1 className="page-title-text">THÔNG TIN CÁ NHÂN</h1>
                    <div className="underline-decor left-align"></div>
                </div>

                {loadError && (
                    <section
                        className="banner-notification"
                        style={{ display: 'flex', marginBottom: '24px', background: '#fff2f0', border: '1px solid #ffccc7' }}
                    >
                        <div className="banner-text-wrapper">
                            <h4 className="banner-title" style={{ color: '#cf1322' }}>
                                {loadError}
                            </h4>
                            <p className="banner-desc">Vui lòng đăng nhập lại hoặc liên hệ quản trị nếu lỗi vẫn tiếp diễn.</p>
                        </div>
                    </section>
                )}

                <section className="profile-card">
                    <div className="profile-avatar-section">
                        <div className="avatar-large-circle">
                            {profile?.avatar ? (
                                <img
                                    src={profile.avatar}
                                    alt="Ảnh đại diện"
                                    style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                                />
                            ) : (
                                <i className="fa-solid fa-user-tie avatar-placeholder-icon"></i>
                            )}
                        </div>
                        <input
                            ref={avatarInputRef}
                            type="file"
                            accept={AVATAR_ACCEPT}
                            className="profile-avatar-input"
                            onChange={handleAvatarFileChange}
                        />
                        <div className="profile-avatar-actions">
                            <button
                                type="button"
                                className="btn btn-secondary btn-upload-avatar"
                                disabled={uploadingAvatar || Boolean(loadError)}
                                onClick={() => avatarInputRef.current?.click()}
                            >
                                <i className="fa-solid fa-camera"></i>{' '}
                                {uploadingAvatar ? 'Đang tải...' : profile?.avatar ? 'Đổi ảnh' : 'Tải ảnh'}
                            </button>
                            {profile?.avatar && (
                                <>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-upload-avatar"
                                        disabled={uploadingAvatar}
                                        onClick={() => window.open(profile.avatar, '_blank', 'noopener,noreferrer')}
                                    >
                                        <i className="fa-solid fa-eye"></i> Xem ảnh
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-upload-avatar btn-avatar-delete"
                                        disabled={uploadingAvatar}
                                        onClick={handleDeleteAvatar}
                                    >
                                        <i className="fa-solid fa-trash"></i> Xóa ảnh
                                    </button>
                                </>
                            )}
                        </div>
                    </div>

                    <AvatarCropModal
                        open={cropModalOpen}
                        imageSrc={cropImageSrc}
                        onClose={closeCropModal}
                        onConfirm={handleCropConfirm}
                        saving={uploadingAvatar}
                    />

                    <div className="profile-tabs">
                        {TABS.map((tab) => (
                            <button
                                key={tab.key}
                                type="button"
                                className={`profile-tab-btn${activeTab === tab.key ? ' active' : ''}`}
                                onClick={() => setActiveTab(tab.key)}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {renderTabContent()}
                </section>
            </div>
        </main>
    );
}
