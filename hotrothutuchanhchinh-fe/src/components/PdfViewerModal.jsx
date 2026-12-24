import React, { useEffect, useState } from 'react';
import PdfPreview from './PdfPreview';

export default function PdfViewerModal({
    open,
    title = 'Xem tài liệu PDF',
    loading = false,
    blob = null,
    fileName = 'ho-so.pdf',
    onClose,
}) {
    const [downloading, setDownloading] = useState(false);

    useEffect(() => {
        if (!open) return undefined;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [open, onClose]);

    if (!open) return null;

    const handleDownload = () => {
        if (!blob) return;
        setDownloading(true);
        try {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
        } finally {
            setTimeout(() => setDownloading(false), 300);
        }
    };

    const handleOpenNewTab = () => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    };

    return (
        <div
            className="custom-modal-overlay show pdf-viewer-modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={onClose}
        >
            <div
                className="pdf-viewer-modal-card"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="pdf-viewer-modal-header">
                    <div className="pdf-viewer-modal-title-wrap">
                        <i className="fa-solid fa-file-pdf" aria-hidden="true"></i>
                        <h3 className="pdf-viewer-modal-title" title={title}>{title}</h3>
                    </div>
                    <button
                        type="button"
                        className="pdf-viewer-modal-close"
                        onClick={onClose}
                        aria-label="Đóng cửa sổ xem PDF"
                    >
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div className="pdf-viewer-modal-body">
                    {loading ? (
                        <div className="pdf-viewer-modal-loading">
                            <i className="fa-solid fa-spinner fa-spin"></i>
                            <span>Đang tải tệp PDF, vui lòng chờ...</span>
                        </div>
                    ) : blob ? (
                        <PdfPreview blob={blob} hideOpenNewTab />
                    ) : (
                        <div className="pdf-viewer-modal-loading">
                            <span>Không có nội dung tệp PDF để hiển thị.</span>
                        </div>
                    )}
                </div>

                <div className="pdf-viewer-modal-footer">
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={handleOpenNewTab}
                        disabled={!blob || loading}
                    >
                        <i className="fa-solid fa-arrow-up-right-from-square"></i> Mở tab mới
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleDownload}
                        disabled={!blob || loading || downloading}
                    >
                        <i className={`fa-solid ${downloading ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>{' '}
                        {downloading ? 'Đang tải...' : 'Tải xuống PDF'}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={onClose}>
                        Đóng
                    </button>
                </div>
            </div>
        </div>
    );
}
