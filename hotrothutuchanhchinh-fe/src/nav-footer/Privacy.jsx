import React from 'react';
import HomeBackButton from '../components/HomeBackButton';
import { useBranding } from '../constants/branding';

export default function Privacy({ setCurrentPage }) {
    const branding = useBranding();
    return (
        <div className="guide-page-container">
            {/* Breadcrumbs */}
            <div className="guide-breadcrumbs-wrapper">
                <div className="guide-breadcrumbs">
                    <HomeBackButton setCurrentPage={setCurrentPage} />
                </div>
            </div>

            {/* Hero Banner */}
            <div className="guide-hero-banner" style={{ background: 'linear-gradient(135deg, #1e3a8a 0%, #1e40af 100%)' }}>
                <div className="guide-banner-content">
                    <span className="guide-badge-pill" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
                        <i className="fa-solid fa-user-lock"></i> Chính sách dữ liệu
                    </span>
                    <h2 className="guide-banner-title">Quy Định Bảo Mật Thông Tin</h2>
                    <p className="guide-banner-desc">
                        Cam kết bảo vệ dữ liệu cá nhân, quản lý chữ ký số an toàn và đảm bảo tính pháp lý của toàn bộ quy trình hành chính điện tử của sinh viên {branding.university}.
                    </p>
                </div>
            </div>

            {/* Privacy content */}
            <div className="guide-main-content">
                <div className="guide-features-section" style={{ padding: '40px', lineHeight: '1.7', color: 'var(--color-dark)' }}>
                    <div style={{ marginBottom: '32px' }}>
                        <h3 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--color-primary-dark)', marginBottom: '16px' }}>
                            1. Thu thập thông tin cá nhân &amp; Đăng nhập Google (OAuth 2.0)
                        </h3>
                        <p style={{ fontSize: '0.95rem', color: 'var(--color-gray)', marginBottom: '12px' }}>
                            Hệ thống dịch vụ hành chính điện tử và ký số của {branding.university} chỉ thu thập các thông tin cần thiết phục vụ giải quyết thủ tục hành chính sinh viên:
                        </p>
                        <ul style={{ paddingLeft: '20px', listStyleType: 'disc', fontSize: '0.95rem', color: 'var(--color-gray)', gap: '8px', display: 'flex', flexDirection: 'column' }}>
                            <li><strong>Thông tin định danh sinh viên:</strong> Họ tên, Mã số sinh viên, Ngày sinh, Giới tính, Số CCCD, Lớp học, Khoa, Ngành đào tạo, Khóa học, Hệ đào tạo.</li>
                            <li><strong>Thông tin liên hệ:</strong> Email trường cấp (<code>@student.ctuet.edu.vn</code> / <code>@ctuet.edu.vn</code>), Số điện thoại.</li>
                            <li><strong>Dữ liệu từ Google Sign-In (khi người dùng chọn đăng nhập bằng Google):</strong> Hệ thống chỉ yêu cầu quyền cơ bản gồm <code>openid</code>, <code>email</code> và <code>profile</code> (địa chỉ email, họ tên hiển thị, ảnh đại diện) để xác thực đúng tài khoản đã được cấp trong cơ sở dữ liệu nhà trường. Hệ thống <strong>không</strong> truy cập, đọc hay lưu trữ Gmail, Google Drive, Danh bạ hoặc bất kỳ dữ liệu riêng tư nào khác trên tài khoản Google của người dùng.</li>
                            <li><strong>Dữ liệu hồ sơ hành chính:</strong> Nội dung biểu mẫu điện tử và tài liệu minh chứng đính kèm do sinh viên tự nguyện tải lên khi nộp đơn.</li>
                        </ul>
                    </div>

                    <div style={{ marginBottom: '32px' }}>
                        <h3 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--color-primary-dark)', marginBottom: '16px' }}>
                            2. Mục đích sử dụng dữ liệu
                        </h3>
                        <p style={{ fontSize: '0.95rem', color: 'var(--color-gray)', marginBottom: '12px' }}>
                            Mọi dữ liệu của sinh viên và cán bộ chỉ được sử dụng trong phạm vi nội bộ nhà trường nhằm:
                        </p>
                        <ul style={{ paddingLeft: '20px', listStyleType: 'disc', fontSize: '0.95rem', color: 'var(--color-gray)', gap: '8px', display: 'flex', flexDirection: 'column' }}>
                            <li>Xác thực danh tính sinh viên đang theo học và tự động điền thông tin chính xác vào biểu mẫu hành chính.</li>
                            <li>Luân chuyển hồ sơ theo quy trình phê duyệt và ký số điện tử đến đúng đơn vị phụ trách (Chuyên viên, Lãnh đạo {branding.unitFull}, Lãnh đạo Khoa/Phòng ban, Ban Giám hiệu).</li>
                            <li>Gửi thông báo tiến độ xử lý hồ sơ và trả kết quả PDF đã ký số về tài khoản sinh viên.</li>
                        </ul>
                    </div>

                    <div style={{ marginBottom: '32px' }}>
                        <h3 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--color-primary-dark)', marginBottom: '16px' }}>
                            3. Bảo mật Chữ ký số (VNPT SmartCA / PAdES) &amp; Lưu trữ
                        </h3>
                        <p style={{ fontSize: '0.95rem', color: 'var(--color-gray)', marginBottom: '12px' }}>
                            Hệ thống áp dụng tiêu chuẩn chữ ký số PAdES (<code>adbe.pkcs7.detached</code>) kết nối VNPT SmartCA nhằm đảm bảo tính pháp lý và toàn vẹn hồ sơ điện tử:
                        </p>
                        <ul style={{ paddingLeft: '20px', listStyleType: 'disc', fontSize: '0.95rem', color: 'var(--color-gray)', gap: '8px', display: 'flex', flexDirection: 'column' }}>
                            <li><strong>Xác thực đa yếu tố trên thiết bị cá nhân:</strong> Mọi thao tác ký số đều yêu cầu người ký trực tiếp phê duyệt trên ứng dụng VNPT SmartCA; hệ thống chỉ gửi mã băm SHA-256 của tài liệu, không lưu khóa bí mật của người ký.</li>
                            <li><strong>Toàn vẹn tài liệu:</strong> Tệp PDF sau khi ký số được niêm phong mật mã; mọi chỉnh sửa trái phép đều làm mất hiệu lực chữ ký số và bị phát hiện khi kiểm tra.</li>
                            <li><strong>Lưu trữ an toàn:</strong> Dữ liệu và hồ sơ điện tử được lưu trữ trên máy chủ nội bộ của nhà trường, phân quyền truy cập nghiêm ngặt theo vai trò và sao lưu định kỳ.</li>
                        </ul>
                    </div>

                    <div style={{ marginBottom: '8px' }}>
                        <h3 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--color-primary-dark)', marginBottom: '16px' }}>
                            4. Cam kết bảo mật &amp; Quyền của người dùng
                        </h3>
                        <p style={{ fontSize: '0.95rem', color: 'var(--color-gray)', margin: 0 }}>
                            {branding.unitFull} — {branding.university} cam kết không bán, không trao đổi và không chia sẻ dữ liệu cá nhân của sinh viên cho bất kỳ bên thứ ba nào ngoài phạm vi giải quyết thủ tục hành chính của nhà trường. Người dùng có thể hủy liên kết tài khoản Google bất cứ lúc nào trong mục Thông tin cá nhân hoặc liên hệ quản trị hệ thống để được hỗ trợ điều chỉnh/xóa dữ liệu theo quy định pháp luật Việt Nam về bảo vệ dữ liệu cá nhân.
                        </p>
                    </div>
                </div>
            </div>

            {/* Support section */}
            <div className="guide-support-footer">
                <div className="guide-support-card" style={{ backgroundColor: '#f0f9ff', borderColor: '#bae6fd' }}>
                    <div className="guide-support-icon" style={{ color: '#0284c7' }}>
                        <i className="fa-solid fa-shield-halved"></i>
                    </div>
                    <div className="guide-support-info">
                        <h4 style={{ color: '#0369a1' }}>Tìm hiểu thêm chính sách?</h4>
                        <p style={{ color: '#0284c7' }}>Nếu bạn cần làm rõ thêm các điều khoản về quyền riêng tư và quy định bảo mật, vui lòng liên hệ Ban quản trị để nhận giải đáp.</p>
                    </div>
                    <a href={`mailto:${branding.email}`} className="btn btn-primary guide-support-btn">
                        <i className="fa-solid fa-envelope"></i> Liên hệ hỗ trợ
                    </a>
                </div>
            </div>
        </div>
    );
}
