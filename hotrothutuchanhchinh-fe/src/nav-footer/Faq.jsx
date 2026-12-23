import React, { useState } from 'react';
import FAQ_DATA from './faqData.json';
import HomeBackButton from '../components/HomeBackButton';
import { useBranding } from '../constants/branding';

export default function Faq({ setCurrentPage }) {
    const branding = useBranding();
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedIndex, setExpandedIndex] = useState(null); // format: "categoryIndex-questionIndex"

    const toggleQuestion = (catIdx, qIdx) => {
        const key = `${catIdx}-${qIdx}`;
        setExpandedIndex(expandedIndex === key ? null : key);
    };

    // Filter FAQ based on search query
    const filteredFaq = FAQ_DATA.map((cat, catIdx) => {
        const questions = cat.questions.filter(item =>
            item.q.toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
            item.a.toLowerCase().includes(searchQuery.toLowerCase().trim())
        );
        return { ...cat, questions, originalIdx: catIdx };
    }).filter(cat => cat.questions.length > 0);

    return (
        <div className="guide-page-container">
            {/* Breadcrumbs */}
            <div className="guide-breadcrumbs-wrapper">
                <div className="guide-breadcrumbs">
                    <HomeBackButton setCurrentPage={setCurrentPage} />
                </div>
            </div>

            {/* Hero Banner */}
            <div className="guide-hero-banner" style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)' }}>
                <div className="guide-banner-content">
                    <span className="guide-badge-pill" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
                        <i className="fa-solid fa-circle-question"></i> Hỏi đáp nhanh
                    </span>
                    <h2 className="guide-banner-title">Câu Hỏi Thường Gặp (FAQs)</h2>
                    <p className="guide-banner-desc">
                        Giải đáp các thắc mắc phổ biến của sinh viên về quy trình đăng nhập, bảo mật chữ ký số, và các bước nộp/nhận hồ sơ hành chính trực tuyến.
                    </p>
                </div>
            </div>

            {/* Search Box */}
            <div className="guide-controls-section" style={{ justifyContent: 'flex-end', marginBottom: '40px' }}>
                <div className="guide-search-wrapper" style={{ maxWidth: '100%' }}>
                    <i className="fa-solid fa-magnifying-glass guide-search-icon"></i>
                    <input
                        type="text"
                        className="guide-search-input"
                        placeholder="Nhập câu hỏi hoặc nội dung bạn cần tìm câu trả lời..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    {searchQuery && (
                        <button className="guide-search-clear" onClick={() => setSearchQuery('')}>
                            <i className="fa-solid fa-circle-xmark"></i>
                        </button>
                    )}
                </div>
            </div>

            {/* FAQ List */}
            <div className="guide-main-content">
                {filteredFaq.length > 0 ? (
                    filteredFaq.map((cat, catIdx) => (
                        <div key={catIdx} className="faq-category-section" style={{ marginBottom: '40px' }}>
                            <h3 className="faq-category-title" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--color-primary-dark)', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <i className="fa-solid fa-folder-open" style={{ color: 'var(--color-primary)' }}></i> {cat.category}
                            </h3>

                            <div className="guide-procedures-list">
                                {cat.questions.map((item, qIdx) => {
                                    const key = `${cat.originalIdx}-${qIdx}`;
                                    const isExpanded = expandedIndex === key;
                                    return (
                                        <div key={qIdx} className={`guide-procedure-card ${isExpanded ? 'expanded' : ''}`}>
                                            <div className="guide-card-header" onClick={() => toggleQuestion(cat.originalIdx, qIdx)} style={{ padding: '20px 24px' }}>
                                                <div className="guide-card-title-group" style={{ gap: '16px' }}>
                                                    <div className="faq-q-icon" style={{ fontSize: '1.1rem', fontWeight: 800, color: isExpanded ? 'var(--color-primary)' : 'var(--color-gray)' }}>Q</div>
                                                    <h4 className="guide-card-title" style={{ fontSize: '1.05rem', margin: 0 }}>{item.q}</h4>
                                                </div>
                                                <div className="guide-card-toggle-icon">
                                                    <i className={`fa-solid ${isExpanded ? 'fa-minus' : 'fa-plus'}`}></i>
                                                </div>
                                            </div>

                                            {isExpanded && (
                                                <div className="guide-card-body" style={{ padding: '20px 24px', backgroundColor: '#f8fafc', borderTop: '1px solid var(--color-border)' }}>
                                                    <div style={{ display: 'flex', gap: '16px' }}>
                                                        <div className="faq-a-icon" style={{ fontSize: '1.1rem', fontWeight: 800, color: '#10b981' }}>A</div>
                                                        <p style={{ fontSize: '0.95rem', color: 'var(--color-dark)', lineHeight: 1.6, margin: 0 }}>{item.a}</p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="guide-empty-state">
                        <i className="fa-solid fa-magnifying-glass-blur"></i>
                        <h3>Không tìm thấy câu hỏi phù hợp</h3>
                        <p>Thử nhập từ khóa đơn giản hơn như: mật khẩu, ký số, phụ huynh, rút đơn...</p>
                    </div>
                )}
            </div>

            {/* Support section */}
            <div className="guide-support-footer">
                <div className="guide-support-card" style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' }}>
                    <div className="guide-support-icon" style={{ color: '#10b981', boxShadow: '0 4px 12px rgba(16, 185, 129, 0.1)' }}>
                        <i className="fa-solid fa-comments"></i>
                    </div>
                    <div className="guide-support-info">
                        <h4 style={{ color: '#15803d' }}>Vẫn còn thắc mắc khác?</h4>
                        <p style={{ color: '#166534' }}>Đừng ngần ngại liên hệ trực tiếp với chúng tôi qua kênh hỗ trợ trực tuyến để nhận giải đáp nhanh chóng nhất.</p>
                    </div>
                    <a href={`mailto:${branding.email}`} className="btn btn-primary guide-support-btn" style={{ backgroundColor: '#10b981' }}>
                        <i className="fa-solid fa-paper-plane"></i> Gửi câu hỏi
                    </a>
                </div>
            </div>
        </div>
    );
}
