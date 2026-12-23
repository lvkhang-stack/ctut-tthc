import React from 'react';
import { useBranding } from '../constants/branding';

const SHOW_PRIVACY_LINK = import.meta.env.VITE_SHOW_PRIVACY_LINK === 'true';

export default function Footer({ setCurrentPage, isLoggedIn, showConfirm }) {
    const branding = useBranding();
    const handleFooterLinkClick = (page, e) => {
        e.preventDefault();
        
        const securePages = ['search', 'profile'];
        if (securePages.includes(page) && !isLoggedIn) {
            if (showConfirm) {
                showConfirm(
                    'Yêu cầu đăng nhập',
                    'Bạn cần đăng nhập để truy cập Tra cứu hồ sơ và Thông tin cá nhân. Vui lòng đăng nhập bằng tài khoản Email sinh viên để tiếp tục.',
                    () => {
                        setCurrentPage('login');
                    },
                    null,
                    'warning',
                    'Đăng nhập',
                    'Hủy bỏ'
                );
            }
            return;
        }

        setCurrentPage(page);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleProceduresClick = (e) => {
        e.preventDefault();
        setCurrentPage('home');
        setTimeout(() => {
            const element = document.getElementById('procedures');
            if (element) {
                element.scrollIntoView({ behavior: 'smooth' });
            }
        }, 100);
    };

    return (
        <footer className="main-footer" id="footer">
            <div className="footer-container" id="container_6_352">
                {/* Top Footer Menu */}
                <div className="footer-top" id="top_6_353">
                    {/* Col 1: Brand Info */}
                    <div className="footer-col" id="col_6_354">
                        <div className="footer-brand" id="brand_6_355">
                            <img
                                src={`${import.meta.env.BASE_URL}assets/images/logo-truong-removebg-preview.png`}
                                alt="CTUT Logo"
                                className="footer-logo"
                            />
                            <h4 className="footer-brand-title" id="title_6_358">{branding.unitShort}</h4>
                        </div>
                        <p className="footer-brand-desc" id="desc_6_360">
                            {branding.university}. Hệ thống hỗ trợ thủ tục hành chính và ký số điện tử dành cho sinh viên CTUT.
                        </p>
                    </div>

                    {/* Col 2: Quick Links */}
                    <div className="footer-col" id="col_6_361">
                        <h4 className="footer-col-title" id="title_6_363">Liên kết nhanh</h4>
                        <ul className="footer-links-list" id="list_6_364">
                            <li><a href="#search" onClick={(e) => handleFooterLinkClick('search', e)}>Tra cứu hồ sơ</a></li>
                            <li><a href="#profile" onClick={(e) => handleFooterLinkClick('profile', e)}>Thông tin cá nhân</a></li>
                            <li><a href="#procedures" onClick={handleProceduresClick} id="link_6_372">Biểu mẫu hành chính</a></li>
                        </ul>
                    </div>

                    {/* Col 3: Support */}
                    <div className="footer-col" id="col_6_373">
                        <h4 className="footer-col-title" id="title_6_375">Hỗ trợ kỹ thuật</h4>
                        <ul className="footer-links-list" id="list_6_376">
                            <li><a href="#guide" onClick={(e) => handleFooterLinkClick('guide', e)} id="link_6_378">Hướng dẫn sử dụng</a></li>
                            <li><a href="#faq" onClick={(e) => handleFooterLinkClick('faq', e)} id="link_6_380">Câu hỏi thường gặp</a></li>
                            <li><a href="#report" onClick={(e) => handleFooterLinkClick('report', e)} id="link_6_382">Báo lỗi hệ thống</a></li>
                            
                        </ul>
                    </div>

                    {/* Col 4: Contact */}
                    <div className="footer-col" id="col_6_385">
                        <h4 className="footer-col-title" id="title_6_387">Thông tin liên hệ</h4>
                        <ul className="footer-contact-list" id="list_6_388">
                            {branding.address && (
                                <li>
                                    <i className="fa-solid fa-location-dot contact-icon"></i>
                                    <span id="text_6_392">{branding.address}</span>
                                </li>
                            )}
                            {branding.phone && (
                                <li>
                                    <i className="fa-solid fa-phone contact-icon"></i>
                                    <span id="text_6_395">{branding.phone}</span>
                                </li>
                            )}
                            {branding.email && (
                                <li>
                                    <i className="fa-solid fa-envelope contact-icon"></i>
                                    <span id="text_6_398">{branding.email}</span>
                                </li>
                            )}
                            {branding.workingHours && (
                                <li>
                                    <i className="fa-solid fa-clock contact-icon"></i>
                                    <span>{branding.workingHours}</span>
                                </li>
                            )}
                        </ul>
                    </div>
                </div>

                {/* Bottom Copyright Row */}
                <div className="footer-bottom" id="bottom_6_399">
                    <p className="copyright-text" id="text_6_401">
                        © {new Date().getFullYear()} {branding.unitFull} - CTUT. Bảo lưu mọi quyền.
                    </p>
                    <div className="footer-bottom-links" id="links_6_402">
                        {SHOW_PRIVACY_LINK && (
                            <>
                                <a href="/privacy" onClick={(e) => handleFooterLinkClick('privacy', e)} id="link_6_404">Chính sách bảo mật</a>
                                <span className="link-divider">|</span>
                            </>
                        )}
                        <a href="/terms" onClick={(e) => handleFooterLinkClick('terms', e)} id="link_6_407">Điều khoản sử dụng</a>
                    </div>
                </div>
            </div>
        </footer>
    );
}
