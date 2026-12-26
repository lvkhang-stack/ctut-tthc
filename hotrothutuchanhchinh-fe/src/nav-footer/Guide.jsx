import React from 'react';
import WEB_FEATURES from './guideData.json';
import HomeBackButton from '../components/HomeBackButton';
import { useBranding } from '../constants/branding';

export default function Guide({ setCurrentPage }) {
    const branding = useBranding();
    return (
        <div className="guide-page-container">
            {/* Breadcrumbs */}
            <div className="guide-breadcrumbs-wrapper">
                <div className="guide-breadcrumbs">
                    <HomeBackButton setCurrentPage={setCurrentPage} />
                </div>
            </div>

            {/* Guide Hero Banner */}
            <div className="guide-hero-banner">
                <div className="guide-banner-content">
                    <span className="guide-badge-pill"><i className="fa-solid fa-circle-info"></i> Trung tâm hỗ trợ sinh viên</span>
                    <h2 className="guide-banner-title">Hướng Dẫn Sử Dụng Hệ Thống</h2>
                    <p className="guide-banner-desc">
                        Tài liệu hướng dẫn vận hành Cổng dịch vụ hành chính một cửa và cách thức nộp hồ sơ, ký số điện tử dành cho sinh viên {branding.university}.
                    </p>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="guide-main-content">
                <div className="guide-features-section">
                    <div className="guide-features-intro">
                        <h3>Hướng dẫn vận hành Cổng Dịch Vụ Công trực tuyến</h3>
                        <p>Các chức năng chính được thiết kế tối giản hóa giúp sinh viên hoàn tất hồ sơ chỉ trong vài phút.</p>
                    </div>
                    
                    <div className="guide-features-grid">
                        {WEB_FEATURES.map((feat, index) => (
                            <div key={index} className="guide-feature-box">
                                <div className="guide-feature-num">0{index + 1}</div>
                                <div className="guide-feature-icon-wrapper">
                                    <i className={feat.icon}></i>
                                </div>
                                <h4 className="guide-feature-title">{feat.title}</h4>
                                <p className="guide-feature-desc">{feat.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Support section */}
            <div className="guide-support-footer">
                <div className="guide-support-card">
                    <div className="guide-support-icon">
                        <i className="fa-solid fa-headset"></i>
                    </div>
                    <div className="guide-support-info">
                        <h4>Bạn cần hỗ trợ thêm?</h4>
                        <p>Nếu có bất kỳ thắc mắc hoặc lỗi kỹ thuật phát sinh trong quá trình ký số trực tuyến, vui lòng liên hệ {branding.unitFull} hoặc gửi email hỗ trợ.</p>
                    </div>
                    <a href={`mailto:${branding.email}`} className="btn btn-primary guide-support-btn">
                        <i className="fa-solid fa-envelope"></i> Gửi phản hồi
                    </a>
                </div>
            </div>
        </div>
    );
}
