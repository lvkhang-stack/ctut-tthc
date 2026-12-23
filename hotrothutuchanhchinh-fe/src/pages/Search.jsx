import React, { useEffect, useState } from 'react';
import { authApi } from '../services/authApi';
import { submissionsApi } from '../services/submissionsApi';
import { clearSession } from '../services/http';
import { tokenStorage } from '../services/tokenStorage';
import HomeBackButton from '../components/HomeBackButton';
import { useLiveRefresh } from '../hooks/useLiveRefresh';

const mapStatus = (trangThai, progress) => {
    if (progress?.statusDisplay) return progress.statusDisplay;
    if (trangThai === 'tre_han') return 'Đã trễ hạn';
    if (trangThai === 'cho_duyet') return 'Chờ xử lý';
    if (trangThai === 'da_duyet') return 'Đã phê duyệt';
    if (trangThai === 'tu_choi') return 'Bị từ chối';
    if (trangThai === 'da_huy') return 'Đã rút';
    if (trangThai === 'nhap') return 'Cần chỉnh sửa';
    return 'Đang xử lý';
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
    const [totalItems, setTotalItems] = useState(0);
    const [loading, setLoading] = useState(false);
    const [viewingId, setViewingId] = useState(null);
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
            // Đảm bảo access token còn hạn (tự refresh nếu cần)
            await authApi.ensureValidSession();
            // Tải tối đa 100 hồ sơ gần nhất để bộ lọc tìm kiếm bao phủ toàn bộ trang
            const result = await submissionsApi.listMine({ page: 1, limit: 100 });
            const mappedData = (result.data || []).map((item) => ({
                id: item._id,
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
            setTotalItems(result.pagination?.total || mappedData.length);
        } catch (err) {
            console.error(err);
            if (silent) return;
            setForms([]);
            setTotalItems(0);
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
        if (recordId && !String(form.id).toLowerCase().includes(recordId.trim().toLowerCase())) {
            return false;
        }
        if (docType !== 'ALL' && form.type !== docType) return false;
        if (status !== 'ALL' && !form.status.startsWith(status)) return false;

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

    const getStatusClass = (recordStatus) => {
        if (recordStatus.includes('Đã phê duyệt') || recordStatus.includes('hoàn tất')) {
            return 'status-approved';
        }
        if (
            recordStatus.includes('từ chối') ||
            recordStatus.includes('Bị') ||
            recordStatus.includes('Đã hủy') ||
            recordStatus.includes('Đã rút') ||
            recordStatus.includes('trễ hạn')
        ) {
            return 'status-rejected';
        }
        if (recordStatus.includes('chỉnh sửa')) {
            return 'status-processing';
        }
        switch (recordStatus) {
            case 'Chờ xử lý':
                return 'status-waiting';
            case 'Đang xử lý':
                return 'status-processing';
            default:
                return 'status-processing';
        }
    };

    const handleViewProgress = (form) => {
        setSelectedSubmissionId?.(form.id);
        setCurrentPage('submission');
    };

    const handleViewFile = async (form, event) => {
        event?.preventDefault?.();
        event?.stopPropagation?.();

        if (!form.fileUrl) {
            showAlert?.('Thông báo', 'Hồ sơ này chưa có file đính kèm', 'warning');
            return;
        }

        try {
            setViewingId(form.id);
            await authApi.ensureValidSession();
            // Lấy lại URL mới nhất (sau khi cán bộ ký số, file có thể đã đổi sang bản signed)
            let fileUrl = form.fileUrl;
            try {
                const latest = await submissionsApi.getById(form.id);
                if (latest?.duongDanFile) {
                    fileUrl = latest.duongDanFile;
                }
            } catch {
                // fallback URL trong danh sách
            }

            const blob = await submissionsApi.viewFileBlob(fileUrl);
            const objectUrl = URL.createObjectURL(blob);
            window.open(objectUrl, '_blank', 'noopener,noreferrer');
            setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
        } catch (err) {
            const message = err.message || 'Không thể mở file hồ sơ';
            if (isAuthError(message)) {
                redirectToLogin(message);
            } else {
                showAlert?.('Lỗi', message, 'error');
            }
        } finally {
            setViewingId(null);
        }
    };

    const docTypeOptions = Array.from(new Set(forms.map((f) => f.type).filter(Boolean)));

    return (
        <main className="page-content-wrapper">
            <div className="content-container">
                <nav className="breadcrumbs-nav" id="breadcrumbs_172_538">
                    <HomeBackButton setCurrentPage={setCurrentPage} />
                </nav>

                <div className="page-main-header">
                    <h1 className="page-title-text" id="title_172_549">
                        DANH SÁCH HỒ SƠ - TRA CỨU
                    </h1>
                    <div className="underline-decor left-align"></div>
                </div>

                <section className="filter-board-card" id="frame_184_635">
                    <h3 className="filter-board-title" id="title_184_639">
                        BỘ LỌC TÌM KIẾM
                    </h3>

                    <form onSubmit={(e) => e.preventDefault()} className="filter-form-grid">
                        <div className="form-group-filter">
                            <label htmlFor="filterRecordId">Mã hồ sơ</label>
                            <input
                                type="text"
                                id="filterRecordId"
                                className="filter-control"
                                placeholder="Nhập mã hồ sơ..."
                                value={recordId}
                                onChange={(e) => setRecordId(e.target.value)}
                            />
                        </div>

                        <div className="form-group-filter">
                            <label htmlFor="filterDocType">Loại hồ sơ</label>
                            <select
                                id="filterDocType"
                                className="filter-control-select"
                                value={docType}
                                onChange={(e) => setDocType(e.target.value)}
                            >
                                <option value="ALL">Tất cả loại hồ sơ</option>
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
                                onChange={(e) => setStatus(e.target.value)}
                            >
                                <option value="ALL">Tất cả trạng thái</option>
                                <option value="Chờ xử lý">Chờ xử lý</option>
                                <option value="Đang xử lý">Đang xử lý</option>
                                <option value="Đã phê duyệt">Đã phê duyệt</option>
                                <option value="Đã trễ hạn">Đã trễ hạn</option>
                                <option value="Bị từ chối">Bị từ chối</option>
                                <option value="Đã rút">Đã rút</option>
                                <option value="Cần chỉnh sửa">Cần chỉnh sửa</option>
                            </select>
                        </div>

                        <div className="form-group-filter">
                            <label htmlFor="filterDateFrom">Ngày gửi (Từ)</label>
                            <input
                                type="date"
                                id="filterDateFrom"
                                className="filter-control"
                                value={dateFrom}
                                onChange={(e) => setDateFrom(e.target.value)}
                            />
                        </div>

                        <div className="form-group-filter">
                            <label htmlFor="filterDateTo">Ngày gửi (Đến)</label>
                            <input
                                type="date"
                                id="filterDateTo"
                                className="filter-control"
                                value={dateTo}
                                onChange={(e) => setDateTo(e.target.value)}
                            />
                        </div>

                        <div className="filter-action-group">
                            <button
                                type="button"
                                onClick={handleReset}
                                id="btnResetFilters"
                                className="btn btn-secondary btn-search-reset"
                            >
                                <i className="fa-solid fa-arrow-rotate-left"></i> Xóa bộ lọc
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setPage(1);
                                    setReloadKey((k) => k + 1);
                                }}
                                className="btn btn-primary btn-search-submit"
                            >
                                <i className="fa-solid fa-rotate"></i> Tải lại danh sách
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
                                    <th style={{ width: '80px', textAlign: 'center' }}>STT</th>
                                    <th style={{ width: '140px' }}>Mã hồ sơ</th>
                                    <th>Loại hồ sơ</th>
                                    <th style={{ width: '180px' }}>Ngày gửi</th>
                                    <th style={{ width: '180px', textAlign: 'center' }}>Trạng thái</th>
                                    <th style={{ width: '220px', textAlign: 'center' }}>Bước hiện tại</th>
                                    <th style={{ width: '260px', textAlign: 'center' }}>Thao tác</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={7} style={{ textAlign: 'center', padding: 24 }}>
                                            Đang tải danh sách hồ sơ...
                                        </td>
                                    </tr>
                                ) : (
                                    pagedForms.map((form, index) => (
                                        <tr key={form.id} className="table-row-clickable">
                                            <td style={{ textAlign: 'center', fontWeight: 600 }}>
                                                {(safePage - 1) * PAGE_SIZE + index + 1}
                                            </td>
                                            <td
                                                style={{
                                                    fontWeight: 700,
                                                    color: 'var(--color-primary-dark)',
                                                }}
                                            >
                                                {String(form.id).slice(-8).toUpperCase()}
                                            </td>
                                            <td style={{ fontWeight: 500 }}>{form.type}</td>
                                            <td style={{ color: 'var(--color-gray)', fontSize: '0.9rem' }}>
                                                {form.dateDisplay}
                                            </td>
                                            <td style={{ textAlign: 'center' }}>
                                                <span
                                                    className={`status-badge-pill ${getStatusClass(form.status)}`}
                                                >
                                                    {form.status}
                                                </span>
                                            </td>
                                            <td style={{ textAlign: 'center', color: '#64748b', fontSize: '0.85rem' }}>
                                                {form.currentStepName || '—'}
                                            </td>
                                            <td style={{ textAlign: 'center' }}>
                                                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                                                    <button
                                                        type="button"
                                                        className="btn-action-view"
                                                        style={{
                                                            border: 'none',
                                                            background: 'transparent',
                                                            color: '#0b5ed7',
                                                            cursor: 'pointer',
                                                            fontWeight: 600,
                                                        }}
                                                        onClick={() => handleViewProgress(form)}
                                                    >
                                                        <i className="fa-solid fa-route"></i> Tiến độ
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn-action-view"
                                                        style={{
                                                            border: 'none',
                                                            background: 'transparent',
                                                            color: '#0b5ed7',
                                                            cursor: 'pointer',
                                                            fontWeight: 600,
                                                        }}
                                                        disabled={viewingId === form.id || !form.fileUrl}
                                                        onClick={(e) => handleViewFile(form, e)}
                                                    >
                                                        <i className="fa-solid fa-file-pdf"></i>{' '}
                                                        {viewingId === form.id ? 'Đang mở...' : 'Xem đơn'}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {!loading && filteredForms.length === 0 && !errorMessage && (
                        <div id="noResultsMessage" className="no-results-alert">
                            <i className="fa-regular fa-folder-open empty-icon"></i>
                            <p>Không tìm thấy hồ sơ nào phù hợp với bộ lọc tìm kiếm.</p>
                        </div>
                    )}

                    <div className="pagination-footer-row" id="group_184_741">
                        <span className="pagination-text">Trang</span>
                        <div className="pagination-pages">
                            {[...Array(totalPages)].map((_, index) => (
                                <button
                                    key={index + 1}
                                    className={`page-num ${page === index + 1 ? 'active' : ''}`}
                                    onClick={() => setPage(index + 1)}
                                >
                                    {index + 1}
                                </button>
                            ))}
                        </div>
                    </div>
                </section>
            </div>
        </main>
    );
}
