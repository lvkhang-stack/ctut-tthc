import React, { useState } from 'react';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { authApi } from '../services/authApi';
import {
    formatForgotPasswordMessage,
    formatSupportContactMessage,
    useBranding,
} from '../constants/branding';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const STUDENT_ROLE = 'student';

export default function Login({ onLoginSuccess, setCurrentPage, showAlert, showConfirm }) {
    const branding = useBranding();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [emailError, setEmailError] = useState('');
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const handleFormSubmit = async (e) => {
        e.preventDefault();
        
        const emailValue = email.trim().toLowerCase();
        if (!emailValue) {
            setEmailError('Vui lòng nhập email tài khoản');
            return;
        }

        setEmailError('');
        setSubmitError('');
        setSubmitting(true);

        try {
            const authData = await authApi.login({
                email: emailValue,
                password,
                rememberMe: false
            });
            if (authData.user.role !== STUDENT_ROLE) {
                throw new Error('Tài khoản này không thuộc cổng sinh viên');
            }
            // Lưu token ngay, không chờ bấm Đồng ý trên modal
            onLoginSuccess(authData);
        } catch (err) {
            setSubmitError(err.message || 'Đăng nhập thất bại');
        } finally {
            setSubmitting(false);
        }
    };

    const handleGoogleLogin = async (credentialResponse) => {
        if (!credentialResponse.credential) {
            setSubmitError('Không nhận được xác thực Google. Vui lòng thử lại.');
            return;
        }

        setSubmitError('');
        setSubmitting(true);
        try {
            const authData = await authApi.googleLogin({
                idToken: credentialResponse.credential,
                rememberMe: false
            });
            if (authData.user.role !== STUDENT_ROLE) {
                throw new Error('Tài khoản này không thuộc cổng sinh viên');
            }
            onLoginSuccess(authData);
        } catch (err) {
            setSubmitError(err.message || 'Đăng nhập Google thất bại');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="login-page-body" style={{ display: 'flex', alignItems: 'center' }}>
            <div className="login-split-container" id="frame_10_509" style={{ width: '100%', margin: '0' }}>
                
                {/* Left Section: Branding & Graphics */}
                <div className="login-left-brand" id="brand_10_511">
                    <div className="brand-gradient-overlay"></div>
                    
                    <div className="brand-center-content" id="container_10_516">
                        {/* University Logo */}
                        <div className="brand-logo-container" id="margin_10_517">
                            <img
                                src={`${import.meta.env.BASE_URL}assets/images/logo-truong-removebg-preview.png`}
                                alt="CTUT Logo"
                                className="brand-logo-img"
                            />
                        </div>
                        
                        <h1 className="brand-main-title" id="title_10_522">Hệ thống dịch vụ trực tuyến cho sinh viên</h1>
                        <div className="brand-divider" id="decor_10_524"></div>
                        <h3 className="brand-subtitle-text" id="text_10_525">{branding.unitFull}</h3>
                    </div>

                    {/* Left Footer Copyright */}
                    <div className="brand-footer-text" id="container_10_514">
                        <span>{branding.university} © {new Date().getFullYear()}</span>
                    </div>
                </div>

                {/* Right Section: Login Form */}
                <div className="login-right-form-panel" id="background_10_526">
                    <div className="form-wrapper-inner" id="container_10_527">
                        {/* Back Link */}
                        <a 
                            href="#home" 
                            className="back-home-link"
                            onClick={(e) => { e.preventDefault(); setCurrentPage('home'); }}
                        >
                            <i className="fa-solid fa-arrow-left"></i> Quay lại Trang chủ
                        </a>

                        {/* Header Info */}
                        <div className="form-header" id="container_10_528">
                            <h2 className="form-header-title" id="title_10_530">Đăng nhập hệ thống</h2>
                            <p className="form-header-desc" id="text_10_532">Đăng nhập bằng tài khoản sinh viên để sử dụng Cổng dịch vụ sinh viên.</p>
                        </div>

                        {/* Requirement Note */}
                        <div className="requirement-box" id="background_10_533">
                            <div className="req-icon-col">
                                <i className="fa-solid fa-circle-info req-icon"></i>
                            </div>
                            <div className="req-text-col">
                                <p className="req-text" id="text_10_538">
                                    Dùng tài khoản Email trường <strong>@student.ctuet.edu.vn</strong> (áp dụng cả khi đăng nhập bằng Google).
                                </p>
                            </div>
                        </div>

                        {/* Login Form */}
                        <form className="login-submit-form" id="form_10_539" autoComplete="off" onSubmit={handleFormSubmit}>
                            <div className="form-group" id="container_10_540">
                                <label htmlFor="emailInput" className="form-label" id="label_10_541">Tài khoản Email</label>
                                <input 
                                    type="email" 
                                    id="emailInput" 
                                    className={`form-control ${emailError ? 'error' : ''}`} 
                                    placeholder="Nhập địa chỉ email" 
                                    value={email}
                                    onChange={(e) => {
                                        setEmail(e.target.value);
                                        setEmailError('');
                                        if (submitError) setSubmitError('');
                                    }}
                                    required 
                                />
                                {emailError && <span className="error-msg" id="emailErrorMsg">{emailError}</span>}
                            </div>

                            <div className="form-group" id="container_10_546">
                                <label htmlFor="studentSecret" className="form-label" id="label_10_548">Mật khẩu</label>
                                <div className="password-input-wrapper">
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        id="studentSecret"
                                        name="password"
                                        className={`form-control ${submitError ? 'error' : ''}`}
                                        placeholder="Nhập mật khẩu"
                                        value={password}
                                        autoComplete="current-password"
                                        autoCapitalize="off"
                                        spellCheck={false}
                                        onChange={(e) => {
                                            setPassword(e.target.value);
                                            if (submitError) setSubmitError('');
                                        }}
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="toggle-password"
                                        id="togglePassword"
                                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                                        aria-pressed={showPassword}
                                        onClick={() => setShowPassword((prev) => !prev)}
                                    >
                                        <i className={`fa-solid ${showPassword ? 'fa-eye' : 'fa-eye-slash'}`} aria-hidden="true"></i>
                                    </button>
                                </div>
                            </div>

                            {submitError && (
                                <div className="login-error-alert" role="alert">
                                    <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                                    <span>{submitError}</span>
                                </div>
                            )}

                            {/* Submit Button */}
                            <button type="submit" className="btn btn-primary btn-block btn-submit-login" id="btn_10_553" disabled={submitting}>
                                {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
                            </button>

                            {/* Divider */}
                            <div className="or-divider" id="container_10_555">
                                <span className="divider-line"></span>
                                <span className="divider-text" id="text_10_558">Hoặc</span>
                                <span className="divider-line"></span>
                            </div>

                            {/* Google login button */}
                            {GOOGLE_CLIENT_ID ? (
                                <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
                                    <div
                                        id="btn_10_560"
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'center',
                                            alignItems: 'center',
                                            width: '100%',
                                            minHeight: 44,
                                            padding: '2px 0',
                                            overflow: 'visible',
                                        }}
                                    >
                                        <GoogleLogin
                                            onSuccess={handleGoogleLogin}
                                            onError={() => setSubmitError('Đăng nhập Google thất bại')}
                                            type="standard"
                                            theme="outline"
                                            size="large"
                                            text="signin_with"
                                            shape="pill"
                                            logo_alignment="left"
                                            width={280}
                                        />
                                    </div>
                                </GoogleOAuthProvider>
                            ) : (
                                <button 
                                    type="button" 
                                    className="btn btn-secondary btn-block btn-google-login" 
                                    id="btn_10_560"
                                    onClick={() => {
                                        showAlert("Đăng nhập Google", "Tính năng đăng nhập bằng Google hiện tạm ngưng. Vui lòng đăng nhập bằng Email sinh viên và mật khẩu.", "warning");
                                    }}
                                >
                                    Đăng nhập bằng Google
                                </button>
                            )}
                        </form>

                        {/* Help links */}
                        <div className="form-links-row" id="border_10_567">
                            <button
                                type="button"
                                className="form-help-link"
                                style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }}
                                onClick={() => showAlert("Quên mật khẩu", formatForgotPasswordMessage(branding), "info")}
                            >
                                <i className="fa-solid fa-lock"></i> Quên mật khẩu?
                            </button>
                            <button
                                type="button"
                                className="form-help-link"
                                style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }}
                                onClick={() => showAlert("Liên hệ hỗ trợ", formatSupportContactMessage(branding), "info")}
                            >
                                <i className="fa-solid fa-circle-question"></i> Liên hệ hỗ trợ
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
