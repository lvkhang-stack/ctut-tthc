import { useState, useEffect } from 'react';
import { Form, Input, Button, Checkbox, Alert, Divider, Modal, message } from 'antd';
import { useNavigate, useLocation } from 'react-router-dom';
import { GoogleLogin, type CredentialResponse } from '@react-oauth/google';
import {
  LockOutlined,
  MailOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
} from '@ant-design/icons';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { useTheme } from '@/app/providers/ThemeProvider';
import { login, loginWithGoogle } from '../store/authSlice';
import { standardEmailRule } from '@/shared/utils/ctutEmail';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import { stripAllWhitespace } from '@/shared/utils/formInput';
import { FORGOT_PASSWORD_EMAIL_KEY } from '../constants/authStorage';
import { AUTH_INPUT_MAX_LENGTH, authInputMaxLengthRule } from '../constants/authValidation';
import {
  DEFAULT_SUPPORT_CONTACT,
  settingsApi,
  type SupportContactPayload,
} from '@/features/settings/services/settingsApi';

const CTUT_LOGO_SRC = `${import.meta.env.BASE_URL}assets/images/logo-truong-removebg-preview.png`;

export function LoginForm() {
  const { isDark } = useTheme();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { isLoading, error, isAuthenticated, isInitializing, user } = useAppSelector(
    (state) => state.auth,
  );

  const [form] = Form.useForm();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [supportContact, setSupportContact] = useState<SupportContactPayload>(
    DEFAULT_SUPPORT_CONTACT,
  );
  const googleLoginEnabled = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

  useEffect(() => {
    let active = true;
    settingsApi
      .getSupportContactConfig()
      .then((res) => {
        if (active && res.data?.data) {
          setSupportContact(res.data.data);
        }
      })
      .catch(() => {
        // Giữ thông tin mặc định khi chưa kết nối được API
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isInitializing && isAuthenticated) {
      navigate(user?.mustChangePassword ? '/auth/change-password' : '/dashboard', { replace: true });
    }
  }, [isAuthenticated, isInitializing, navigate, user?.mustChangePassword]);

  useEffect(() => {
    setErrorMessage(error || null);
  }, [error]);

  useEffect(() => {
    const msg = (location.state as { message?: string } | null)?.message;
    if (msg) {
      setErrorMessage(msg);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  const handleForgotPasswordClick = async () => {
    setErrorMessage(null);
    const rawEmail = String(form.getFieldValue('email') || '').trim();
    if (!rawEmail) {
      setErrorMessage('Vui lòng nhập địa chỉ email ở form đăng nhập trước khi nhấn Quên mật khẩu.');
      return;
    }
    try {
      await form.validateFields(['email']);
      sessionStorage.setItem(FORGOT_PASSWORD_EMAIL_KEY, rawEmail);
      navigate('/auth/forgot-password', { state: { email: rawEmail } });
    } catch {
      // Lỗi định dạng email đã hiển thị ngay dưới ô nhập
    }
  };

  const handleSupportClick = () => {
    Modal.info({
      title: 'Hỗ trợ kỹ thuật',
      okText: 'Đóng',
      content: (
        <div className="space-y-1.5 text-sm mt-2">
          <p className="mb-0">
            <strong>Đơn vị phụ trách:</strong> {supportContact.unitFull}
          </p>
          {supportContact.address && (
            <p className="mb-0">
              <strong>Địa chỉ:</strong> {supportContact.address}
            </p>
          )}
          {supportContact.phone && (
            <p className="mb-0">
              <strong>Điện thoại:</strong> {supportContact.phone}
            </p>
          )}
          {supportContact.email && (
            <p className="mb-0">
              <strong>Email:</strong> {supportContact.email}
            </p>
          )}
          {supportContact.workingHours && (
            <p className="mb-0">
              <strong>Giờ làm việc:</strong> {supportContact.workingHours}
            </p>
          )}
        </div>
      ),
    });
  };

  const handleLoginSubmit = async (values: { email: string; password: string; remember?: boolean }) => {
    setErrorMessage(null);
    try {
      await dispatch(
        login({
          email: stripAllWhitespace(values.email) as string,
          password: stripAllWhitespace(values.password) as string,
          rememberMe: values.remember ?? false,
        }),
      ).unwrap();
    } catch (err: unknown) {
      setErrorMessage(typeof err === 'string' ? err : getErrorMessage(err));
    }
  };

  const handleGoogleLogin = async (credentialResponse: CredentialResponse) => {
    setErrorMessage(null);
    if (!credentialResponse.credential) {
      setErrorMessage('Không nhận được xác thực Google. Vui lòng thử lại.');
      return;
    }

    try {
      const authData = await dispatch(
        loginWithGoogle({
          idToken: credentialResponse.credential,
          rememberMe: form.getFieldValue('remember') ?? false,
        }),
      ).unwrap();
      message.success(
        authData.linkedGoogleNow
          ? 'Đã liên kết tài khoản với Google và đăng nhập thành công'
          : 'Đăng nhập Google thành công',
      );
      navigate(authData.user?.mustChangePassword ? '/auth/change-password' : '/dashboard');
    } catch (err: unknown) {
      setErrorMessage(typeof err === 'string' ? err : getErrorMessage(err));
    }
  };

  return (
    <div className="w-full max-w-md px-1 sm:px-2 py-4 sm:py-6">
      <div className="text-center mb-8 lg:hidden">
        <img
          src={CTUT_LOGO_SRC}
          alt="Logo CTUT"
          className="inline-block w-14 h-14 object-contain mb-3"
        />
        <h1 className="text-lg font-semibold text-[var(--app-text)] tracking-tight">
          Trường Đại học Kỹ thuật — Công nghệ Cần Thơ
        </h1>
        <p className="text-xs text-[var(--app-text-muted)] font-medium mt-1">
          Hệ thống thủ tục hành chính điện tử
        </p>
      </div>

      <div className="mb-6">
        <h2 className="text-xl font-semibold text-[var(--app-text)] tracking-tight">Đăng nhập</h2>
        <p className="text-sm text-[var(--app-text-muted)] mt-1">
          Dùng tài khoản được cấp từ hệ thống
        </p>
      </div>

      {errorMessage && (
        <Alert
          message={errorMessage}
          type="error"
          showIcon
          closable
          className="mb-4 text-xs font-medium rounded-lg"
          onClose={() => setErrorMessage(null)}
        />
      )}

      <Form
        form={form}
        layout="vertical"
        onFinish={handleLoginSubmit}
        requiredMark={false}
        className="pt-1"
      >
        <Form.Item
          name="email"
          label={<span className="text-[var(--app-text-muted)] font-medium text-xs">Địa chỉ Email</span>}
          normalize={stripAllWhitespace}
          validateFirst
          rules={[
            { required: true, message: 'Vui lòng nhập Email' },
            standardEmailRule,
            authInputMaxLengthRule,
          ]}
        >
          <Input
            prefix={<MailOutlined className="text-slate-400 mr-2" />}
            placeholder="Nhập địa chỉ email"
            maxLength={AUTH_INPUT_MAX_LENGTH}
            className="h-11 rounded-lg"
          />
        </Form.Item>

        <Form.Item
          name="password"
          label={<span className="text-[var(--app-text-muted)] font-medium text-xs">Mật khẩu</span>}
          normalize={stripAllWhitespace}
          validateFirst
          rules={[
            { required: true, message: 'Vui lòng nhập mật khẩu' },
            { min: 6, message: 'Mật khẩu phải chứa ít nhất 6 ký tự' },
            authInputMaxLengthRule,
          ]}
        >
          <Input.Password
            prefix={<LockOutlined className="text-slate-400 mr-2" />}
            placeholder="Nhập mật khẩu"
            maxLength={AUTH_INPUT_MAX_LENGTH}
            iconRender={(visible) => (visible ? <EyeOutlined /> : <EyeInvisibleOutlined />)}
            className="h-11 rounded-lg"
          />
        </Form.Item>

        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 mb-6">
          <Form.Item name="remember" valuePropName="checked" noStyle>
            <Checkbox className="text-xs text-[var(--app-text-muted)] font-medium">
              Duy trì đăng nhập
            </Checkbox>
          </Form.Item>
          <button
            type="button"
            onClick={handleForgotPasswordClick}
            className="text-xs font-semibold text-[var(--app-accent)] hover:text-[var(--app-accent-hover)] bg-transparent border-0 p-0 cursor-pointer"
          >
            Quên mật khẩu?
          </button>
        </div>

        <Button
          type="primary"
          htmlType="submit"
          loading={isLoading}
          block
          className="h-11 rounded-lg font-semibold text-sm"
        >
          Đăng nhập
        </Button>

        {googleLoginEnabled && (
          <>
            <Divider className="my-5 text-[var(--app-text-muted)] text-xs">hoặc</Divider>
            <div className="flex justify-center items-center min-h-[44px] py-0.5 overflow-visible">
              <GoogleLogin
                onSuccess={handleGoogleLogin}
                onError={() => setErrorMessage('Đăng nhập Google thất bại. Vui lòng thử lại.')}
                type="standard"
                theme={isDark ? 'filled_black' : 'outline'}
                size="large"
                shape="pill"
                text="signin_with"
                logo_alignment="left"
                width={280}
              />
            </div>
          </>
        )}
      </Form>

      <div className="text-center mt-8 text-xs font-medium text-[var(--app-text-muted)]">
        <button
          type="button"
          onClick={handleSupportClick}
          className="hover:text-[var(--app-accent)] bg-transparent border-0 p-0 cursor-pointer text-xs font-medium text-[var(--app-text-muted)]"
        >
          Hỗ trợ kỹ thuật
        </button>
      </div>
    </div>
  );
}
