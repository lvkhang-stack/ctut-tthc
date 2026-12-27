import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, Modal, Space, Spin, message } from 'antd';
import { DownloadOutlined, ExportOutlined, FilePdfOutlined } from '@ant-design/icons';

export interface PdfViewerModalProps {
  open: boolean;
  title?: string;
  loading?: boolean;
  blob?: Blob | null;
  fileName?: string;
  /** Nếu tệp minh chứng là ảnh (jpg/png/webp), tự động hiển thị thẻ <img> thay vì <iframe> */
  isImage?: boolean;
  /** Nội dung bổ sung phía trên khung xem tài liệu (vd: thanh chuyển đổi giữa tờ đơn & minh chứng) */
  topContent?: ReactNode;
  /** Các nút quyết định nghiệp vụ hiển thị trực tiếp ở footer (vd: Duyệt / Ký số / Trả về) */
  footerActions?: ReactNode;
  onClose: () => void;
}

export async function normalizePdfOrImageBlob(
  blob: Blob,
): Promise<{ blob: Blob; isImage: boolean }> {
  const mime = (blob.type || '').toLowerCase();
  if (mime.startsWith('image/')) {
    return { blob, isImage: true };
  }
  const headBytes = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const headStr = String.fromCharCode(...headBytes.slice(0, 5));
  if (headStr === '%PDF-') {
    return {
      blob: mime === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' }),
      isImage: false,
    };
  }
  // Check PNG / JPEG / WebP magic bytes
  const isPng = headBytes[0] === 0x89 && headBytes[1] === 0x50 && headBytes[2] === 0x4e && headBytes[3] === 0x47;
  const isJpg = headBytes[0] === 0xff && headBytes[1] === 0xd8 && headBytes[2] === 0xff;
  const isWebp = String.fromCharCode(...headBytes.slice(0, 4)) === 'RIFF';
  if (isPng || isJpg || isWebp) {
    const inferred = isPng ? 'image/png' : isJpg ? 'image/jpeg' : 'image/webp';
    return { blob: new Blob([blob], { type: inferred }), isImage: true };
  }
  if (mime.includes('json') || mime.includes('text')) {
    const text = await blob.text().catch(() => '');
    try {
      const parsed = JSON.parse(text);
      throw new Error(parsed?.error?.message || parsed?.message || 'Tệp không hợp lệ');
    } catch (e) {
      if (e instanceof Error && e.message !== 'Tệp không hợp lệ') throw e;
    }
  }
  throw new Error('Chưa có bản PDF hợp lệ. Vui lòng thử lại sau vài giây.');
}

export function PdfViewerModal({
  open,
  title = 'Xem tài liệu PDF',
  loading = false,
  blob = null,
  fileName = 'tai-lieu.pdf',
  isImage = false,
  topContent,
  footerActions,
  onClose,
}: PdfViewerModalProps) {
  const [downloading, setDownloading] = useState(false);

  const objectUrl = useMemo(() => {
    if (!blob) return null;
    return URL.createObjectURL(blob);
  }, [blob]);

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  const handleDownload = () => {
    if (!objectUrl) return;
    try {
      setDownloading(true);
      const a = document.createElement('a');
      a.href = objectUrl;
      const safeName = fileName.trim() || (isImage ? 'minh-chung.png' : 'tai-lieu.pdf');
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      message.error('Không thể tải xuống tệp');
    } finally {
      setTimeout(() => setDownloading(false), 300);
    }
  };

  const handleOpenNewTab = () => {
    if (!objectUrl) return;
    window.open(objectUrl, '_blank', 'noopener,noreferrer');
  };

  const hasExtraBars = Boolean(topContent || footerActions);

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={920}
      centered
      destroyOnClose
      styles={{
        content: {
          maxHeight: 'calc(100dvh - 24px)',
          display: 'flex',
          flexDirection: 'column',
        },
        body: {
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
        },
      }}
      title={
        <div className="flex items-center gap-2 pr-6 min-w-0">
          <FilePdfOutlined className="text-[var(--app-accent)] shrink-0" />
          <span className="truncate">{title}</span>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {footerActions || (
              <span className="text-xs text-[var(--app-text-muted)]">
                {loading ? 'Đang tải dữ liệu tài liệu...' : objectUrl ? 'Sẵn sàng xem và tải xuống' : ''}
              </span>
            )}
          </div>
          <Space wrap className="w-full sm:w-auto justify-end">
            {objectUrl && (
              <>
                <Button icon={<ExportOutlined />} onClick={handleOpenNewTab}>
                  Mở tab mới
                </Button>
                <Button
                  type={footerActions ? 'default' : 'primary'}
                  icon={<DownloadOutlined />}
                  loading={downloading}
                  onClick={handleDownload}
                >
                  Tải xuống
                </Button>
              </>
            )}
            <Button onClick={onClose}>Đóng</Button>
          </Space>
        </div>
      }
    >
      {topContent ? <div className="mb-3">{topContent}</div> : null}
      {loading ? (
        <div className="h-[52dvh] sm:h-[60vh] flex flex-col items-center justify-center gap-3 text-[var(--app-text-muted)]">
          <Spin size="large" />
          <span className="text-sm">Đang tải tệp tài liệu, vui lòng chờ...</span>
        </div>
      ) : objectUrl ? (
        isImage ? (
          <div className="max-h-[calc(100dvh-210px)] overflow-auto flex items-center justify-center bg-[var(--app-bg)] border border-[var(--app-border)] rounded-lg p-3 sm:p-4">
            <img
              src={objectUrl}
              alt={title}
              className="max-w-full max-h-[60dvh] object-contain rounded"
            />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="sm:hidden text-xs text-[var(--app-text-muted)] bg-[var(--app-bg)] border border-[var(--app-border)] rounded-md px-3 py-2">
              Nếu trình duyệt điện thoại không cuộn hết trang PDF, hãy bấm <strong>Mở tab mới</strong> hoặc <strong>Tải xuống</strong> bên dưới.
            </div>
            <iframe
              src={objectUrl}
              title={title}
              className={`block w-full ${hasExtraBars ? 'h-[50dvh] sm:h-[58vh]' : 'h-[60dvh] sm:h-[68vh]'} max-h-[calc(100dvh-220px)] border border-[var(--app-border)] rounded-lg bg-white`}
            />
          </div>
        )
      ) : (
        <div className="py-12 text-center text-[var(--app-text-muted)]">
          Không có nội dung tệp để hiển thị.
        </div>
      )}
    </Modal>
  );
}
