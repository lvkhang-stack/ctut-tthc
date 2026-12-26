import React, { useEffect, useRef, useState } from 'react';
import { authApi } from '../services/authApi';
import { submissionsApi } from '../services/submissionsApi';
import { clearSession } from '../services/http';
import { tokenStorage } from '../services/tokenStorage';
import HomeBackButton from '../components/HomeBackButton';
import PdfViewerModal from '../components/PdfViewerModal';
import { useLiveRefresh } from '../hooks/useLiveRefresh';

const mapStatus = (trangThai, progress) => {
    if (trangThai === 'tre_han') return 'Trễ hạn';
    if (trangThai === 'cho_duyet') return 'Đang xử lý';
    if (trangThai === 'da_duyet') return 'Hoàn tất';
    if (trangThai === 'tu_choi') return 'Bị từ chối';
    if (trangThai === 'da_huy') return 'Đã rút';
    if (trangThai === 'nhap') return 'Cần chỉnh sửa';
    return progress?.statusDisplay || 'Đang xử lý';
};

const resolveStepDisplay = (form) => {
    if (form.trangThai === 'da_duyet') return 'Đã ban hành';
    if (form.trangThai === 'tu_choi') return 'Đã kết thúc';
    if (form.trangThai === 'da_huy') return 'Sinh viên đã rút';
    if (form.trangThai === 'nhap') return 'Chờ sinh viên chỉnh sửa';
    return form.currentStepName || 'Đang tiếp nhận';
};

const isAuthError = (message = '') =>
    /token|đăng nhập|unauthorized|hết hạn|phiên/i.test(String(message));

export default function Search({ setCurrentPage, setSelectedSubmissionId, showAlert }) {
    const [recordId, setRecordId] = useState('');
    const [docType, setDocType] = useState('ALL');
    const [status, setStatus] = useState('ALL');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');

    const PAGE_SIZE = 10;
    const [forms, setForms] = useState([]);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [viewingId, setViewingId] = useState(null);
    const [downloadingId, setDownloadingId] = useState(null);
    const [pdfModal, setPdfModal] = useState({ open: false, loading: false, blob: null, title: '', fileName: '' });
    const pdfFetchSeqRef = useRef(0);
    const [errorMessage, setErrorMessage] = useState('');
    const [reloadKey, setReloadKey] = useState(0);

    const redirectToLogin = (message) => {
        clearSession();
        showAlert?.(
            'Phiên đăng nhập hết hạn',
            message || 'Vui lòng đăng nhập lại để xem hồ sơ đã nộp.',
            'warning',
            () => setCurrentPage('login'),
        );
    };

    const loadList = async ({ silent } = {}) => {
        if (!silent) {
            setLoading(true);
            setErrorMessage('');
        }
        try {
            await authApi.ensureValidSession();
            const result = await submissionsApi.listMine({ page: 1, limit: 100 });
            const mappedData = (result.data || []).map((item) => ({
                id: item._id,
                shortCode: String(item._id).slice(-8).toUpperCase(),
                documentNumber: item.documentNumber || '',
                type: String(item.tenDon || '').replace(/\.pdf$/i, ''),
                date: item.createdAt,
                dateDisplay: new Date(item.createdAt).toLocaleString('vi-VN'),
                status: mapStatus(item.trangThai, item.progress),
                trangThai: item.trangThai,
                currentStepName: item.progress?.currentStepName || '',
                fileUrl: item.duongDanFile,
                fileMimeType: item.fileMimeType,
            }));

            setForms(mappedData);
        } catch (err) {
            console.error(err);
            if (silent) return;
            setForms([]);
            const message = err.message || 'Không tải được danh sách hồ sơ';
            if (isAuthError(message) || !tokenStorage.getAccessToken()) {
                redirectToLogin(message);
            } else {
                setErrorMessage(message);
            }
        } finally {
            if (!silent) setLoading(false);
        }
    };

    useLiveRefresh(() => loadList({ silent: true }));

    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (cancelled) return;
            await loadList();
        })();
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reloadKey]);

    const filteredForms = forms.filter((form) => {
        const q = recordId.trim().toLowerCase();
        if (q) {
            const haystack = `${form.id} ${form.shortCode} ${form.type} ${form.documentNumber} ${form.currentStepName}`.toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        if (docType !== 'ALL' && form.type !== docType) return false;
        if (status !== 'ALL') {
            if (form.trangThai !== status) return false;
        }

        if (form.date) {
            const formTime = new Date(form.date).getTime();
            if (dateFrom) {
                const from = new Date(`${dateFrom}T00:00:00`);
                if (formTime < from.getTime()) return false;
            }
            if (dateTo) {
                const end = new Date(`${dateTo}T23:59:59.999`);
                if (formTime > end.getTime()) return false;
            }
        }

        return true;
    });

    const totalPages = Math.max(1, Math.ceil(filteredForms.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const pagedForms = filteredForms.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

    const handleReset = () => {
        setRecordId('');
        setDocType('ALL');
        setStatus('ALL');
        setDateFrom('');
        setDateTo('');
        setPage(1);
    };

    const getStatusClass = (trangThai, recordStatus) => {
        if (trangThai === 'da_duyet' || recordStatus.includes('Đã phê duyệt') || recordStatus.includes('hoàn tất')) {
            return 'status-approved';
        }
        if (
            trangThai === 'tu_choi' ||
            trangThai === 'da_huy' ||
            trangThai === 'tre_han' ||
            recordStatus.includes('từ chối') ||
            recordStatus.includes('Đã rút') ||
            recordStatus.includes('trễ hạn')
        ) {
            return 'status-rejected';
        }
        if (trangThai === 'nhap' || recordStatus.includes('chỉnh sửa')) {
            return 'status-waiting';
        }
        return 'status-processing';
    };

    const handleViewProgress = (form) => {
        setSelectedSubmissionId?.(form.id);
        setCurrentPage('submission');
    };

    const fetchLatestPdfBlob = async (form) => {
        await authApi.ensureValidSession();
        let fileUrl = form.fileUrl;
        try {
            const latest = await submissionsApi.getById(form.id);
            if (latest?.duongDanFile) fileUrl = latest.duongDanFile;
        } catch {
            // fallback URL trong danh sách
        }
        const blob = await submissionsApi.viewFileBlob(fileUrl);
        return blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
    };

    const handleViewFile = async (form, event) => {
        event?.preventDefault?.();
        event?.stopPropagation?.();

        if (!form.fileUrl) {
            showAlert?.('Thông báo', 'Hồ sơ này chưa có tệp PDF để xem', 'warning');
            return;
        }

        const seq = ++pdfFetchSeqRef.current;
        setViewingId(form.id);
        setPdfModal({
            open: true,
            loading: true,
            blob: null,
            title: `${form.shortCode} — ${form.type}`,
            fileName: `${form.type}-${form.shortCode}.pdf`,
        });

        try {
            const pdfBlob = await fetchLatestPdfBlob(form);
            if (seq !== pdfFetchSeqRef.current) return;
            setPdfModal((prev) => ({ ...prev, loading: false, blob: pdfBlob }));
        } catch (err) {
            if (seq !== pdfFetchSeqRef.current) return;
            setPdfModal({ open: false, loading: false, blob: null, title: '', fileName: '' });
            const message = err.message || 'Không thể mở file hồ sơ';
            if (isAuthError(message)) {
                redirectToLogin(message);
            } else {
                showAlert?.('Lỗi', message, 'error');
            }
        } finally {
            if (seq === pdfFetchSeqRef.current) setViewingId(null);
        }
    };

    const handleDownloadFile = async (form, event) => {
        event?.preventDefault?.();
        event?.stopPropagation?.();

        if (!form.fileUrl) {
            showAlert?.('Thông báo', 'Hồ sơ này chưa có tệp PDF để xem', 'warning');
            return;
        }

        try {
            setDownloadingId(form.id);
            const pdfBlob = await fetchLatestPdfBlob(form);
            const objectUrl = URL.createObjectURL(pdfBlob);
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = `${form.type}-${form.shortCode}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
        } catch (err) {
            const message = err.message || 'Không thể tải file hồ sơ';
            if (isAuthError(message)) {
                redirectToLogin(message);
            } else {
                showAlert?.('Lỗi', message, 'error');
            }
        } finally {
            setDownloadingId(null);
        }
    };

    const closePdfModal = () => {
        pdfFetchSeqRef.current += 1;
        setViewingId(null);
        setPdfModal({ open: false, loading: false, blob: null, title: '', fileName: '' });
    };

    const docTypeOptions = Array.from(new Set(forms.map((f) => f.type).filter(Boolean)));
    const hasActiveFilters = Boolean(recordId.trim() || docType !== 'ALL' || status !== 'ALL' || dateFrom || dateTo);

    return (
        <main className="page-content-wrapper">
            <div className="content-container">
                <nav className="breadcrumbs-nav" id="breadcrumbs_172_538">
                    <HomeBackButton setCurrentPage={setCurrentPage} />
                </nav>

                <div className="page-main-header">
                    <h1 className="page-title-text" id="title_172_549">
                        TRA CỨU HỒ SƠ CỦA TÔI
                    </h1>
                    <div className="underline-decor left-align"></div>
                </div>

                <section className="filter-board-card" id="frame_184_635">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                        <h3 className="filter-board-title" id="title_184_639" style={{ margin: 0 }}>
                            BỘ LỌC TRA CỨU
                        </h3>
                        <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                            Tìm thấy <strong>{filteredForms.length}</strong> / {forms.length} hồ sơ
                        </span>
                    </div>

                    <form onSubmit={(e) => e.preventDefault()} className="filter-form-grid">
                        <div className="form-group-filter">
                            <label htmlFor="filterRecordId">Từ khóa</label>
                            <input
                                type="text"
                                id="filterRecordId"
                                className="filter-control"
                                placeholder="Nhập mã hồ sơ, số văn bản, tên thủ tục..."
                                value={recordId}
                                onChange={(e) => {
                                    setRecordId(e.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>

                        <div className="form-group-filter">
                            <label htmlFor="filterDocType">Loại thủ tục</label>
                            <select
                                id="filterDocType"
                                className="filter-control-select"
                                value={docType}
                                onChange={(e) => {
                                    setDocType(e.target.value);
                                    setPage(1);
                                }}
                            >
                                <option value="ALL">Tất cả thủ tục</option>
                                {docTypeOptions.map((type) => (
                                    <option key={type} value={type}>
                                        {type}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="form-group-filter">
                            <label htmlFor="filterStatus">Trạng thái</label>
                            <select
                                id="filterStatus"
                                className="filter-control-select"
                                value={status}
                                onChange={(e) => {
                                    setStatus(e.target.value);
                                    setPage(1);
                                }}
                            >
                                <option value="ALL">Tất cả trạng thái</option>
                                <option value="cho_duyet">Đang xử lý</option>
                                <option value="da_duyet">Hoàn tất</option>
                                <option value="nhap">Cần chỉnh sửa</option>
                                <option value="tre_han">Trễ hạn</option>
                                <option value="tu_choi">Bị từ chối</option>
                                <option value="da_huy">Đã rút</option>
                            </select>
                        </div>

                        <div className="form-group-filter">
                            <label htmlFor="filterDateFrom">Từ ngày</label>
                            <input
                                type="date"
                                id="filterDateFrom"
                                className="filter-control"
                                value={dateFrom}
                                max={dateTo || undefined}
                                onChange={(e) => {
                                    setDateFrom(e.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>

                        <div className="form-group-filter">
                            <label htmlFor="filterDateTo">Đến ngày</label>
                            <input
                                type="date"
                                id="filterDateTo"
                                className="filter-control"
                                value={dateTo}
                                min={dateFrom || undefined}
                                onChange={(e) => {
                                    setDateTo(e.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>

                        <div className="filter-action-group">
                            <button
                                type="button"
                                onClick={handleReset}
                                disabled={!hasActiveFilters}
                                id="btnResetFilters"
                                className="btn btn-secondary btn-search-reset"
                            >
                                <i className="fa-solid fa-arrow-rotate-left"></i> Đặt lại bộ lọc
                            </button>
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => {
                                    setPage(1);
                                    setReloadKey((k) => k + 1);
                                }}
                                className="btn btn-primary btn-search-submit"
                            >
                                <i className={`fa-solid fa-rotate ${loading ? 'fa-spin' : ''}`}></i>{' '}
                                {loading ? 'Đang tải...' : 'Làm mới'}
                            </button>
                        </div>
                    </form>
                </section>

                {errorMessage && (
                    <div className="no-results-alert" style={{ marginBottom: 16 }}>
                        <p>{errorMessage}</p>
                    </div>
                )}

                <section className="results-table-card">
                    <div className="table-responsive-wrapper">
                        <table className="records-data-table">
                            <thead>
                                <tr>
                                    <th style={{ width: '64px', textAlign: 'center' }}>STT</th>
                                    <th style={{ width: '155px' }}>Mã hồ sơ</th>
                                    <th>Loại thủ tục</th>
                                    <th style={{ width: '165px' }}>Thời gian nộp</th>
                                    <th style={{ width: '145px', textAlign: 'center' }}>Trạng thái</th>
                                    <th style={{ width: '220px', textAlign: 'center' }}>Tiến độ xử lý</th>
                                    <th style={{ width: '250px', textAlign: 'center' }}>Thao tác</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={7} style={{ textAlign: 'center', padding: 28 }}>
                                            <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 8 }}></i>
                                            Đang tải danh sách hồ sơ...
                                        </td>
                                    </tr>
                                ) : (
                                    pagedForms.map((form, index) => (
                                        <tr
                                            key={form.id}
                                            className="table-row-clickable"
                                            onClick={() => handleViewProgress(form)}
                                        >
                                            <td style={{ textAlign: 'center', fontWeight: 600 }}>
                                                {(safePage - 1) * PAGE_SIZE + index + 1}
                                            </td>
                                            <td>
                                                <div style={{ fontWeight: 700, color: 'var(--color-primary-dark)', fontFamily: 'monospace' }}>
                                                    {form.shortCode}
                                                </div>
                                                {form.documentNumber && (
                                                    <div style={{ fontSize: '0.75rem', color: '#0369a1', fontFamily: 'monospace', marginTop: 2 }}>
                                                        Số: {form.documentNumber}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ fontWeight: 500 }}>{form.type}</td>
                                            <td style={{ color: 'var(--color-gray)', fontSize: '0.88rem' }}>
                                                {form.dateDisplay}
                                            </td>
                                            <td style={{ textAlign: 'center' }}>
                                                <span className={`status-badge-pill ${getStatusClass(form.trangThai, form.status)}`}>
                                                    {form.status}
                                                </span>
                                            </td>
                                            <td style={{ textAlign: 'center', color: '#475569', fontSize: '0.85rem' }}>
                                                {resolveStepDisplay(form)}
                                            </td>
                                            <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                                                <div className="search-row-actions">
                                                    <button
                                                        type="button"
                                                        className="search-action-btn"
                                                        onClick={() => handleViewProgress(form)}
                                                    >
                                                        <i className="fa-solid fa-route"></i> Tiến độ
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="search-action-btn"
                                                        disabled={viewingId === form.id || !form.fileUrl}
                                                        onClick={(e) => handleViewFile(form, e)}
                                                    >
                                                        <i className={`fa-solid ${viewingId === form.id ? 'fa-spinner fa-spin' : 'fa-eye'}`}></i>{' '}
                                                        {viewingId === form.id ? 'Đang mở...' : 'Xem PDF'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="search-action-btn"
                                                        disabled={downloadingId === form.id || !form.fileUrl}
                                                        onClick={(e) => handleDownloadFile(form, e)}
                                                    >
                                                        <i className={`fa-solid ${downloadingId === form.id ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>{' '}
                                                        {downloadingId === form.id ? 'Đang tải...' : 'Tải'}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Mobile card list (<= 768px) */}
                    <div className="search-mobile-cards">
                        {loading ? (
                            <div className="search-mobile-loading">
                                <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 8 }}></i>
                                Đang tải danh sách hồ sơ...
                            </div>
                        ) : (
                            pagedForms.map((form) => (
                                <div
                                    key={form.id}
                                    className="search-mobile-card"
                                    onClick={() => handleViewProgress(form)}
                                >
                                    <div className="search-mobile-card-top">
                                        <div style={{ minWidth: 0 }}>
                                            <div className="search-mobile-code">{form.shortCode}</div>
                                            {form.documentNumber && (
                                                <div className="search-mobile-docno">Số: {form.documentNumber}</div>
                                            )}
                                        </div>
                                        <span className={`status-badge-pill ${getStatusClass(form.trangThai, form.status)}`}>
                                            {form.status}
                                        </span>
                                    </div>
                                    <div className="search-mobile-type">{form.type}</div>
                                    <div className="search-mobile-meta">
                                        <span>
                                            <i className="fa-regular fa-clock"></i> {form.dateDisplay}
                                        </span>
                                        <span>
                                            <i className="fa-solid fa-list-check"></i> {resolveStepDisplay(form)}
                                        </span>
                                    </div>
                                    <div
                                        className="search-mobile-actions"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <button
                                            type="button"
                                            className="search-action-btn"
                                            onClick={() => handleViewProgress(form)}
                                        >
                                            <i className="fa-solid fa-route"></i> Tiến độ
                                        </button>
                                        <button
                                            type="button"
                                            className="search-action-btn"
                                            disabled={viewingId === form.id || !form.fileUrl}
                                            onClick={(e) => handleViewFile(form, e)}
                                        >
                                            <i className={`fa-solid ${viewingId === form.id ? 'fa-spinner fa-spin' : 'fa-eye'}`}></i>{' '}
                                            {viewingId === form.id ? 'Đang mở...' : 'Xem PDF'}
                                        </button>
                                        <button
                                            type="button"
                                            className="search-action-btn"
                                            disabled={downloadingId === form.id || !form.fileUrl}
                                            onClick={(e) => handleDownloadFile(form, e)}
                                        >
                                            <i className={`fa-solid ${downloadingId === form.id ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>{' '}
                                            {downloadingId === form.id ? 'Đang tải...' : 'Tải'}
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>

                    {!loading && filteredForms.length === 0 && !errorMessage && (
                        <div id="noResultsMessage" className="no-results-alert">
                            <i className="fa-regular fa-folder-open empty-icon"></i>
                            <p>Không tìm thấy hồ sơ nào phù hợp với bộ lọc tìm kiếm.</p>
                        </div>
                    )}

                    {totalPages > 1 && (
                        <div className="pagination-footer-row" id="group_184_741">
                            <span className="pagination-text">Trang</span>
                            <div className="pagination-pages">
                                {[...Array(totalPages)].map((_, index) => (
                                    <button
                                        key={index + 1}
                                        type="button"
                                        className={`page-num ${safePage === index + 1 ? 'active' : ''}`}
                                        onClick={() => setPage(index + 1)}
                                    >
                                        {index + 1}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </section>
            </div>

            <PdfViewerModal
                open={pdfModal.open}
                loading={pdfModal.loading}
                blob={pdfModal.blob}
                title={pdfModal.title}
                fileName={pdfModal.fileName}
                onClose={closePdfModal}
            />
        </main>
    );
}
