import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

const releasePdfDocument = async (pdfDocument) => {
    try {
        if (typeof pdfDocument?.destroy === 'function') {
            await pdfDocument.destroy();
            return;
        }
        if (typeof pdfDocument?.cleanup === 'function') {
            pdfDocument.cleanup();
        }
    } catch (err) {
        console.warn('Không thể giải phóng tài liệu PDF:', err);
    }
};

/**
 * Hiển thị toàn bộ các trang PDF nối tiếp nhau theo chiều dọc (Trang 1 → Trang 2 → ...),
 * loại bỏ khoảng trống thừa phía dưới và giúp sinh viên cuộn đọc liên tục như trình xem PDF chuẩn.
 */
export default function PdfPreview({ blob, hideOpenNewTab = false }) {
    const containerRef = useRef(null);
    const canvasMapRef = useRef(new Map());
    const pdfRef = useRef(null);
    const renderTasksRef = useRef([]);
    const observedWidthRef = useRef(0);

    const [loading, setLoading] = useState(true);
    const [rendering, setRendering] = useState(false);
    const [error, setError] = useState('');
    const [pageCount, setPageCount] = useState(0);

    const cancelAllRenderTasks = () => {
        for (const task of renderTasksRef.current) {
            try {
                task?.cancel();
            } catch {
                // ignore
            }
        }
        renderTasksRef.current = [];
    };

    useEffect(() => {
        let cancelled = false;
        let loadedDocument = null;

        (async () => {
            try {
                await Promise.resolve();
                if (cancelled) return;
                setLoading(true);
                setError('');
                setPageCount(0);

                const data = await blob.arrayBuffer();
                if (cancelled) return;

                loadedDocument = await pdfjsLib.getDocument({ data }).promise;
                if (cancelled) {
                    await releasePdfDocument(loadedDocument);
                    return;
                }

                pdfRef.current = loadedDocument;
                setPageCount(loadedDocument.numPages);
                const scrollWrap = containerRef.current?.querySelector('.pdf-preview-canvas-wrap');
                if (scrollWrap) scrollWrap.scrollTop = 0;
            } catch (err) {
                if (!cancelled) {
                    console.error(err);
                    setError('Không thể hiển thị bản xem trước PDF.');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
            cancelAllRenderTasks();
            if (pdfRef.current === loadedDocument) {
                pdfRef.current = null;
            }
            void releasePdfDocument(loadedDocument);
        };
    }, [blob]);

    const renderAllPages = useCallback(async () => {
        const pdf = pdfRef.current;
        const container = containerRef.current;
        if (!pdf || !container || pageCount === 0) return;

        cancelAllRenderTasks();
        setRendering(true);

        const localTasks = [];
        try {
            const scrollWrap = container.querySelector('.pdf-preview-canvas-wrap');
            const measureWidth = scrollWrap?.clientWidth || container.clientWidth;
            const availableWidth = Math.max(measureWidth - 24, 200);
            const outputScale = Math.min(window.devicePixelRatio || 1, 2);

            for (let num = 1; num <= pageCount; num += 1) {
                if (pdfRef.current !== pdf) return;
                const canvas = canvasMapRef.current.get(num);
                if (!canvas) continue;

                const page = await pdf.getPage(num);
                if (pdfRef.current !== pdf) return;

                const initialViewport = page.getViewport({ scale: 1 });
                const cssWidth = Math.min(availableWidth, initialViewport.width * 1.5);
                const viewport = page.getViewport({ scale: cssWidth / initialViewport.width });
                const context = canvas.getContext('2d', { alpha: false });

                canvas.width = Math.floor(viewport.width * outputScale);
                canvas.height = Math.floor(viewport.height * outputScale);
                canvas.style.width = `${Math.floor(viewport.width)}px`;
                canvas.style.height = 'auto';

                const task = page.render({
                    canvasContext: context,
                    viewport,
                    transform: outputScale === 1
                        ? undefined
                        : [outputScale, 0, 0, outputScale, 0, 0],
                });
                localTasks.push(task);
                renderTasksRef.current = localTasks;
                await task.promise;
            }
        } catch (err) {
            if (err?.name !== 'RenderingCancelledException') {
                console.error(err);
                setError('Không thể hiển thị trang PDF này.');
            }
        } finally {
            if (renderTasksRef.current === localTasks) {
                renderTasksRef.current = [];
                setRendering(false);
            }
        }
    }, [pageCount]);

    useEffect(() => {
        if (loading || error || pageCount === 0) return undefined;

        const container = containerRef.current;
        let resizeFrame = requestAnimationFrame(() => void renderAllPages());
        if (!container || typeof ResizeObserver === 'undefined') {
            return () => cancelAnimationFrame(resizeFrame);
        }

        observedWidthRef.current = Math.round(container.clientWidth);
        const observer = new ResizeObserver(([entry]) => {
            const nextWidth = Math.round(entry.contentRect.width);
            if (nextWidth === observedWidthRef.current) return;
            observedWidthRef.current = nextWidth;
            cancelAnimationFrame(resizeFrame);
            resizeFrame = requestAnimationFrame(() => void renderAllPages());
        });
        observer.observe(container);

        return () => {
            observer.disconnect();
            cancelAnimationFrame(resizeFrame);
            cancelAllRenderTasks();
        };
    }, [error, loading, pageCount, renderAllPages]);

    const handleOpenInNewTab = () => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    };

    if (error) {
        return (
            <div className="pdf-preview-message pdf-preview-error" role="alert" style={{ flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                    <span>{error}</span>
                </div>
                {blob && (
                    <button
                        type="button"
                        className="pdf-preview-page-button"
                        style={{ width: 'auto', padding: '6px 14px', gap: 6, fontSize: '0.85rem', fontWeight: 600 }}
                        onClick={handleOpenInNewTab}
                    >
                        <i className="fa-solid fa-up-right-from-square" aria-hidden="true"></i>
                        <span>Mở PDF trực tiếp ở tab mới</span>
                    </button>
                )}
            </div>
        );
    }

    const pages = Array.from({ length: pageCount }, (_, i) => i + 1);

    return (
        <div className="pdf-preview" ref={containerRef}>
            {pageCount > 0 && (
                <div className="pdf-preview-toolbar" style={{ justifyContent: 'space-between' }}>
                    <span>
                        <i className="fa-regular fa-file-lines" style={{ marginRight: 6 }} />
                        {pageCount} trang
                    </span>
                    {!hideOpenNewTab && (
                        <button
                            type="button"
                            className="pdf-preview-page-button"
                            style={{ width: 'auto', padding: '0 10px', gap: 6, fontSize: '0.8rem', fontWeight: 600 }}
                            onClick={handleOpenInNewTab}
                            title="Mở PDF toàn màn hình ở tab mới"
                        >
                            <i className="fa-solid fa-up-right-from-square" aria-hidden="true"></i>
                            <span>Mở tab mới</span>
                        </button>
                    )}
                </div>
            )}

            <div className="pdf-preview-canvas-wrap pdf-preview-stack">
                {(loading || rendering) && (
                    <div className="pdf-preview-loading" role="status">
                        <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
                        <span>{loading ? 'Đang tải PDF...' : 'Đang hiển thị các trang...'}</span>
                    </div>
                )}
                {pages.map((num) => (
                    <div key={num} className="pdf-preview-page-item">
                        {pageCount > 1 && (
                            <div className="pdf-preview-page-caption">
                                Trang {num} / {pageCount}
                            </div>
                        )}
                        <canvas
                            ref={(el) => {
                                if (el) canvasMapRef.current.set(num, el);
                                else canvasMapRef.current.delete(num);
                            }}
                            className="pdf-preview-canvas"
                        />
                    </div>
                ))}
            </div>
        </div>
    );
}
