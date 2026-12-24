import React, { useEffect, useState } from 'react';
import HomeBackButton from '../components/HomeBackButton';
import { useBranding } from '../constants/branding';
import { API_BASE_URL } from '../services/http';

const FALLBACK_PROCEDURES = [
    {
        id: 'xnsv-qd50',
        title: 'Giấy xác nhận sinh viên (QĐ 50/2026)',
        purpose: 'Xác nhận tình trạng học tập và thông tin học phí của sinh viên theo mẫu Quyết định 50/2026.',
        icon: 'fa-solid fa-id-card',
        steps: [
            { step: 1, role: 'Sinh viên', icon: 'fa-solid fa-user-graduate', action: 'Kiểm tra thông tin hồ sơ, điền đầy đủ nội dung biểu mẫu, xem trước PDF và ký xác nhận nộp trực tuyến.' },
            { step: 2, role: 'Chuyên viên phòng CTCT - QLSV - KN', icon: 'fa-solid fa-clipboard-check', action: 'Kiểm tra, đối chiếu thông tin sinh viên và chuyển trình lãnh đạo phòng.' },
            { step: 3, role: 'Trưởng phòng CTCT - QLSV - KN', icon: 'fa-solid fa-signature', action: 'Xem xét và thực hiện ký nháy điện tử trình Ban Giám hiệu.' },
            { step: 4, role: 'Ban Giám hiệu', icon: 'fa-solid fa-stamp', action: 'Ký số chính thức bằng VNPT SmartCA (PAdES) ban hành văn bản.' },
            { step: 5, role: 'Hệ thống', icon: 'fa-solid fa-qrcode', action: 'Tự động cấp số văn bản, gắn mã QR xác thực và gửi bản PDF ký số cho sinh viên.' },
        ],
    },
    {
        id: 'nvqs',
        title: 'Giấy xác nhận tạm hoãn nghĩa vụ quân sự',
        purpose: 'Xác nhận sinh viên đang theo học chính quy trong thời gian đào tạo chuẩn để nộp Ban CHQS địa phương.',
        icon: 'fa-solid fa-shield-halved',
        steps: [
            { step: 1, role: 'Sinh viên', icon: 'fa-solid fa-user-graduate', action: 'Khai báo thông tin, kiểm tra bản xem trước PDF và ký xác nhận nộp hồ sơ.' },
            { step: 2, role: 'Chuyên viên phòng CTCT - QLSV - KN', icon: 'fa-solid fa-clipboard-check', action: 'Đối chiếu tình trạng học tập và thời gian đào tạo chuẩn của sinh viên.' },
            { step: 3, role: 'Trưởng phòng CTCT - QLSV - KN', icon: 'fa-solid fa-signature', action: 'Kiểm tra và ký nháy điện tử.' },
            { step: 4, role: 'Ban Giám hiệu', icon: 'fa-solid fa-stamp', action: 'Ký số chính thức bằng VNPT SmartCA.' },
            { step: 5, role: 'Hệ thống', icon: 'fa-solid fa-qrcode', action: 'Cấp số văn bản, gắn mã QR xác thực và trả kết quả PDF ký số.' },
        ],
    },
    {
        id: 'nvqs-tre-han',
        title: 'Giấy xác nhận tạm hoãn NVQS (quá thời gian đào tạo chuẩn)',
        purpose: 'Dành cho sinh viên đang hoàn thiện chương trình học sau thời gian đào tạo chuẩn của khóa học.',
        icon: 'fa-solid fa-clock-rotate-left',
        steps: [
            { step: 1, role: 'Sinh viên', icon: 'fa-solid fa-user-graduate', action: 'Khai báo thông tin, ghi rõ lý do và thời gian dự kiến tốt nghiệp, xem trước PDF và xác nhận nộp.' },
            { step: 2, role: 'Chuyên viên phòng CTCT - QLSV - KN', icon: 'fa-solid fa-clipboard-check', action: 'Kiểm tra dữ liệu học vụ và trình lãnh đạo phòng.' },
            { step: 3, role: 'Trưởng phòng CTCT - QLSV - KN', icon: 'fa-solid fa-signature', action: 'Xem xét và ký nháy điện tử.' },
            { step: 4, role: 'Ban Giám hiệu', icon: 'fa-solid fa-stamp', action: 'Ký số chính thức bằng VNPT SmartCA.' },
            { step: 5, role: 'Hệ thống', icon: 'fa-solid fa-qrcode', action: 'Cấp số văn bản, gắn mã QR xác thực và trả kết quả PDF ký số.' },
        ],
    },
    {
        id: 'stem-pl1',
        title: 'Vay vốn STEM lần đầu — Phụ lục 1',
        purpose: 'Xác nhận sinh viên theo học ngành STEM đủ điều kiện vay vốn lần đầu theo quy định tại Ngân hàng CSXH.',
        icon: 'fa-solid fa-building-columns',
        steps: [
            { step: 1, role: 'Sinh viên', icon: 'fa-solid fa-user-graduate', action: 'Điền thông tin học lực/học phí, tải minh chứng học tập (bắt buộc với SV năm nhất), xem trước PDF và ký xác nhận.' },
            { step: 2, role: 'Chuyên viên phòng CTCT - QLSV - KN', icon: 'fa-solid fa-clipboard-check', action: 'Kiểm tra ngành STEM, minh chứng kết quả học tập và số tiền học phí.' },
            { step: 3, role: 'Trưởng phòng CTCT - QLSV - KN', icon: 'fa-solid fa-signature', action: 'Rà soát và ký nháy điện tử.' },
            { step: 4, role: 'Ban Giám hiệu', icon: 'fa-solid fa-stamp', action: 'Ký số chính thức bằng VNPT SmartCA.' },
            { step: 5, role: 'Hệ thống', icon: 'fa-solid fa-qrcode', action: 'Cấp số văn bản, gắn mã QR xác thực và trả kết quả PDF ký số.' },
        ],
    },
    {
        id: 'stem-pl2',
        title: 'Vay vốn STEM hằng năm — Phụ lục 2',
        purpose: 'Xác nhận sinh viên ngành STEM tiếp tục duy trì điều kiện học tập để giải ngân vốn vay hằng năm.',
        icon: 'fa-solid fa-file-invoice-dollar',
        steps: [
            { step: 1, role: 'Sinh viên', icon: 'fa-solid fa-user-graduate', action: 'Cập nhật trạng thái học tập, xác nhận điều kiện vay hằng năm, xem trước PDF và ký xác nhận.' },
            { step: 2, role: 'Chuyên viên phòng CTCT - QLSV - KN', icon: 'fa-solid fa-clipboard-check', action: 'Đối chiếu kết quả học tập và tình trạng vay vốn của sinh viên.' },
            { step: 3, role: 'Trưởng phòng CTCT - QLSV - KN', icon: 'fa-solid fa-signature', action: 'Kiểm tra và ký nháy điện tử.' },
            { step: 4, role: 'Ban Giám hiệu', icon: 'fa-solid fa-stamp', action: 'Ký số chính thức bằng VNPT SmartCA.' },
            { step: 5, role: 'Hệ thống', icon: 'fa-solid fa-qrcode', action: 'Cấp số văn bản, gắn mã QR xác thực và trả kết quả PDF ký số.' },
        ],
    },
];

const pickFormIcon = (name = '') => {
    const lower = String(name).toLowerCase();
    if (lower.includes('nvqs') || lower.includes('quân sự')) return 'fa-solid fa-shield-halved';
    if (lower.includes('stem') || lower.includes('vay vốn')) return 'fa-solid fa-building-columns';
    if (lower.includes('xác nhận')) return 'fa-solid fa-id-card';
    return 'fa-solid fa-file-signature';
};

const pickStepIcon = (role = '') => {
    const r = String(role).toLowerCase();
    if (r.includes('sinh viên')) return 'fa-solid fa-user-graduate';
    if (r.includes('chuyên viên')) return 'fa-solid fa-clipboard-check';
    if (r.includes('trưởng phòng') || r.includes('phó phòng')) return 'fa-solid fa-signature';
    if (r.includes('hiệu trưởng') || r.includes('ban giám hiệu')) return 'fa-solid fa-stamp';
    if (r.includes('hệ thống')) return 'fa-solid fa-qrcode';
    return 'fa-solid fa-user-check';
};

const describeStepAction = (step, isLastApproval) => {
    const roleLabel = String(step.roleLabel || step.stepName || '').toLowerCase();
    const deadlineText = step.deadlineDays ? ` (Thời hạn xử lý: ${step.deadlineDays} ngày làm việc)` : '';
    if (roleLabel.includes('chuyên viên')) {
        return `Kiểm tra thông tin hồ sơ, đối chiếu minh chứng và trình duyệt bước tiếp theo.${deadlineText}`;
    }
    if (step.signatureMode === 'official' || isLastApproval || roleLabel.includes('hiệu trưởng')) {
        return `Phê duyệt và ký số chính thức bằng VNPT SmartCA (PAdES) ban hành văn bản.${deadlineText}`;
    }
    if (step.signatureMode === 'initial' || roleLabel.includes('trưởng phòng') || roleLabel.includes('phó phòng')) {
        return `Xem xét nội dung hồ sơ và thực hiện ký nháy điện tử trình lãnh đạo phê duyệt.${deadlineText}`;
    }
    return `Xem xét, kiểm tra và phê duyệt hồ sơ theo thẩm quyền.${deadlineText}`;
};

export default function Procedures({ setCurrentPage }) {
    const branding = useBranding();
    const [searchQuery, setSearchQuery] = useState('');
    const [procedures, setProcedures] = useState(FALLBACK_PROCEDURES);
    const [loading, setLoading] = useState(true);
    const [expandedCard, setExpandedCard] = useState(null);

    useEffect(() => {
        let cancelled = false;

        (async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/import-forms?limit=100`);
                const json = await res.json();
                const forms = Array.isArray(json?.data) ? json.data : [];
                if (!forms.length || cancelled) return;

                const built = await Promise.all(
                    forms.map(async (form) => {
                        let approvalSteps = [];
                        try {
                            const sRes = await fetch(`${API_BASE_URL}/workflows/forms/${encodeURIComponent(form._id)}/steps`);
                            if (sRes.ok) {
                                const sJson = await sRes.json();
                                if (Array.isArray(sJson?.data)) approvalSteps = sJson.data;
                            }
                        } catch {
                            // giữ danh sách bước rỗng nếu chưa có
                        }

                        const steps = [
                            {
                                step: 1,
                                role: 'Sinh viên',
                                icon: 'fa-solid fa-user-graduate',
                                action: 'Kiểm tra dữ liệu cá nhân, điền thông tin còn thiếu, tải minh chứng (nếu biểu mẫu yêu cầu), xem trước PDF và ký xác nhận nộp trực tuyến.',
                            },
                            ...approvalSteps.map((s, idx) => {
                                const roleText = s.stepName || s.roleLabel || 'Cán bộ xử lý';
                                return {
                                    step: idx + 2,
                                    role: roleText,
                                    icon: pickStepIcon(roleText),
                                    action: describeStepAction(s, idx === approvalSteps.length - 1),
                                };
                            }),
                            {
                                step: approvalSteps.length + 2,
                                role: 'Hệ thống',
                                icon: 'fa-solid fa-qrcode',
                                action: 'Tự động cấp số văn bản (X.Y – Z), gắn mã QR xác thực bản ký số gốc và thông báo để sinh viên tải kết quả.',
                            },
                        ];

                        return {
                            id: form._id,
                            title: form.tenDon,
                            purpose:
                                form.description ||
                                (form.maVietTat
                                    ? `Biểu mẫu hành chính điện tử (mã văn bản: ${form.maVietTat}) giải quyết trực tuyến tại ${branding.unitShort || 'Phòng CTCT-QLSV-KN'}.`
                                    : `Biểu mẫu hành chính điện tử giải quyết trực tuyến tại ${branding.unitShort || 'Phòng CTCT-QLSV-KN'}.`),
                            icon: pickFormIcon(form.tenDon),
                            steps,
                        };
                    }),
                );

                if (!cancelled && built.length > 0) {
                    setProcedures(built);
                    setExpandedCard((prev) => prev || built[0].id);
                }
            } catch (err) {
                console.error(err);
                if (!cancelled) {
                    setExpandedCard((prev) => prev || FALLBACK_PROCEDURES[0].id);
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [branding.unitShort]);

    const toggleCard = (id) => {
        setExpandedCard(expandedCard === id ? null : id);
    };

    const filteredProcedures = procedures.filter((proc) => {
        const query = searchQuery.toLowerCase().trim();
        if (!query) return true;

        const matchTitle = proc.title.toLowerCase().includes(query);
        const matchPurpose = proc.purpose.toLowerCase().includes(query);
        const matchSteps = proc.steps.some(
            (step) =>
                step.role.toLowerCase().includes(query) ||
                step.action.toLowerCase().includes(query),
        );

        return matchTitle || matchPurpose || matchSteps;
    });

    const getRoleClass = (role) => {
        const r = String(role || '').toLowerCase();
        if (r.includes('sinh viên')) return 'role-student';
        if (r.includes('phụ huynh')) return 'role-parent';
        if (r.includes('chuyên viên') || r.includes('phòng ctct') || r.includes('p.ctct') || r.includes('trưởng phòng') || r.includes('phó phòng')) {
            return 'role-office';
        }
        if (r.includes('ban giám hiệu') || r.includes('hiệu trưởng')) return 'role-bgh';
        if (r.includes('hệ thống')) return 'role-bank';
        if (r.includes('khoa')) return 'role-department';
        return 'role-default';
    };

    return (
        <div className="guide-page-container">
            <div className="guide-breadcrumbs-wrapper">
                <div className="guide-breadcrumbs">
                    <HomeBackButton setCurrentPage={setCurrentPage} />
                </div>
            </div>

            <div className="guide-hero-banner">
                <div className="guide-banner-content">
                    <span className="guide-badge-pill">
                        <i className="fa-solid fa-diagram-project"></i> Sơ đồ ký duyệt hành chính
                    </span>
                    <h2 className="guide-banner-title">Quy Trình &amp; Luồng Ký Số Biểu Mẫu</h2>
                    <p className="guide-banner-desc">
                        Chi tiết luồng nộp đơn, xác nhận sinh viên, kiểm tra và ký duyệt chữ ký số qua từng bước của {branding.unitFull} và Ban Giám hiệu cho từng loại thủ tục.
                    </p>
                </div>
            </div>

            <div className="guide-controls-section" style={{ justifyContent: 'flex-end' }}>
                <div className="guide-search-wrapper" style={{ maxWidth: '100%' }}>
                    <i className="fa-solid fa-magnifying-glass guide-search-icon"></i>
                    <input
                        type="text"
                        className="guide-search-input"
                        placeholder="Tìm kiếm nhanh quy trình biểu mẫu (ví dụ: xác nhận sinh viên, NVQS, vay vốn STEM)..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    {searchQuery && (
                        <button type="button" className="guide-search-clear" onClick={() => setSearchQuery('')}>
                            <i className="fa-solid fa-circle-xmark"></i>
                        </button>
                    )}
                </div>
            </div>

            <div className="guide-main-content">
                <div className="guide-procedures-list">
                    {loading ? (
                        <div className="guide-empty-state">
                            <i className="fa-solid fa-spinner fa-spin"></i>
                            <h3>Đang tải quy trình biểu mẫu...</h3>
                        </div>
                    ) : filteredProcedures.length > 0 ? (
                        filteredProcedures.map((proc) => {
                            const isExpanded = expandedCard === proc.id;
                            return (
                                <div key={proc.id} className={`guide-procedure-card ${isExpanded ? 'expanded' : ''}`}>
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

                                    {isExpanded && (
                                        <div className="guide-card-body">
                                            <h4 className="guide-workflow-title">
                                                <i className="fa-solid fa-square-share-nodes"></i> Sơ đồ luồng ký duyệt hành chính ({proc.steps.length} bước)
                                            </h4>

                                            <div className="guide-timeline">
                                                {proc.steps.map((s, idx) => (
                                                    <div key={s.step} className="guide-timeline-item">
                                                        {idx < proc.steps.length - 1 && <div className="guide-timeline-line"></div>}

                                                        <div className={`guide-timeline-node ${getRoleClass(s.role)}`}>
                                                            <i className={s.icon}></i>
                                                            <span className="guide-node-number">{s.step}</span>
                                                        </div>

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
                            <p>Thử tìm kiếm với từ khóa khác như: xác nhận sinh viên, NVQS, vay vốn STEM...</p>
                        </div>
                    )}
                </div>
            </div>

            <div className="guide-support-footer">
                <div className="guide-support-card">
                    <div className="guide-support-icon">
                        <i className="fa-solid fa-headset"></i>
                    </div>
                    <div className="guide-support-info">
                        <h4>Cần hỗ trợ thêm?</h4>
                        <p>Nếu có bất kỳ thắc mắc hoặc lỗi kỹ thuật phát sinh trong quá trình nộp và ký số trực tuyến, vui lòng liên hệ {branding.unitFull} hoặc gửi email hỗ trợ.</p>
                    </div>
                    <a href={`mailto:${branding.email}`} className="btn btn-primary guide-support-btn">
                        <i className="fa-solid fa-envelope"></i> Gửi phản hồi
                    </a>
                </div>
            </div>
        </div>
    );
}
