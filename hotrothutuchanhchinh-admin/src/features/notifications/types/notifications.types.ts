export interface Notification {
  _id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  entityType?: string;
  entityId?: string;
  createdAt: string;
  /** Đường dẫn file đơn (enrich từ BE) */
  fileUrl?: string | null;
  formName?: string | null;
  canViewFile?: boolean;
  /** Trạng thái đồng bộ theo tiến độ thực tế của hồ sơ */
  isHandled?: boolean;
  resolvedStatus?: 'active' | 'completed' | 'rejected' | 'cancelled' | 'returned' | 'forwarded' | string;
  displayType?: string;
  displayTitle?: string;
  displayMessage?: string;
  targetPath?: string;
}
