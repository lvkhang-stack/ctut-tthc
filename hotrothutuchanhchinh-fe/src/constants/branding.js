import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../services/http';

/**
 * Thông tin định danh đơn vị & liên hệ hỗ trợ (dùng chung toàn Cổng Sinh viên).
 * Mặc định lấy từ đây; khi server trả về cấu hình động từ "Cài đặt hệ thống",
 * useBranding() tự đồng bộ ngay cho toàn bộ trang và hộp thoại.
 */
export const BRANDING = {
    unitShort: import.meta.env.VITE_ORG_SHORT_NAME || 'Phòng CTCT - QLSV - KN',
    unitFull:
        import.meta.env.VITE_ORG_FULL_NAME ||
        'Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp',
    university:
        import.meta.env.VITE_UNIVERSITY_NAME ||
        'Trường Đại học Kỹ thuật - Công nghệ Cần Thơ',
    universityEn: 'Can Tho University of Technology',
    portalSubtitle: 'Cổng dịch vụ sinh viên',
    address:
        import.meta.env.VITE_SUPPORT_ADDRESS ||
        '256 Nguyễn Văn Cừ, P. An Hòa, Q. Ninh Kiều, TP. Cần Thơ',
    phone: import.meta.env.VITE_SUPPORT_PHONE || '(0292) 389 8167',
    email: import.meta.env.VITE_SUPPORT_EMAIL || 'ctct-qlsv@ctuet.edu.vn',
    workingHours: 'Thứ 2 - Thứ 6 (Sáng: 07:00 - 11:30 | Chiều: 13:30 - 17:00)',
    studentForgotPasswordNote:
        'Sinh viên ưu tiên chọn "Đăng nhập bằng Google" bằng tài khoản @student.ctuet.edu.vn đã được trường cấp. Trường hợp cần hỗ trợ cấp lại mật khẩu, vui lòng liên hệ trực tiếp Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp.',
};

let currentBranding = { ...BRANDING };
let inflightPromise = null;
let lastFetchedAt = 0;
const listeners = new Set();

const notify = () => {
    listeners.forEach((fn) => fn(currentBranding));
};

export const fetchSupportBranding = async (force = false) => {
    const now = Date.now();
    if (!force && lastFetchedAt > 0 && now - lastFetchedAt < 60_000) {
        return currentBranding;
    }
    if (inflightPromise) return inflightPromise;

    inflightPromise = fetch(`${API_BASE_URL}/settings/support-contact`)
        .then((res) => (res.ok ? res.json() : null))
        .then((payload) => {
            const data = payload?.data;
            if (data && typeof data === 'object') {
                currentBranding = {
                    ...BRANDING,
                    unitFull: data.unitFull || BRANDING.unitFull,
                    unitShort: data.unitShort || BRANDING.unitShort,
                    university: data.university || BRANDING.university,
                    email: data.email ?? BRANDING.email,
                    phone: data.phone ?? BRANDING.phone,
                    address: data.address ?? BRANDING.address,
                    workingHours: data.workingHours ?? BRANDING.workingHours,
                    studentForgotPasswordNote:
                        data.studentForgotPasswordNote ?? BRANDING.studentForgotPasswordNote,
                };
                lastFetchedAt = Date.now();
                notify();
            }
            return currentBranding;
        })
        .catch(() => currentBranding)
        .finally(() => {
            inflightPromise = null;
        });

    return inflightPromise;
};

export function useBranding() {
    const [branding, setBranding] = useState(currentBranding);

    useEffect(() => {
        listeners.add(setBranding);
        void fetchSupportBranding(false);

        const handleFocus = () => {
            void fetchSupportBranding(false);
        };
        window.addEventListener('focus', handleFocus);

        return () => {
            listeners.delete(setBranding);
            window.removeEventListener('focus', handleFocus);
        };
    }, []);

    return branding;
}

export const formatSupportContactMessage = (b = currentBranding) => {
    const lines = [b.unitFull];
    if (b.address) lines.push(`Địa chỉ: ${b.address}`);
    if (b.phone) lines.push(`Điện thoại: ${b.phone}`);
    if (b.email) lines.push(`Email: ${b.email}`);
    if (b.workingHours) lines.push(`Giờ làm việc: ${b.workingHours}`);
    return lines.join('\n');
};

export const formatForgotPasswordMessage = (b = currentBranding) => {
    const lines = [];
    if (b.studentForgotPasswordNote) {
        lines.push(b.studentForgotPasswordNote);
    } else {
        lines.push(
            `Vui lòng liên hệ ${b.unitFull} để được hỗ trợ khôi phục mật khẩu tài khoản sinh viên.`,
        );
    }
    const contactParts = [];
    if (b.email) contactParts.push(`Email: ${b.email}`);
    if (b.phone) contactParts.push(`ĐT: ${b.phone}`);
    if (contactParts.length > 0) {
        lines.push(contactParts.join(' | '));
    }
    return lines.join('\n');
};
