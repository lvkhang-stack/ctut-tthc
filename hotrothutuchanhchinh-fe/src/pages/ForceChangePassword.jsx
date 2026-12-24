import React, { useState } from 'react';
import { authApi } from '../services/authApi';
import { useBranding } from '../constants/branding';

function PasswordField({
    id,
    label,
    value,
    onChange,
    visible,
    onToggle,
    autoComplete,
    placeholder,
    minLength,
}) {
    return (
        <div className="form-group">
            <label htmlFor={id} className="form-label">{label}</label>
            <div className="password-input-wrapper">
                <input
                    id={id}
                    type={visible ? 'text' : 'password'}
                    name={id}
                    className="form-control"
                    value={value}
                    onChange={onChange}
                    required
                    minLength={minLength}
                    autoComplete={autoComplete}
                    autoCapitalize="off"
                    spellCheck={false}
                    placeholder={placeholder}
                />
                <button
                    type="button"
                    className="toggle-password"
                    onClick={onToggle}
                    aria-label={visible ? `Ẩn ${label.toLowerCase()}` : `Hiện ${label.toLowerCase()}`}
                    aria-pressed={visible}
                >
                    <i className={`fa-solid ${visible ? 'fa-eye' : 'fa-eye-slash'}`} aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}

export default function ForceChangePassword({ onChanged, onLogout }) {
    const branding = useBranding();
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showCurrent, setShowCurrent] = useState(false);
    const [showNew, setShowNew] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        if (newPassword.length < 8) {
            setError('Mật khẩu mới phải có ít nhất 8 ký tự');
            return;
        }
        if (newPassword !== confirmPassword) {
            setError('Xác nhận mật khẩu không khớp');
            return;
        }
        setSubmitting(true);
        try {
            const user = await authApi.changePassword({
                currentPassword,
                newPassword,
                confirmPassword,
            });
            onChanged(user);
        } catch (err) {
            setError(err.message || 'Đổi mật khẩu thất bại');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="login-page-body" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center' }}>
            <div className="login-split-container" style={{ width: '100%', margin: 0 }}>
                <div className="login-left-brand">
                    <div className="brand-gradient-overlay" />
                    <div className="brand-center-content">
                        <div className="brand-logo-container">
                            <img
                                src={`${import.meta.env.BASE_URL}assets/images/logo-truong-removebg-preview.png`}
                                alt="CTUT Logo"
                                className="brand-logo-img"
                            />
                        </div>
                        <h1 className="brand-main-title">Hệ thống dịch vụ trực tuyến cho sinh viên</h1>
                        <div className="brand-divider" />
                        <h3 className="brand-subtitle-text">{branding.unitFull}</h3>
                    </div>
                    <div className="brand-footer-text">
                        <span>{branding.university} © {new Date().getFullYear()}</span>
                    </div>
                </div>

                <div className="login-right-form-panel force-password-panel">
                    <div className="form-wrapper-inner">
                        <div className="form-header">
                            <h2 className="form-header-title">Đổi mật khẩu lần đầu</h2>
                            <p className="form-header-desc">
                                Tài khoản đang dùng mật khẩu được cấp sẵn. Hãy đặt mật khẩu mới trước khi tiếp tục.
                            </p>
                        </div>

                        <div className="requirement-box">
                            <div className="req-icon-col">
                                <i className="fa-solid fa-shield-halved req-icon" aria-hidden="true" />
                            </div>
                            <div className="req-text-col">
                                <p className="req-text">
                                    Mật khẩu mới cần ít nhất <strong>8 ký tự</strong> và không được trùng mật khẩu được cấp sẵn.
                                </p>
                            </div>
                        </div>

                        <form className="login-submit-form" onSubmit={handleSubmit}>
                            <PasswordField
                                id="currentPassword"
                                label="Mật khẩu hiện tại"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                visible={showCurrent}
                                onToggle={() => setShowCurrent((open) => !open)}
                                autoComplete="current-password"
                                placeholder="Nhập mật khẩu đang dùng"
                            />
                            <PasswordField
                                id="newPassword"
                                label="Mật khẩu mới"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                visible={showNew}
                                onToggle={() => setShowNew((open) => !open)}
                                autoComplete="new-password"
                                placeholder="Ít nhất 8 ký tự"
                                minLength={8}
                            />
                            <PasswordField
                                id="confirmNewPassword"
                                label="Xác nhận mật khẩu mới"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                visible={showConfirm}
                                onToggle={() => setShowConfirm((open) => !open)}
                                autoComplete="new-password"
                                placeholder="Nhập lại mật khẩu mới"
                            />

                            {error ? (
                                <div className="login-error-alert" role="alert" style={{ marginBottom: 16 }}>
                                    <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                                    <span>{error}</span>
                                </div>
                            ) : null}

                            <button type="submit" className="btn btn-primary btn-block btn-submit-login" disabled={submitting}>
                                {submitting ? 'Đang lưu...' : 'Lưu mật khẩu mới'}
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-block"
                                style={{ marginTop: 12, height: 48, justifyContent: 'center' }}
                                onClick={onLogout}
                            >
                                Đăng xuất
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}
