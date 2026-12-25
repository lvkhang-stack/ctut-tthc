import { useEffect, useState } from 'react';
import { LoginForm } from '../components/LoginForm';
import { ThemeToggle } from '@/shared/components/ui/ThemeToggle';
import {
  DEFAULT_SUPPORT_CONTACT,
  settingsApi,
  type SupportContactPayload,
} from '@/features/settings/services/settingsApi';

const CTUT_LOGO_SRC = `${import.meta.env.BASE_URL}assets/images/logo-truong-removebg-preview.png`;
const LOGIN_BG_SRC = `${import.meta.env.BASE_URL}assets/images/login-bg-ctut.png`;

export function LoginPage() {
  const [supportContact, setSupportContact] = useState<SupportContactPayload>(
    DEFAULT_SUPPORT_CONTACT,
  );

  useEffect(() => {
    let active = true;
    settingsApi
      .getSupportContactConfig()
      .then((res) => {
        if (active && res.data?.data) {
          setSupportContact(res.data.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 min-h-screen w-full bg-[var(--app-bg)] transition-colors duration-250">
      {/* Brand plane — campus photo + school identity */}
      <div className="hidden lg:flex lg:col-span-7 xl:col-span-8 text-white flex-col justify-between p-10 xl:p-12 2xl:p-14 relative overflow-hidden min-h-screen">
        <div
          className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: `url(${LOGIN_BG_SRC})` }}
          aria-hidden
        />
        {/* Gradient trên và dưới giúp tiêu đề cơ quan & khối chân trang nổi bật trên nền ảnh */}
        <div
          className="absolute inset-0 z-0 bg-gradient-to-b from-slate-950/75 via-slate-950/20 to-slate-950/95"
          aria-hidden
        />

        {/* Tiêu đề cơ quan theo thể thức văn bản hành chính (NĐ 30/2020/NĐ-CP) */}
        <div className="z-10 flex items-center gap-4">
          <img
            src={CTUT_LOGO_SRC}
            alt="Logo Trường Đại học Kỹ thuật - Công nghệ Cần Thơ"
            className="w-16 h-16 xl:w-[72px] xl:h-[72px] object-contain rounded-full bg-white p-1.5 shrink-0 shadow-lg ring-2 ring-white/35"
          />
          <div className="text-center leading-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]">
            <p className="text-[12px] xl:text-[13px] font-medium uppercase tracking-[0.04em] text-white/95">
              {supportContact.university}
            </p>
            <p className="mt-1 text-[13px] xl:text-[14px] font-bold uppercase tracking-[0.03em] text-white">
              {supportContact.unitFull}
            </p>
            <div className="mx-auto mt-1.5 h-[1.5px] w-36 bg-white/85 rounded-full" />
          </div>
        </div>

        {/* Khối chữ neo góc dưới trái — size vừa, không át ảnh trường */}
        <div className="z-10 max-w-xl">
          <h1 className="text-base xl:text-lg font-semibold text-white leading-snug tracking-tight">
            Cổng quản trị thủ tục hành chính điện tử
          </h1>
          <p className="mt-1.5 text-[13px] xl:text-sm text-slate-200/90 leading-relaxed">
            Hệ thống tiếp nhận, phê duyệt và ký số văn bản dành cho cán bộ và lãnh đạo.
          </p>
          <div className="mt-5 pt-4 border-t border-white/15 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-300/85 font-medium">
            <span>ISO/IEC 27001</span>
            <span>NĐ 130/2018/NĐ-CP — Chữ ký số</span>
          </div>
        </div>
      </div>

      <div className="col-span-1 lg:col-span-5 xl:col-span-4 flex items-center justify-center p-5 pt-16 sm:p-8 bg-[var(--app-surface)] relative transition-colors duration-250 min-h-[100dvh]">
        <div className="absolute top-4 right-4 z-20">
          <ThemeToggle />
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
