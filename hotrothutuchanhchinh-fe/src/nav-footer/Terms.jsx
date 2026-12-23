import React from 'react';
import TERMS_DATA from './termsData.json';
import HomeBackButton from '../components/HomeBackButton';
import { useBranding } from '../constants/branding';

export default function Terms({ setCurrentPage }) {
    const branding = useBranding();
    const { legalBases, sections } = TERMS_DATA;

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
                        <i className="fa-solid fa-scale-balanced"></i> Pháp lý & Quy chế
                    </span>
                    <h2 className="guide-banner-title">Điều Khoản Sử Dụng Dịch Vụ & Cơ Sở Pháp Lý</h2>
                    <p className="guide-banner-desc">
                        Hệ thống dịch vụ hành chính điện tử Một cửa dành cho sinh viên {branding.university} tuân thủ nghiêm ngặt các quy định pháp luật và nghị định hiện hành của Chính phủ Việt Nam.
                    </p>
                </div>
            </div>

            {/* Terms content */}
            <div className="guide-main-content">
                <div className="guide-features-section" style={{ padding: '40px', lineHeight: '1.7', color: 'var(--color-dark)' }}>
                    
                    {/* Legal Bases */}
                    <div style={{ marginBottom: '32px', backgroundColor: '#f8fafc', padding: '24px', borderRadius: 'var(--border-radius-md)', border: '1px solid var(--color-border)' }}>
                        <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--color-primary-dark)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <i className="fa-solid fa-building-shield" style={{ color: 'var(--color-primary)' }}></i> {legalBases.title}
                        </h3>
                        <p style={{ fontSize: '0.95rem', color: 'var(--color-gray)', marginBottom: '12px' }}>
                            {legalBases.description}
                        </p>
                        <ul style={{ paddingLeft: '20px', listStyleType: 'disc', fontSize: '0.9rem', color: 'var(--color-gray)', gap: '8px', display: 'flex', flexDirection: 'column' }}>
                            {legalBases.items.map((item, idx) => (
                                <li key={idx}>
                                    <strong>{item.bold}</strong>{item.text}
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Dynamic Sections */}
                    {sections.map((sec) => (
                        <div key={sec.id || sec.title} style={{ marginBottom: '32px' }}>
                            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-primary-dark)', marginBottom: '12px' }}>
                                {sec.title}
                            </h3>
                            {sec.description && (
                                <p style={{ fontSize: '0.95rem', color: 'var(--color-gray)', marginBottom: '12px' }}>
                                    {sec.description}
                                </p>
                            )}
                            {sec.list && (
                                <ul style={{ paddingLeft: '20px', listStyleType: 'circle', fontSize: '0.95rem', color: 'var(--color-gray)', gap: '6px', display: 'flex', flexDirection: 'column' }}>
                                    {sec.list.map((li, idx) => (
                                        <li key={idx}>{li}</li>
                                    ))}
                                </ul>
                            )}
                            {sec.text && (
                                <p style={{ fontSize: '0.95rem', color: 'var(--color-gray)', margin: 0 }}>
                                    {sec.text}
                                </p>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* Support section */}
            <div className="guide-support-footer">
                <div className="guide-support-card" style={{ backgroundColor: '#f8fafc', borderColor: '#cbd5e1' }}>
                    <div className="guide-support-icon" style={{ color: '#475569' }}>
                        <i className="fa-solid fa-gavel"></i>
                    </div>
                    <div className="guide-support-info">
                        <h4>Tư vấn pháp lý & Giải đáp thắc mắc</h4>
                        <p>Mọi thắc mắc liên quan đến tính pháp lý hoặc cách thức thực hiện điều khoản sử dụng xin vui lòng liên hệ {branding.unitFull}.</p>
                    </div>
                    <a href={`mailto:${branding.email}`} className="btn btn-primary guide-support-btn" style={{ backgroundColor: '#475569' }}>
                        <i className="fa-solid fa-envelope"></i> Liên hệ phản hồi
                    </a>
                </div>
            </div>
        </div>
    );
}
