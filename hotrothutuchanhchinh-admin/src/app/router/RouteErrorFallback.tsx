import { lazy, useEffect, type ComponentType } from 'react';
import { Button, Result } from 'antd';
import { useRouteError } from 'react-router-dom';

const CHUNK_RELOAD_KEY = 'tthc_admin_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export const isChunkLoadError = (error: unknown): boolean => {
  const msg = String(
    (error as { message?: string })?.message ||
      (typeof error === 'string' ? error : '') ||
      error ||
      '',
  ).toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('unable to preload css')
  );
};

export const tryReloadOnceForStaleChunk = (): boolean => {
  try {
    const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
    const now = Date.now();
    if (!last || now - last > CHUNK_RELOAD_COOLDOWN_MS) {
      window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    window.location.reload();
    return true;
  }
  return false;
};

/**
 * Bọc React.lazy để tự động tải lại trang 1 lần khi trình duyệt giữ bản index.html cũ
 * sau đợt cập nhật hệ thống (tránh lỗi "Failed to fetch dynamically imported module").
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (isChunkLoadError(error) && tryReloadOnceForStaleChunk()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  });
}

export function RouteErrorFallback() {
  const error = useRouteError();
  const isStaleChunk = isChunkLoadError(error);

  useEffect(() => {
    if (isStaleChunk) {
      tryReloadOnceForStaleChunk();
    }
  }, [isStaleChunk]);

  const homeUrl = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/dashboard`;

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--app-bg)]">
      <Result
        status="warning"
        title={isStaleChunk ? 'Hệ thống vừa được cập nhật phiên bản mới' : 'Không thể tải trang'}
        subTitle={
          isStaleChunk
            ? 'Trình duyệt đang giữ tệp giao diện cũ. Vui lòng tải lại trang để đồng bộ phiên bản mới nhất.'
            : 'Đã xảy ra sự cố tạm thời khi hiển thị trang. Vui lòng thử tải lại.'
        }
        extra={[
          <Button key="reload" type="primary" onClick={() => window.location.reload()}>
            Tải lại trang
          </Button>,
          <Button key="home" onClick={() => { window.location.href = homeUrl; }}>
            Về Trang chủ
          </Button>,
        ]}
      />
    </div>
  );
}
