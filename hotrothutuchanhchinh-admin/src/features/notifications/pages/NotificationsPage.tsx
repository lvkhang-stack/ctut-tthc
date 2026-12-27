import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, Empty, List, Space, Spin, Tag, message } from 'antd';
import { EyeOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { PdfViewerModal, normalizePdfOrImageBlob } from '@/shared/components/ui/PdfViewerModal';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { setNotifications, setUnreadCount } from '../store/notificationsSlice';
import { notificationApi } from '../services/notificationApi';
import { workflowsApi } from '@/features/workflows/services/workflowsApi';
import { formatDateTime } from '@/shared/utils/formatDate';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import { isAdmin } from '@/shared/constants/roleGroups';
import type { Notification } from '../types/notifications.types';

const TYPE_LABEL: Record<string, { text: string; color: string }> = {
  signature_required: { text: 'Chờ xử lý', color: 'blue' },
  deadline_warning: { text: 'Quá hạn', color: 'red' },
  submission_approved: { text: 'Hoàn tất', color: 'green' },
  submission_rejected: { text: 'Từ chối', color: 'red' },
  submission_returned: { text: 'Trả về SV', color: 'orange' },
  submission_cancelled: { text: 'SV đã rút', color: 'default' },
  submission_in_progress: { text: 'Đã chuyển bước', color: 'cyan' },
  submission_created: { text: 'Mới nộp', color: 'cyan' },
  system: { text: 'Hệ thống', color: 'default' },
};

export function NotificationsPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { items, unreadCount } = useAppSelector((state) => state.notifications);
  const currentUserRole = useAppSelector((state) => state.auth.user?.role);
  const [loading, setLoading] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [pdfModal, setPdfModal] = useState<{
    open: boolean;
    loading: boolean;
    blob: Blob | null;
    isImage: boolean;
    title: string;
    fileName: string;
  }>({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
  const pdfSeqRef = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, countRes] = await Promise.all([
        notificationApi.getAll(),
        notificationApi.getUnreadCount(),
      ]);
      const list = (listRes.data.data || []) as Notification[];
      dispatch(setNotifications(list));
      dispatch(setUnreadCount(countRes.data.data?.count ?? list.filter((n) => !n.isRead).length));
    } catch (error) {
      message.error(getErrorMessage(error) || 'Không tải được danh sách thông báo');
    } finally {
      setLoading(false);
    }
  }, [dispatch]);

  useEffect(() => {
    void load();
  }, [load]);

  const markReadIfNeeded = async (item: Notification) => {
    if (item.isRead) return;
    try {
      await notificationApi.markAsRead(item._id);
      dispatch(
        setNotifications(items.map((n) => (n._id === item._id ? { ...n, isRead: true } : n))),
      );
      dispatch(setUnreadCount(Math.max(0, unreadCount - 1)));
    } catch (error) {
      message.error(getErrorMessage(error) || 'Không đánh dấu được đã đọc');
    }
  };

  const markAll = async () => {
    try {
      await notificationApi.markAllAsRead();
      dispatch(setNotifications(items.map((n) => ({ ...n, isRead: true }))));
      dispatch(setUnreadCount(0));
      message.success('Đã đánh dấu tất cả là đã đọc');
    } catch (error) {
      message.error(getErrorMessage(error) || 'Không thể đánh dấu đã đọc');
    }
  };

  const openItem = async (item: Notification) => {
    await markReadIfNeeded(item);
    const adminUser = isAdmin(currentUserRole);
    const effectiveType = item.displayType || item.type;
    if (
      item.targetPath &&
      !(adminUser && (item.targetPath.startsWith('/workflows/pending') || item.targetPath.startsWith('/workflows/processed')))
    ) {
      navigate(item.targetPath);
      return;
    }
    if (effectiveType === 'signature_required' || effectiveType === 'deadline_warning') {
      navigate(adminUser ? '/reports' : '/workflows/pending');
    } else if (
      item.isHandled ||
      effectiveType === 'submission_approved' ||
      effectiveType === 'submission_rejected' ||
      effectiveType === 'submission_returned' ||
      effectiveType === 'submission_cancelled' ||
      effectiveType === 'submission_in_progress'
    ) {
      navigate(
        adminUser
          ? effectiveType === 'submission_approved'
            ? '/document-numbers'
            : '/reports'
          : '/workflows/processed',
      );
    }
  };

  const handleViewFile = async (item: Notification, e: React.MouseEvent) => {
    e.stopPropagation();
    await markReadIfNeeded(item);

    if (!item.fileUrl) {
      message.warning('Hồ sơ này chưa có tệp PDF để xem');
      return;
    }

    const seq = ++pdfSeqRef.current;
    const title = item.displayTitle || item.title || 'Xem tệp hồ sơ';
    setViewingId(item._id);
    setPdfModal({
      open: true,
      loading: true,
      blob: null,
      isImage: false,
      title,
      fileName: `${title.replace(/[^\p{L}\p{N}_-]+/gu, '_')}.pdf`,
    });
    try {
      const raw = await workflowsApi.viewSubmissionFile(item.fileUrl);
      const { blob, isImage } = await normalizePdfOrImageBlob(raw);
      if (seq !== pdfSeqRef.current) return;
      setPdfModal((prev) => ({ ...prev, loading: false, blob, isImage }));
    } catch (error) {
      if (seq !== pdfSeqRef.current) return;
      setPdfModal({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
      message.error(getErrorMessage(error) || 'Không thể mở tệp hồ sơ');
    } finally {
      if (seq === pdfSeqRef.current) setViewingId(null);
    }
  };

  const closePdfModal = () => {
    pdfSeqRef.current += 1;
    setViewingId(null);
    setPdfModal({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
  };

  return (
    <div>
      <PageHeader
        title="Thông báo"
        
      />
      <Card
        size="small"
        className="border border-[var(--app-border)] bg-[var(--app-surface)] rounded-xl"
        extra={
          <Space wrap>
            <Button onClick={() => void load()} loading={loading}>
              Tải lại
            </Button>
            <Button type="primary" disabled={!unreadCount} onClick={() => void markAll()}>
              Đánh dấu đã đọc tất cả
            </Button>
          </Space>
        }
      >
        {loading && items.length === 0 ? (
          <div className="py-12 flex justify-center">
            <Spin />
          </div>
        ) : items.length === 0 ? (
          <Empty description="Chưa có thông báo nào" />
        ) : (
          <List
            dataSource={items}
            renderItem={(item) => {
              const effectiveType = item.displayType || item.type;
              const meta = TYPE_LABEL[effectiveType] || TYPE_LABEL.system;
              const canView = Boolean(item.canViewFile && item.fileUrl);
              const titleText = item.displayTitle || item.title;
              const messageText = item.displayMessage || item.message;

              return (
                <List.Item
                  className={`cursor-pointer rounded-lg px-3 transition-colors hover:bg-[var(--app-bg)] ${
                    !item.isRead
                      ? 'bg-[var(--app-accent-soft)]'
                      : item.isHandled
                        ? 'opacity-85'
                        : ''
                  }`}
                  onClick={() => void openItem(item)}
                  actions={[
                    ...(canView
                      ? [
                          <Button
                            key="view"
                            type="primary"
                            ghost
                            size="small"
                            icon={<EyeOutlined />}
                            loading={viewingId === item._id}
                            onClick={(e) => void handleViewFile(item, e)}
                          >
                            Xem đơn
                          </Button>,
                        ]
                      : []),
                    <span key="time" className="text-[var(--app-text-muted)] text-xs whitespace-nowrap">
                      {formatDateTime(item.createdAt)}
                    </span>,
                  ]}
                >
                  <List.Item.Meta
                    title={
                      <Space size={6} wrap>
                        {!item.isRead && <Tag color="blue">Mới</Tag>}
                        <Tag color={meta.color}>{meta.text}</Tag>
                        <span className={item.isHandled ? 'font-medium text-[var(--app-text)]' : 'font-semibold'}>
                          {titleText}
                        </span>
                      </Space>
                    }
                    description={<span className="text-[var(--app-text-muted)]">{messageText}</span>}
                  />
                </List.Item>
              );
            }}
          />
        )}
      </Card>

      <PdfViewerModal
        open={pdfModal.open}
        title={pdfModal.title}
        loading={pdfModal.loading}
        blob={pdfModal.blob}
        isImage={pdfModal.isImage}
        fileName={pdfModal.fileName}
        onClose={closePdfModal}
      />
    </div>
  );
}
