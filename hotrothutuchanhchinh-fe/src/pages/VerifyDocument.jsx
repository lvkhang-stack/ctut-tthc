import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../services/http';
import PdfPreview from '../components/PdfPreview';

const formatDateTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
};

const formatDateOnly = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('vi-VN');
};

export default function VerifyDocument({ token, onGoHome }) {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [info, setInfo] = useState(null);
    const [pdfBlob, setPdfBlob] = useState(null);
    const [pdfLoading, setPdfLoading] = useState(false);

    const apiOrigin = API_BASE_URL.replace(/\/api\/v1\/?$/, '');

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            setLoading(true);
            setError('');
            setInfo(null);
            setPdfBlob(null);
            try {
                const res = await fetch(`${API_BASE_URL}/public/verify/${encodeURIComponent(token || '')}`);
                const payload = await res.json().catch(() => ({}));
                if (!res.ok || !payload?.success) {
                    throw new Error(payload?.message || 'Không tìm thấy văn bản tương ứng với mã xác thực.');
                }
                if (!cancelled) {
                    setInfo(payload.data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err?.message || 'Không thể tra cứu thông tin xác thực văn bản.');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        if (token) {
            void load();
        } else {
            setLoading(false);
            setError('Thiếu mã xác thực văn bản.');
        }
        return () => {
            cancelled = true;
        };
    }, [token]);

    const pdfUrl = info?.pdfPath ? `${apiOrigin}${info.pdfPath}` : '';
    const downloadUrl = info?.downloadPath ? `${apiOrigin}${info.downloadPath}` : '';

    useEffect(() => {
        if (!info?.valid || !pdfUrl) {
            setPdfBlob(null);
            return undefined;
        }
        let cancelled = false;
        setPdfLoading(true);
        fetch(pdfUrl)
            .then((res) => (res.ok ? res.blob() : null))
            .then((blob) => {
                if (!cancelled && blob && blob.size > 0) setPdfBlob(blob);
            })
            .catch(() => {
                if (!cancelled) setPdfBlob(null);
            })
            .finally(() => {
                if (!cancelled) setPdfLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [info?.valid, pdfUrl]);

    return (
        <main className="main-container verify-main">
            <div className="verify-card">
                <div className="verify-header">
                    <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', opacity: 0.85 }}>
                            Trường Đại học Kỹ thuật - Công nghệ Cần Thơ
                        </div>
                        <h1 className="verify-title">
                            Xác thực văn bản điện tử ký số
                        </h1>
                    </div>
                    {onGoHome && (
                        <button
                            type="button"
                            onClick={onGoHome}
                            className="verify-home-btn"
                        >
                            Về Cổng dịch vụ sinh viên
                        </button>
                    )}
                </div>

                <div className="verify-body">
                    {loading && (
                        <div style={{ textAlign: 'center', padding: '48px 16px', color: '#475569' }}>
                            <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: 26, marginBottom: 12, color: '#1d5bbf' }} />
                            <div>Đang đối chiếu dữ liệu văn bản điện tử...</div>
                        </div>
                    )}

                    {!loading && error && (
                        <div
                            style={{
                                background: '#fef2f2',
                                border: '1px solid #fecaca',
                                color: '#991b1b',
                                borderRadius: 12,
                                padding: '20px 22px',
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 12,
                            }}
                        >
                            <i className="fa-solid fa-circle-xmark" style={{ fontSize: 22, marginTop: 2 }} />
                            <div>
                                <div style={{ fontWeight: 700, fontSize: 16 }}>Không thể xác thực văn bản</div>
                                <div style={{ marginTop: 4, fontSize: 14 }}>{error}</div>
                            </div>
                        </div>
                    )}

                    {!loading && info && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                            <div
                                className="verify-status-banner"
                                style={{
                                    background: info.valid ? '#f0fdf4' : '#fff7ed',
                                    border: `1px solid ${info.valid ? '#86efac' : '#fdba74'}`,
                                    color: info.valid ? '#166534' : '#9a3412',
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0, flex: '1 1 260px' }}>
                                    <i
                                        className={info.valid ? 'fa-solid fa-circle-check' : 'fa-solid fa-triangle-exclamation'}
                                        style={{ fontSize: 22, flexShrink: 0, marginTop: 2 }}
                                    />
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ fontWeight: 700, fontSize: 15.5, lineHeight: 1.4 }}>
                                            {info.valid
                                                ? 'Văn bản hợp lệ — Do Trường Đại học Kỹ thuật - Công nghệ Cần Thơ ban hành'
                                                : 'Văn bản chưa ban hành hoàn tất hoặc đã bị hủy'}
                                        </div>
                                        {info.documentNumber && (
                                            <div style={{ fontSize: 14, marginTop: 4, wordBreak: 'break-word' }}>
                                                Số văn bản: <strong style={{ fontFamily: 'monospace', fontSize: 15 }}>{info.documentNumber}</strong>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {info.valid && downloadUrl && (
                                    <a
                                        href={downloadUrl}
                                        download
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="verify-download-btn"
                                    >
                                        <i className="fa-solid fa-download" />
                                        Tải bản PDF ký số gốc
                                    </a>
                                )}
                            </div>

                            <div className="verify-info-grid">
                                <div>
                                    <span style={{ color: '#64748b' }}>Loại văn bản:</span>
                                    <div style={{ fontWeight: 600, color: '#0f172a', marginTop: 2 }}>{info.formName}</div>
                                </div>
                                <div>
                                    <span style={{ color: '#64748b' }}>Sinh viên:</span>
                                    <div style={{ fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                                        {info.studentName}
                                        {info.studentCode ? ` (${info.studentCode})` : ''}
                                    </div>
                                </div>
                                <div>
                                    <span style={{ color: '#64748b' }}>Ngày ban hành:</span>
                                    <div style={{ fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                                        {formatDateTime(info.issuedAt)}
                                    </div>
                                </div>
                                <div>
                                    <span style={{ color: '#64748b' }}>Giá trị sử dụng:</span>
                                    <div style={{ fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                                        {info.expiresAt
                                            ? `${info.validityDays} ngày (đến ${formatDateOnly(info.expiresAt)})`
                                            : 'Theo quy định hiện hành'}
                                    </div>
                                </div>
                            </div>

                            {Array.isArray(info.signers) && info.signers.length > 0 && (
                                <div
                                    style={{
                                        border: '1px solid #e2e8f0',
                                        borderRadius: 12,
                                        padding: 16,
                                    }}
                                >
                                    <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a', marginBottom: 10 }}>
                                        Thông tin chữ ký số trên văn bản
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {info.signers.map((sig, idx) => (
                                            <div
                                                key={idx}
                                                style={{
                                                    display: 'flex',
                                                    flexWrap: 'wrap',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    gap: 8,
                                                    padding: '10px 12px',
                                                    borderRadius: 8,
                                                    background: '#f8fafc',
                                                    border: '1px solid #e2e8f0',
                                                    fontSize: 13.5,
                                                }}
                                            >
                                                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px' }}>
                                                    <span>
                                                        <strong style={{ color: '#0f172a' }}>{sig.fullName}</strong>
                                                        {sig.roleLabel ? ` — ${sig.roleLabel}` : ''}
                                                    </span>
                                                    <span
                                                        style={{
                                                            padding: '2px 8px',
                                                            borderRadius: 999,
                                                            background: '#dbeafe',
                                                            color: '#1e40af',
                                                            fontSize: 12,
                                                            fontWeight: 600,
                                                        }}
                                                    >
                                                        {sig.signatureType}
                                                    </span>
                                                </div>
                                                <div style={{ color: '#475569', fontSize: 12.5 }}>
                                                    {sig.providerLabel} · {formatDateTime(sig.signedAt)}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <div style={{ marginTop: 10, fontSize: 12.5, color: '#64748b' }}>
                                        Có thể tải bản PDF ký số gốc ở trên và đối chiếu chứng thư số tại cổng Trung tâm Chứng thực điện tử Quốc gia:{' '}
                                        <a href="https://neac.gov.vn" target="_blank" rel="noopener noreferrer" style={{ color: '#1d5bbf', fontWeight: 600 }}>
                                            neac.gov.vn
                                        </a>
                                    </div>
                                </div>
                            )}

                            {info.valid && pdfUrl && (
                                <div>
                                    <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a', marginBottom: 8 }}>
                                        Bản PDF đã ký số gốc
                                    </div>
                                    <div style={{ border: '1px solid #cbd5e1', borderRadius: 12, overflow: 'hidden', background: '#f1f5f9', minHeight: 420 }}>
                                        {pdfLoading ? (
                                            <div style={{ textAlign: 'center', padding: '64px 16px', color: '#475569' }}>
                                                <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: 24, marginBottom: 10, color: '#1d5bbf' }} />
                                                <div>Đang tải bản PDF ký số...</div>
                                            </div>
                                        ) : pdfBlob ? (
                                            <PdfPreview blob={pdfBlob} />
                                        ) : (
                                            <div style={{ textAlign: 'center', padding: '48px 16px', color: '#475569' }}>
                                                <p style={{ marginBottom: 12 }}>Không thể hiển thị trực tiếp bản PDF trên trình duyệt này.</p>
                                                <a href={downloadUrl || pdfUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                                                    <i className="fa-solid fa-download" />
                                                    Tải bản PDF ký số gốc
                                                </a>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </main>
    );
}
