import React, { useState } from 'react';
import PROCEDURES from './proceduresData.json';
import HomeBackButton from '../components/HomeBackButton';
import { useBranding } from '../constants/branding';

export default function Procedures({ setCurrentPage }) {
    const branding = useBranding();
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedCard, setExpandedCard] = useState(null);

    const toggleCard = (id) => {
        setExpandedCard(expandedCard === id ? null : id);
    };

    // Filter procedures based on search query
    const filteredProcedures = PROCEDURES.filter(proc => {
        const query = searchQuery.toLowerCase().trim();
        if (!query) return true;
        
        // Search in title, purpose, or step action / role
        const matchTitle = proc.title.toLowerCase().includes(query);
        const matchPurpose = proc.purpose.toLowerCase().includes(query);
        const matchSteps = proc.steps.some(step => 
            step.role.toLowerCase().includes(query) || 
            step.action.toLowerCase().includes(query)
        );
        
        return matchTitle || matchPurpose || matchSteps;
    });

    // Helper to get role badge style classes
    const getRoleClass = (role) => {
        const r = role.toLowerCase();
        if (r.includes('sinh viên')) return 'role-student';
        if (r.includes('phụ huynh')) return 'role-parent';
        if (r.includes('cố vấn') || r.includes('cvht')) return 'role-advisor';
        if (r.includes('khoa')) return 'role-department';
        if (r.includes('phòng ctct') || r.includes('p.ctct')) return 'role-office';
        if (r.includes('ban giám hiệu')) return 'role-bgh';
        if (r.includes('vietcombank') || r.includes('ngân hàng')) return 'role-bank';
        if (r.includes('doanh nghiệp') || r.includes('đơn vị')) return 'role-company';
        if (r.includes('địa phương') || r.includes('ubnd')) return 'role-local';
        return 'role-default';
    };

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
                    <span className="guide-badge-pill"><i className="fa-solid fa-diagram-project"></i> Sơ đồ ký duyệt hành chính</span>
                    <h2 className="guide-banner-title">Quy Trình & Luồng Ký Số Biểu Mẫu</h2>
                    <p className="guide-banner-desc">
                        Chi tiết luồng ký duyệt chữ ký số qua từng bước phê duyệt của Khoa, phòng ban nhà trường và các đơn vị liên kết bên ngoài cho mỗi loại hồ sơ sinh viên.
                    </p>
                </div>
            </div>

            {/* Controls: Search Bar */}
            <div className="guide-controls-section" style={{ justifyContent: 'flex-end' }}>
                <div className="guide-search-wrapper" style={{ maxWidth: '100%' }}>
                    <i className="fa-solid fa-magnifying-glass guide-search-icon"></i>
                    <input 
                        type="text" 
                        className="guide-search-input"
                        placeholder="Tìm kiếm nhanh quy trình biểu mẫu, vai trò ký duyệt (ví dụ: Vietcombank, Phụ huynh, học lại)..."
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

            {/* Main Content Area */}
            <div className="guide-main-content">
                <div className="guide-procedures-list">
                    {filteredProcedures.length > 0 ? (
                        filteredProcedures.map((proc) => {
                            const isExpanded = expandedCard === proc.id;
                            return (
                                <div key={proc.id} className={`guide-procedure-card ${isExpanded ? 'expanded' : ''}`}>
                                    {/* Card Header */}
                                    <div className="guide-card-header" onClick={() => toggleCard(proc.id)}>
                                        <div className="guide-card-title-group">
                                            <div className="guide-card-icon-box">
                                                <i className={proc.icon}></i>
                                            </div>
                                            <div>
                                                <h3 className="guide-card-title">{proc.title}</h3>
                                                <p className="guide-card-purpose">{proc.purpose}</p>
                                            </div>
                                        </div>
                                        <div className="guide-card-toggle-icon">
                                            <i className={`fa-solid ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'}`}></i>
                                        </div>
                                    </div>

                                    {/* Card Body (Workflow Timeline) */}
                                    {isExpanded && (
                                        <div className="guide-card-body">
                                            <h4 className="guide-workflow-title">
                                                <i className="fa-solid fa-square-share-nodes"></i> Sơ đồ luồng ký duyệt hành chính ({proc.steps.length} bước)
                                            </h4>
                                            
                                            {/* Visual Flow Timeline */}
                                            <div className="guide-timeline">
                                                {proc.steps.map((s, idx) => (
                                                    <div key={s.step} className="guide-timeline-item">
                                                        {/* Step Line (drawn between nodes) */}
                                                        {idx < proc.steps.length - 1 && <div className="guide-timeline-line"></div>}
                                                        
                                                        {/* Step Node Icon */}
                                                        <div className={`guide-timeline-node ${getRoleClass(s.role)}`}>
                                                            <i className={s.icon}></i>
                                                            <span className="guide-node-number">{s.step}</span>
                                                        </div>

                                                        {/* Step Content Card */}
                                                        <div className="guide-timeline-content">
                                                            <div className="guide-step-header">
                                                                    <span className="guide-step-label">Bước {s.step}</span>
                                                                    <span className={`guide-role-badge ${getRoleClass(s.role)}`}>
                                                                        {s.role}
                                                                    </span>
                                                            </div>
                                                            <p className="guide-step-action">{s.action}</p>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    ) : (
                        <div className="guide-empty-state">
                            <i className="fa-regular fa-folder-open"></i>
                            <h3>Không tìm thấy biểu mẫu phù hợp</h3>
                            <p>Thử tìm kiếm với từ khóa khác như: bảo lưu, thôi học, phụ huynh, Vietcombank...</p>
                        </div>
                    )}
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
