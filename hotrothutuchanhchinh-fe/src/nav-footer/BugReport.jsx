import React, { useEffect, useState } from 'react';
import HomeBackButton from '../components/HomeBackButton';
import { useBranding } from '../constants/branding';

export default function BugReport({ studentUser, setCurrentPage, showAlert }) {
    const branding = useBranding();
    const [title, setTitle] = useState('');
    const [desc, setDesc] = useState('');
    const [severity, setSeverity] = useState('Medium');
    const [email, setEmail] = useState(studentUser?.email || '');
    const [fullName, setFullName] = useState(studentUser?.fullName || '');

    useEffect(() => {
        if (studentUser?.email && !email) setEmail(studentUser.email);
        if (studentUser?.fullName && !fullName) setFullName(studentUser.fullName);
    }, [studentUser?.email, studentUser?.fullName]);

    const handleFormSubmit = (e) => {
        e.preventDefault();
        if (!title.trim() || !desc.trim() || !email.trim() || !fullName.trim()) {
            showAlert('Thiếu thông tin', 'Vui lòng điền đầy đủ các trường thông tin bắt buộc.', 'warning');
            return;
        }
        const severityLabel = {
            Low: 'Thấp',
            Medium: 'Trung bình',
            High: 'Cao',
            Critical: 'Nghiêm trọng',
        }[severity] || severity;

        const subject = encodeURIComponent(`[Báo lỗi Cổng TTHC] [${severityLabel}] ${title.trim()}`);
        const body = encodeURIComponent(
            `Họ và tên: ${fullName.trim()}\nEmail liên hệ: ${email.trim()}\nMức độ: ${severityLabel}\n\nMô tả chi tiết sự cố:\n${desc.trim()}\n\n(Có thể đính kèm ảnh chụp màn hình trực tiếp vào email này.)`,
        );
        window.location.href = `mailto:${branding.email}?subject=${subject}&body=${body}`;
        showAlert(
            'Đã tạo nội dung email báo lỗi',
            `Ứng dụng email sẽ mở sẵn nội dung gửi tới ${branding.email}. Nếu máy chưa cài ứng dụng email, vui lòng gửi trực tiếp đến ${branding.email} hoặc gọi ${branding.phone}.`,
            'info',
        );
    };

    return (
        <div className="guide-page-container">
            {/* Breadcrumbs */}
            <div className="guide-breadcrumbs-wrapper">
                <div className="guide-breadcrumbs">
                    <HomeBackButton setCurrentPage={setCurrentPage} />
                </div>
            </div>

            {/* Hero Banner */}
            <div className="guide-hero-banner" style={{ background: 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%)' }}>
                <div className="guide-banner-content">
                    <span className="guide-badge-pill" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
                        <i className="fa-solid fa-triangle-exclamation"></i> Kênh phản hồi kỹ thuật
                    </span>
                    <h2 className="guide-banner-title">Báo lỗi &amp; Phản hồi hệ thống</h2>
                    <p className="guide-banner-desc">
                        Nếu gặp lỗi kỹ thuật, sự cố hiển thị biểu mẫu hoặc trục trặc trong quá trình nộp hồ sơ trực tuyến, vui lòng gửi phản hồi tới {branding.unitFull}.
                    </p>
                </div>
            </div>

            {/* Bug Report Form */}
            <div className="guide-main-content">
                <div className="guide-features-section" style={{ padding: '32px' }}>
                    <form onSubmit={handleFormSubmit} className="bug-report-form">
                        <div className="profile-form-grid" style={{ marginBottom: '24px' }}>
                            {/* Left Column: Contact info */}
                            <div className="form-col-section">
                                <h4 className="form-col-title" style={{ color: 'var(--color-primary-dark)', borderBottom: '1.5px solid var(--color-border)', paddingBottom: '12px', marginBottom: '20px' }}>
                                    <i className="fa-solid fa-user-shield"></i> Thông tin liên hệ
                                </h4>
                                
                                <div className="form-group" style={{ marginBottom: '16px' }}>
                                    <label className="form-label">Họ và tên <span className="required">*</span></label>
                                    <input 
                                        type="text" 
                                        className="form-control" 
                                        placeholder="Nhập họ và tên sinh viên..." 
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                        required
                                    />
                                </div>

                                <div className="form-group" style={{ marginBottom: '16px' }}>
                                    <label className="form-label">Email liên hệ <span className="required">*</span></label>
                                    <input 
                                        type="email" 
                                        className="form-control" 
                                        placeholder="Nhập địa chỉ email liên hệ..." 
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required
                                    />
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Mức độ nghiêm trọng</label>
                                    <select 
                                        className="filter-control-select" 
                                        style={{ width: '100%', padding: '12px', border: '1.5px solid var(--color-border)' }}
                                        value={severity}
                                        onChange={(e) => setSeverity(e.target.value)}
                                    >
                                        <option value="Low">Thấp (Lỗi hiển thị, sai chính tả...)</option>
                                        <option value="Medium">Trung bình (Tải chậm, lỗi bố cục...)</option>
                                        <option value="High">Cao (Không mở được đơn, lỗi lưu dữ liệu...)</option>
                                        <option value="Critical">Nghiêm trọng (Không ký số được, lỗi hệ thống...)</option>
                                    </select>
                                </div>
                            </div>

                            {/* Right Column: Error Details */}
                            <div className="form-col-section">
                                <h4 className="form-col-title" style={{ color: 'var(--color-primary-dark)', borderBottom: '1.5px solid var(--color-border)', paddingBottom: '12px', marginBottom: '20px' }}>
                                    <i className="fa-solid fa-bug"></i> Chi tiết sự cố
                                </h4>

                                <div className="form-group" style={{ marginBottom: '16px' }}>
                                    <label className="form-label">Tiêu đề lỗi <span className="required">*</span></label>
                                    <input 
                                        type="text" 
                                        className="form-control" 
                                        placeholder="Tóm tắt ngắn gọn lỗi gặp phải (ví dụ: Không xem trước được giấy xác nhận NVQS)..." 
                                        value={title}
                                        onChange={(e) => setTitle(e.target.value)}
                                        required
                                    />
                                </div>

                                <div className="form-group" style={{ marginBottom: '16px' }}>
                                    <label className="form-label">Mô tả chi tiết sự cố <span className="required">*</span></label>
                                    <textarea 
                                        className="form-control-area" 
                                        rows="4" 
                                        placeholder="Mô tả cụ thể các bước thực hiện dẫn đến lỗi, thông báo lỗi hiển thị trên màn hình (nếu có)..."
                                        value={desc}
                                        onChange={(e) => setDesc(e.target.value)}
                                        required
                                    />
                                </div>

                                <div style={{ padding: '12px 14px', borderRadius: 8, background: '#f8fafc', border: '1px solid var(--color-border)', fontSize: '0.88rem', color: '#475569' }}>
                                    <strong>Kênh tiếp nhận trực tiếp:</strong> Email{' '}
                                    <a href={`mailto:${branding.email}`} style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{branding.email}</a>
                                    {branding.phone ? ` · Điện thoại: ${branding.phone}` : ''}
                                </div>
                            </div>
                        </div>

                        <div className="bug-form-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '16px', borderTop: '1px solid var(--color-border)', paddingTop: '24px' }}>
                            <button 
                                type="button" 
                                className="btn btn-secondary"
                                onClick={() => setCurrentPage('home')}
                            >
                                Hủy bỏ
                            </button>
                            <button 
                                type="submit" 
                                className="btn btn-primary"
                                style={{ background: '#dc2626', borderColor: '#dc2626', minWidth: '170px' }}
                            >
                                <i className="fa-solid fa-envelope"></i> Mở email gửi báo lỗi
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
