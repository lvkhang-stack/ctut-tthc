import React, { useState } from 'react';
import HomeBackButton from '../components/HomeBackButton';

export default function BugReport({ studentUser, setCurrentPage, showAlert }) {
    const [title, setTitle] = useState('');
    const [desc, setDesc] = useState('');
    const [severity, setSeverity] = useState('Medium');
    const [email, setEmail] = useState(studentUser?.email || '');
    const [fullName, setFullName] = useState(studentUser?.fullName || '');
    const [attachment, setAttachment] = useState(null);
    const [loading, setLoading] = useState(false);

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            if (file.size > 5 * 1024 * 1024) {
                showAlert("File quá lớn", "Vui lòng đính kèm ảnh chụp màn hình có kích thước dưới 5MB.", "error");
                return;
            }
            setAttachment(file);
        }
    };

    const handleFormSubmit = (e) => {
        e.preventDefault();
        if (!title.trim() || !desc.trim() || !email.trim() || !fullName.trim()) {
            showAlert("Thiếu thông tin", "Vui lòng điền đầy đủ các trường thông tin bắt buộc.", "warning");
            return;
        }

        setLoading(true);
        
        // Simulate sending report
        setTimeout(() => {
            setLoading(false);
            showAlert(
                "Gửi báo cáo thành công",
                "Cảm ơn bạn đã đóng góp ý kiến. Báo cáo lỗi hệ thống của bạn đã được tiếp nhận và chuyển cho đội ngũ kỹ thuật xử lý.",
                "success",
                () => {
                    setCurrentPage('home');
                }
            );
            // Reset form
            setTitle('');
            setDesc('');
            setSeverity('Medium');
            setAttachment(null);
        }, 1500);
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
                    <h2 className="guide-banner-title">Báo Lỗi & Phản Hồi Hệ Thống</h2>
                    <p className="guide-banner-desc">
                        Nếu bạn gặp bất kỳ lỗi kỹ thuật, sự cố tải tài liệu hoặc trục trặc trong quá trình thực hiện ký số trực tuyến, vui lòng gửi phản hồi chi tiết tại đây.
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
                                        placeholder="Nhập họ và tên của bạn..." 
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
                                        placeholder="Tóm tắt ngắn gọn lỗi gặp phải (ví dụ: Không ký số được đơn thôi học)..." 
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

                                <div className="form-group">
                                    <label className="form-label">Ảnh chụp màn hình lỗi (Đính kèm)</label>
                                    <div className="bug-file-upload" style={{ border: '2px dashed var(--color-border)', padding: '16px', borderRadius: 'var(--border-radius-md)', textAlign: 'center', backgroundColor: '#f8fafc', position: 'relative', cursor: 'pointer' }}>
                                        <input 
                                            type="file" 
                                            accept="image/*"
                                            style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
                                            onChange={handleFileChange}
                                        />
                                        <div style={{ color: 'var(--color-gray)', fontSize: '0.9rem' }}>
                                            <i className="fa-solid fa-cloud-arrow-up" style={{ fontSize: '1.8rem', color: 'var(--color-primary)', marginBottom: '8px', display: 'block' }}></i>
                                            {attachment ? (
                                                <span style={{ color: 'var(--color-primary-dark)', fontWeight: 600 }}>Tệp đã chọn: {attachment.name}</span>
                                            ) : (
                                                <span>Kéo thả hoặc click để chọn ảnh chụp sự cố (Định dạng ảnh dưới 5MB)</span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="bug-form-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '16px', borderTop: '1px solid var(--color-border)', paddingTop: '24px' }}>
                            <button 
                                type="button" 
                                className="btn btn-secondary"
                                onClick={() => setCurrentPage('home')}
                                disabled={loading}
                            >
                                Hủy bỏ
                            </button>
                            <button 
                                type="submit" 
                                className="btn btn-primary"
                                style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', minWidth: '150px' }}
                                disabled={loading}
                            >
                                {loading ? (
                                    <>
                                        <i className="fa-solid fa-spinner fa-spin"></i> Đang gửi...
                                    </>
                                ) : (
                                    <>
                                        <i className="fa-solid fa-paper-plane"></i> Gửi báo cáo lỗi
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
