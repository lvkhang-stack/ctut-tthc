import React, { useEffect, useRef, useState } from 'react';
import HomeBackButton from '../components/HomeBackButton';
import PdfViewerModal from '../components/PdfViewerModal';
import { authApi } from '../services/authApi';
import { submissionsApi } from '../services/submissionsApi';
import { clearSession } from '../services/http';
import { tokenStorage } from '../services/tokenStorage';
import { useLiveRefresh } from '../hooks/useLiveRefresh';

const getStatusClass = (statusDisplay = '') => {
    if (statusDisplay.includes('Đã phê duyệt') || statusDisplay.includes('hoàn tất')) {
        return 'success-style';
    }
    if (
        statusDisplay.includes('từ chối') ||
        statusDisplay.includes('Bị') ||
        statusDisplay.includes('Đã hủy') ||
        statusDisplay.includes('Đã rút') ||
        statusDisplay.includes('trễ hạn') ||
        statusDisplay.includes('Trễ hạn')
    ) {
        return 'danger-style';
    }
    if (statusDisplay.includes('chỉnh sửa')) {
        return 'info-style';
    }
    return 'info-style';
};

const getStepperClass = (state) => {
    if (state === 'completed') return 'stepper-step completed';
    if (state === 'current') return 'stepper-step active pulsing';
    if (state === 'rejected') return 'stepper-step error';
    return 'stepper-step';
};

const getLineClass = (prevState, nextState) => {
    if (prevState === 'completed' && (nextState === 'completed' || nextState === 'current')) {
        return 'step-line completed';
    }
    if (prevState === 'completed') return 'step-line active';
    return 'step-line';
};

const getStepDotIcon = (state) => {
    if (state === 'completed') return 'fa-solid fa-check';
    if (state === 'rejected') return 'fa-solid fa-xmark';
    if (state === 'current') return 'fa-solid fa-hourglass-half';
    return 'fa-solid fa-circle';
};

export default function SubmissionProgress({
    submissionId,
    setCurrentPage,
    setSelectedRecordId,
    showAlert,
}) {
    const [progress, setProgress] = useState(null);
    const [loading, setLoading] = useState(true);
    const [viewingFile, setViewingFile] = useState(false);
    const [downloadingFile, setDownloadingFile] = useState(false);
    const [pdfModal, setPdfModal] = useState({ open: false, loading: false, blob: null, title: '', fileName: '' });
    const pdfFetchSeqRef = useRef(0);
    const [errorMessage, setErrorMessage] = useState('');
    const [cancelOpen, setCancelOpen] = useState(false);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelError, setCancelError] = useState('');
    const [cancelling, setCancelling] = useState(false);

    const redirectToLogin = (message) => {
        clearSession();
        showAlert?.(
            'Phiên đăng nhập hết hạn',
            message || 'Vui lòng đăng nhập lại để xem tiến độ hồ sơ.',
            'warning',
            () => setCurrentPage('login'),
        );
    };

    const loadProgress = async ({ silent } = {}) => {
        if (!submissionId) {
            if (!silent) {
                setLoading(false);
                setErrorMessage('Không tìm thấy mã hồ sơ cần theo dõi.');
            }
            return;
        }
        if (!silent) {
            setLoading(true);
            setErrorMessage('');
        }
        try {
            await authApi.ensureValidSession();
            const data = await submissionsApi.getProgress(submissionId);
            setProgress(data);
        } catch (err) {
            if (silent) return;
            const message = err.message || 'Không tải được tiến độ hồ sơ';
            if (/token|đăng nhập|unauthorized|hết hạn|phiên/i.test(message) || !tokenStorage.getAccessToken()) {
                redirectToLogin(message);
            } else {
                setErrorMessage(message);
            }
        } finally {
            if (!silent) setLoading(false);
        }
    };

    useLiveRefresh(() => loadProgress({ silent: true }));

    useEffect(() => {
        let cancelled = false;

        (async () => {
            if (!submissionId || cancelled) return;
            await loadProgress();
        })();

        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [submissionId]);

    const handleViewFile = async () => {
        const fileUrl = progress?.submission?.duongDanFile;
        if (!fileUrl) {
            showAlert?.('Thông báo', 'Hồ sơ này chưa có file đính kèm', 'warning');
            return;
        }

        const seq = ++pdfFetchSeqRef.current;
        const rawName = String(progress?.submission?.tenDon || 'ho-so').replace(/\.pdf$/i, '');
        setViewingFile(true);
        setPdfModal({
            open: true,
            loading: true,
            blob: null,
            title: rawName,
            fileName: `${rawName}.pdf`,
        });
        try {
            await authApi.ensureValidSession();
            const blob = await submissionsApi.viewFileBlob(fileUrl);
            if (seq !== pdfFetchSeqRef.current) return;
            const pdfBlob = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
            setPdfModal((prev) => ({ ...prev, loading: false, blob: pdfBlob }));
        } catch (err) {
            if (seq !== pdfFetchSeqRef.current) return;
            setPdfModal({ open: false, loading: false, blob: null, title: '', fileName: '' });
            showAlert?.('Lỗi', err.message || 'Không thể mở file hồ sơ', 'error');
        } finally {
            if (seq === pdfFetchSeqRef.current) setViewingFile(false);
        }
    };

    const closePdfModal = () => {
        pdfFetchSeqRef.current += 1;
        setViewingFile(false);
        setPdfModal({ open: false, loading: false, blob: null, title: '', fileName: '' });
    };

    const handleDownloadFile = async () => {
        const fileUrl = progress?.submission?.duongDanFile;
        if (!fileUrl) {
            showAlert?.('Thông báo', 'Hồ sơ này chưa có file đính kèm', 'warning');
            return;
        }
        try {
            setDownloadingFile(true);
            await authApi.ensureValidSession();
            const blob = await submissionsApi.viewFileBlob(fileUrl);
            const objectUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const rawName = String(progress?.submission?.tenDon || 'ho-so').replace(/\.pdf$/i, '');
            link.href = objectUrl;
            link.download = `${rawName}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
        } catch (err) {
            showAlert?.('Lỗi', err.message || 'Không thể tải file hồ sơ', 'error');
        } finally {
            setDownloadingFile(false);
        }
    };

    const handleResubmit = () => {
        const loaiDonId = progress?.submission?.loaiDonId;
        if (!loaiDonId) {
            showAlert?.('Thông báo', 'Không xác định được mẫu đơn gốc để chỉnh sửa.', 'warning');
            return;
        }
        setSelectedRecordId?.(loaiDonId);
        setCurrentPage('detail');
    };

    const openCancelModal = () => {
        setCancelReason('');
        setCancelError('');
        setCancelOpen(true);
    };

    const closeCancelModal = () => {
        if (cancelling) return;
        setCancelOpen(false);
        setCancelReason('');
        setCancelError('');
    };

    const handleConfirmCancel = async () => {
        const reason = cancelReason.trim();
        if (reason.length < 5) {
            setCancelError('Vui lòng nhập lý do rút đơn (ít nhất 5 ký tự).');
            return;
        }
        if (reason.length > 500) {
            setCancelError('Lý do rút đơn tối đa 500 ký tự.');
            return;
        }

        try {
            setCancelling(true);
            setCancelError('');
            await authApi.ensureValidSession();
            await submissionsApi.cancel(submissionId, reason);
            setCancelOpen(false);
            showAlert?.(
                'Rút đơn thành công',
                'Hồ sơ đã được rút. Nếu cần tiếp tục thủ tục, vui lòng nộp đơn mới.',
                'success',
            );
            await loadProgress();
        } catch (err) {
            const message = err.message || 'Không thể rút hồ sơ';
            if (/token|đăng nhập|unauthorized|hết hạn|phiên/i.test(message) || !tokenStorage.getAccessToken()) {
                setCancelOpen(false);
                redirectToLogin(message);
            } else {
                setCancelError(message);
            }
        } finally {
            setCancelling(false);
        }
    };

    if (loading) {
        return (
            <main className="page-content-wrapper">
                <div className="content-container" style={{ textAlign: 'center', padding: '80px 0' }}>
                    <p style={{ color: '#666' }}>Đang tải tiến độ hồ sơ...</p>
                </div>
            </main>
        );
    }

    if (errorMessage || !progress) {
        return (
            <main className="page-content-wrapper">
                <div className="content-container" style={{ textAlign: 'center', padding: '80px 0' }}>
                    <p style={{ color: '#cf1322', marginBottom: 16 }}>{errorMessage || 'Không tìm thấy hồ sơ'}</p>
                    <button type="button" className="btn btn-secondary" onClick={() => setCurrentPage('search')}>
                        Quay lại danh sách
                    </button>
                </div>
            </main>
        );
    }

    const { submission, statusDisplay, statusSummary, steps = [], timeline = [], canCancel } = progress;
    const shortId = String(submission._id).slice(-8).toUpperCase();
    const displaySteps = steps.length > 0
        ? [
              {
                  stepOrder: 0,
                  stepName: 'Sinh viên nộp đơn & xác nhận',
                  roleLabel: 'Sinh viên',
                  state: submission.trangThai === 'nhap' ? 'current' : 'completed',
              },
              ...steps,
          ]
        : [];

    return (
        <main className="page-content-wrapper">
            <div className="content-container">
                <nav className="breadcrumbs-nav">
                    <HomeBackButton
                        setCurrentPage={setCurrentPage}
                        targetPage="search"
                        label="Quay lại danh sách đơn"
                    />
                </nav>

                <div className="page-main-header">
                    <h1 className="page-title-text">TIẾN ĐỘ XỬ LÝ HỒ SƠ</h1>
                    <div className="underline-decor left-align"></div>
                </div>

                <section className={`banner-notification ${getStatusClass(statusDisplay)}`} style={{ display: 'flex', marginBottom: 24 }}>
                    <div className="banner-icon-wrapper">
                        <i
                            className={`fa-solid ${
                                submission.trangThai === 'da_duyet'
                                    ? 'fa-circle-check'
                                    : submission.trangThai === 'tu_choi' || submission.trangThai === 'da_huy'
                                      ? 'fa-circle-xmark'
                                      : submission.trangThai === 'tre_han'
                                        ? 'fa-triangle-exclamation'
                                        : 'fa-circle-info'
                            } banner-icon`}
                        ></i>
                    </div>
                    <div className="banner-text-wrapper">
                        <h4 className="banner-title">{statusDisplay}</h4>
                        <p className="banner-desc">
                            Mã hồ sơ: <strong>{shortId}</strong> — {submission.tenDon}
                            {submission.documentNumber ? (
                                <>
                                    {' · '}Số văn bản: <strong style={{ fontFamily: 'monospace' }}>{submission.documentNumber}</strong>
                                </>
                            ) : null}
                        </p>
                        {submission.verifyToken && submission.trangThai === 'da_duyet' && (
                            <p className="banner-desc" style={{ marginTop: 4 }}>
                                <a
                                    href={`/verify/${encodeURIComponent(submission.verifyToken)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 600 }}
                                >
                                    <i className="fa-solid fa-qrcode" style={{ marginRight: 6 }} />
                                    Mở trang xác thực QR &amp; bản ký số gốc
                                </a>
                            </p>
                        )}
                    </div>
                </section>

                {statusSummary && statusSummary !== statusDisplay && (
                    <p className="status-summary-text">{statusSummary}</p>
                )}

                {displaySteps.length > 0 && (
                    <section className="stepper-progress-card">
                        <h4 style={{ margin: '0 0 20px', fontSize: '1rem', color: '#334155' }}>
                            <i className="fa-solid fa-list-check" style={{ marginRight: 8 }} />
                            Quy trình thực hiện &amp; phê duyệt
                        </h4>
                        <div className="stepper-container">
                            {displaySteps.map((step, index) => {
                                const showRoleSub =
                                    step.roleLabel &&
                                    !String(step.stepName || '').includes(step.roleLabel);
                                return (
                                    <React.Fragment key={step.stepOrder}>
                                        {index > 0 && (
                                            <div className={getLineClass(displaySteps[index - 1].state, step.state)} />
                                        )}
                                        <div className={getStepperClass(step.state)}>
                                            <div className="step-dot">
                                                <i className={getStepDotIcon(step.state)}></i>
                                            </div>
                                            <div className="step-text">
                                                <span className="step-label">{step.stepName}</span>
                                                {showRoleSub && (
                                                    <span className="step-role-sub">{step.roleLabel}</span>
                                                )}
                                            </div>
                                        </div>
                                    </React.Fragment>
                                );
                            })}
                        </div>
                    </section>
                )}

                <section className="history-logs-card">
                    <h4 className="history-title-text">
                        <i className="fa-solid fa-clock-rotate-left"></i> LỊCH SỬ THAO TÁC
                    </h4>
                    <div className="timeline-wrapper">
                        {timeline.length === 0 ? (
                            <p style={{ color: '#64748b', margin: 0 }}>Chưa có thao tác nào được ghi nhận.</p>
                        ) : (
                            timeline.map((item, index) => (
                                <div key={`${item.timeDisplay}-${index}`} className="timeline-item">
                                    <div className="timeline-badge">
                                        <i className={`fa-solid ${item.icon || 'fa-circle-chevron-right'}`}></i>
                                    </div>
                                    <div className="timeline-body">
                                        <span className="timeline-time">{item.timeDisplay}</span>
                                        <p className="timeline-message">{item.message}</p>
                                        {item.comment && (
                                            <p className="timeline-message" style={{ color: '#64748b', fontStyle: 'italic' }}>
                                                Ghi chú: {item.comment}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </section>

                <section className="detail-actions-row">
                    <div className="actions-left progress-actions-group">
                        {submission.trangThai === 'nhap' && submission.loaiDonId && (
                            <button
                                type="button"
                                className="btn btn-success"
                                onClick={handleResubmit}
                            >
                                <i className="fa-solid fa-pen-to-square"></i> Chỉnh sửa &amp; nộp lại
                            </button>
                        )}
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleViewFile}
                            disabled={viewingFile || !submission.duongDanFile}
                        >
                            <i className={`fa-solid ${viewingFile ? 'fa-spinner fa-spin' : 'fa-file-pdf'}`}></i>{' '}
                            {viewingFile ? 'Đang tải PDF...' : 'Xem file đơn'}
                        </button>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={handleDownloadFile}
                            disabled={downloadingFile || !submission.duongDanFile}
                        >
                            <i className={`fa-solid ${downloadingFile ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>{' '}
                            {downloadingFile ? 'Đang tải PDF...' : 'Tải PDF'}
                        </button>
                        {canCancel && (
                            <button type="button" className="btn btn-danger" onClick={openCancelModal}>
                                <i className="fa-solid fa-ban"></i> Rút đơn
                            </button>
                        )}
                    </div>
                </section>
            </div>

            {cancelOpen && (
                <div className="custom-modal-overlay show" onClick={closeCancelModal}>
                    <div className="custom-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
                        <div className="custom-modal-icon danger">
                            <i className="fa-solid fa-ban"></i>
                        </div>
                        <h3 className="custom-modal-title">Xác nhận rút đơn</h3>
                        <p className="custom-modal-message">
                            Thao tác không hoàn tác. Hồ sơ đang duyệt sẽ dừng. Muốn tiếp tục thủ tục phải nộp đơn mới.
                        </p>
                        <label htmlFor="cancelReason" style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 8, fontWeight: 600 }}>
                            Lý do rút đơn <span style={{ color: '#c5221f' }}>*</span>
                        </label>
                        <textarea
                            id="cancelReason"
                            value={cancelReason}
                            onChange={(e) => {
                                setCancelReason(e.target.value);
                                if (cancelError) setCancelError('');
                            }}
                            rows={4}
                            maxLength={500}
                            placeholder="Ví dụ: Sai thông tin trên đơn, muốn nộp lại đơn khác..."
                            disabled={cancelling}
                            style={{
                                width: '100%',
                                boxSizing: 'border-box',
                                padding: '10px 12px',
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                fontFamily: 'inherit',
                                fontSize: '16px',
                                resize: 'vertical',
                            }}
                        />
                        <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', marginTop: 6, fontSize: '0.8rem', color: '#64748b' }}>
                            <span>{cancelError ? <span style={{ color: '#c5221f' }}>{cancelError}</span> : 'Tối thiểu 5 ký tự'}</span>
                            <span>{cancelReason.trim().length}/500</span>
                        </div>
                        <div className="custom-modal-actions" style={{ marginTop: 16 }}>
                            <button type="button" className="btn btn-secondary" onClick={closeCancelModal} disabled={cancelling}>
                                Đóng
                            </button>
                            <button
                                type="button"
                                className="btn btn-danger"
                                onClick={handleConfirmCancel}
                                disabled={cancelling}
                                style={{ backgroundColor: '#c5221f', color: '#ffffff' }}
                            >
                                {cancelling ? 'Đang rút...' : 'Xác nhận rút'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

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
