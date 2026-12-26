import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Form, Input, Modal, Radio, Space, Spin, Tooltip, Typography, Upload, message } from 'antd';
import {
  EditOutlined,
  LoadingOutlined,
  PaperClipOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
  UsbOutlined,
} from '@ant-design/icons';
import { PdfViewerModal, normalizePdfOrImageBlob } from '@/shared/components/ui/PdfViewerModal';
import { accountApi } from '@/features/account/services/accountApi';
import { setUser } from '@/features/auth/store/authSlice';
import { signaturesApi, type SignatureProvider } from '@/features/signatures/services/signaturesApi';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { getErrorMessage } from '@/shared/utils/errorHandler';
import { restrictDigitsInput } from '@/shared/utils/formInput';
import type {
  PendingTask,
  SignaturePlacement,
  SignatureStyleMode,
  StaffProcessMode,
} from '../types/workflows.types';
import { workflowsApi } from '../services/workflowsApi';
import { HandwrittenSignaturePad } from './HandwrittenSignaturePad';
import { SignaturePlacer } from './SignaturePlacer';

const SMARTCA_COUNTDOWN_SECONDS = 300; // 5 phút theo hạn giao dịch trên app VNPT SmartCA

const formatCountdown = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export interface SignApprovePayload {
  action: StaffProcessMode;
  comment?: string;
  signature?: {
    provider: string;
    pin?: string;
    smartCaUsername?: string;
    stampImageUrl?: string;
    signatureType?: SignatureStyleMode;
    placement?: SignaturePlacement;
  };
}

interface SignApproveModalProps {
  open: boolean;
  task: PendingTask | null;
  mode: StaffProcessMode;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: (payload: SignApprovePayload) => void;
}

export function SignApproveModal({
  open,
  task,
  mode,
  loading,
  onCancel,
  onConfirm,
}: SignApproveModalProps) {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const [form] = Form.useForm();
  const [providers, setProviders] = useState<SignatureProvider[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [smartCaPending, setSmartCaPending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [handDrawnDataUrl, setHandDrawnDataUrl] = useState<string | null>(null);
  const [handSource, setHandSource] = useState<'draw' | 'saved'>('draw');
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [localSignatureUrl, setLocalSignatureUrl] = useState('');
  const [localInitialSignatureUrl, setLocalInitialSignatureUrl] = useState('');
  const [signatureType, setSignatureType] = useState<SignatureStyleMode>('official');
  const [placement, setPlacement] = useState<SignaturePlacement | null>(null);
  const [attViewingIndex, setAttViewingIndex] = useState<number | null>(null);
  const [attModal, setAttModal] = useState<{
    open: boolean;
    loading: boolean;
    blob: Blob | null;
    isImage: boolean;
    title: string;
    fileName: string;
  }>({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
  const attSeqRef = useRef(0);

  const isDigitalSign = mode === 'sign';
  const isHandwritten = mode === 'handwritten';
  const requiresSignature = isDigitalSign || isHandwritten;
  const isInitialMode = isDigitalSign && signatureType === 'initial';
  const provider = Form.useWatch('provider', form);
  const savedSignatureUrl = localSignatureUrl || user?.signatureImageUrl || '';
  const savedInitialSignatureUrl =
    localInitialSignatureUrl || user?.initialSignatureImageUrl || '';
  const effectiveDigitalImageUrl = isInitialMode
    ? savedInitialSignatureUrl || savedSignatureUrl
    : savedSignatureUrl;

  const placementPreviewImage = isHandwritten
    ? handSource === 'saved'
      ? savedSignatureUrl
      : handDrawnDataUrl || ''
    : effectiveDigitalImageUrl;

  const placementBoxLabel = isHandwritten
    ? 'CHỮ KÝ TAY'
    : isInitialMode
      ? 'KÝ NHÁY'
      : 'CHỮ KÝ SỐ';

  const handlePlacementChange = useCallback(
    (next: SignaturePlacement) => setPlacement(next),
    [],
  );

  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    if (!open) return;
    const latestUser = userRef.current;
    form.resetFields();
    setSmartCaPending(false);
    setCountdown(0);
    setHandDrawnDataUrl(null);
    setLocalSignatureUrl('');
    setLocalInitialSignatureUrl('');
    setSignatureType(task?.signatureMode === 'initial' ? 'initial' : 'official');
    setPlacement(null);
    setHandSource(latestUser?.signatureImageUrl ? 'saved' : 'draw');
    form.setFieldsValue({ provider: 'smartca_vnpt' });

    if (!isDigitalSign) return;

    setLoadingProviders(true);
    signaturesApi
      .getProviders()
      .then((res) => {
        const list = (res.data.data || []).filter((item) => item.value !== 'handwritten');
        setProviders(list);
        if (latestUser?.smartCaUserId) {
          form.setFieldsValue({ smartCaUsername: latestUser.smartCaUserId });
        }
      })
      .catch(() => {
        setProviders([
          { value: 'smartca_vnpt', label: 'VNPT SmartCA', mode: 'remote' },
          { value: 'smartca_viettel', label: 'Viettel SmartCA', mode: 'remote' },
          { value: 'usb_token', label: 'USB Token', mode: 'local' },
        ]);
        if (latestUser?.smartCaUserId) {
          form.setFieldsValue({ smartCaUsername: latestUser.smartCaUserId });
        }
      })
      .finally(() => setLoadingProviders(false));
  }, [open, isDigitalSign, form, task?.signatureMode]);

  const handleUploadSignature = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      message.error('Vui lòng chọn file ảnh (PNG/JPG)');
      return false;
    }
    if (file.size > 3 * 1024 * 1024) {
      message.error('Ảnh chữ ký tối đa 3MB');
      return false;
    }

    try {
      setUploadingSignature(true);
      const response = isInitialMode
        ? await accountApi.uploadInitialSignatureImage(file)
        : await accountApi.uploadSignatureImage(file);
      const updatedUser = response.data.data;
      dispatch(setUser(updatedUser));
      if (isInitialMode) {
        setLocalInitialSignatureUrl(updatedUser.initialSignatureImageUrl || '');
      } else {
        setLocalSignatureUrl(updatedUser.signatureImageUrl || '');
      }
      if (isHandwritten) setHandSource('saved');
      form.setFields([{ name: 'signatureImage', errors: [] }]);
      message.success(
        isInitialMode
          ? 'Đã tải ảnh chữ ký nháy'
          : isDigitalSign
            ? 'Đã tải ảnh chữ ký — có thể dùng để ký số'
            : 'Đã tải ảnh chữ ký — có thể dùng để ký tay',
      );
    } catch (error) {
      message.error(getErrorMessage(error));
    } finally {
      setUploadingSignature(false);
    }
    return false;
  };

  const isSmartCaProvider = String(provider || 'smartca_vnpt').startsWith('smartca_');

  useEffect(() => {
    if (!loading || !isDigitalSign || !isSmartCaProvider) {
      setSmartCaPending(false);
      setCountdown(0);
      return undefined;
    }
    setSmartCaPending(true);
    setCountdown(SMARTCA_COUNTDOWN_SECONDS);
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loading, isDigitalSign, isSmartCaProvider]);

  const title = useMemo(() => {
    if (isHandwritten) return 'Ký tay & duyệt hồ sơ';
    if (isDigitalSign) {
      return isInitialMode ? 'Ký nháy (ký số PAdES) & chuyển duyệt' : 'Ký số & duyệt hồ sơ';
    }
    return 'Xác nhận duyệt hồ sơ';
  }, [isDigitalSign, isHandwritten, isInitialMode]);

  const handleOk = async () => {
    const values = await form.validateFields();

    if (!requiresSignature) {
      onConfirm({ action: 'approve', comment: values.comment || undefined });
      return;
    }

    if (isHandwritten) {
      const stampImageUrl =
        handSource === 'saved' && savedSignatureUrl ? savedSignatureUrl : handDrawnDataUrl;
      if (!stampImageUrl) {
        message.error('Vui lòng vẽ chữ ký hoặc tải ảnh chữ ký đã lưu');
        if (handSource === 'draw') {
          form.setFields([
            {
              name: 'handwritten',
              errors: ['Vui lòng vẽ chữ ký hoặc chọn ảnh chữ ký đã lưu'],
            },
          ]);
        }
        return;
      }
      onConfirm({
        action: 'handwritten',
        comment: values.comment || undefined,
        signature: {
          provider: 'handwritten',
          stampImageUrl,
          placement: placement || undefined,
        },
      });
      return;
    }

    if (!effectiveDigitalImageUrl) {
      form.setFields([
        {
          name: 'signatureImage',
          errors: [
            isInitialMode
              ? 'Vui lòng tải ảnh chữ ký nháy (hoặc ảnh chữ ký chính) trước khi ký'
              : 'Vui lòng tải ảnh chữ ký trước khi ký số',
          ],
        },
      ]);
      return;
    }

    onConfirm({
      action: 'sign',
      comment: values.comment || undefined,
      signature: {
        provider: values.provider,
        pin: values.pin,
        smartCaUsername: values.smartCaUsername,
        stampImageUrl: effectiveDigitalImageUrl,
        signatureType,
        placement: placement || undefined,
      },
    });
  };

  return (
    <Modal
      open={open}
      title={title}
      okText={
        isHandwritten
          ? 'Ký tay & duyệt'
          : isDigitalSign
            ? isInitialMode
              ? 'Ký nháy & chuyển bước'
              : 'Ký số & duyệt'
            : 'Duyệt'
      }
      cancelText="Hủy"
      onCancel={loading ? undefined : onCancel}
      onOk={handleOk}
      confirmLoading={loading}
      maskClosable={!loading}
      closable={!loading}
      cancelButtonProps={{ disabled: !!loading }}
      destroyOnClose
      width={requiresSignature ? 680 : 560}
    >
      {task && (
        <div className="mb-4">
          <Typography.Text strong>{task.formName}</Typography.Text>
          <div className="text-[var(--app-text-muted)] text-sm">
            Mã hồ sơ: {task.submissionCode} · Bước: {task.currentStep}
          </div>
        </div>
      )}

      {isHandwritten ? (
        <Alert
          type="info"
          showIcon
          className="mb-4"
          message="Đã chọn hình thức ký tay"
          description="Vẽ chữ ký hoặc dùng ảnh đã lưu, rồi kéo khung chữ ký tới vị trí mong muốn trên tài liệu."
        />
      ) : isDigitalSign ? (
        <Alert
          type="info"
          showIcon
          className="mb-4"
          message={
            isInitialMode
              ? 'Chế độ Ký nháy (ký số PAdES)'
              : 'Chế độ Ký chính thức (ký số PAdES)'
          }
          description={
            isInitialMode
              ? 'Vẫn ký số hợp lệ qua VNPT SmartCA (PAdES), nhưng trên mặt giấy chỉ hiển thị ảnh chữ ký nháy nhỏ gọn, không hiện khung chữ Ký bởi / Ngày ký.'
              : 'Xác thực VNPT SmartCA và dán khối chữ ký chính thức (ảnh chữ ký, Ký bởi, Ngày ký) vào vị trí đã chọn trên văn bản.'
          }
        />
      ) : (
        <Alert
          type="success"
          showIcon
          className="mb-4"
          message="Đã chọn duyệt thường"
          description="Không bắt buộc ký. Có thể thêm ghi chú rồi xác nhận duyệt."
        />
      )}

      <Spin spinning={loadingProviders}>
        <Form form={form} layout="vertical" disabled={!!loading}>
          {isHandwritten && (
            <>
              <Form.Item label="Nguồn chữ ký tay">
                <Radio.Group
                  value={handSource}
                  onChange={(e) => setHandSource(e.target.value)}
                  className="w-full"
                >
                  <Space direction="vertical">
                    <Radio value="draw">
                      <EditOutlined /> Vẽ chữ ký ngay
                    </Radio>
                    <Radio value="saved">Dùng ảnh chữ ký đã lưu</Radio>
                  </Space>
                </Radio.Group>
              </Form.Item>

              {handSource === 'draw' ? (
                <Form.Item name="handwritten" label="Khung ký tay">
                  <HandwrittenSignaturePad onChange={setHandDrawnDataUrl} />
                </Form.Item>
              ) : (
                <div className="mb-4 p-3 border border-[var(--app-border)] rounded-md bg-[var(--app-bg)] space-y-3">
                  {savedSignatureUrl ? (
                    <img
                      src={savedSignatureUrl}
                      alt="Ảnh chữ ký đã lưu"
                      className="max-h-28 object-contain bg-white p-1.5 border border-[var(--app-border)] rounded"
                    />
                  ) : (
                    <Typography.Text type="secondary">
                      Chưa có ảnh chữ ký. Tải ảnh lên ngay tại đây để dùng ký tay.
                    </Typography.Text>
                  )}
                  <Upload
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    showUploadList={false}
                    beforeUpload={(file) => {
                      void handleUploadSignature(file);
                      return false;
                    }}
                  >
                    <Button
                      icon={<UploadOutlined />}
                      loading={uploadingSignature}
                      type={savedSignatureUrl ? 'default' : 'primary'}
                    >
                      {savedSignatureUrl ? 'Đổi ảnh chữ ký' : 'Tải ảnh chữ ký'}
                    </Button>
                  </Upload>
                </div>
              )}
            </>
          )}

          {isDigitalSign && (
            <>
              <Form.Item label="Thể thức ký trên văn bản">
                <Radio.Group
                  optionType="button"
                  buttonStyle="solid"
                  className="flex flex-wrap gap-1.5 w-full [&_.ant-radio-button-wrapper]:flex-1 [&_.ant-radio-button-wrapper]:min-w-[140px] [&_.ant-radio-button-wrapper]:text-center [&_.ant-radio-button-wrapper]:h-auto [&_.ant-radio-button-wrapper]:py-1.5 [&_.ant-radio-button-wrapper]:leading-snug [&_.ant-radio-button-wrapper]:rounded-md [&_.ant-radio-button-wrapper::before]:hidden"
                  value={signatureType}
                  onChange={(e) => setSignatureType(e.target.value as SignatureStyleMode)}
                  options={[
                    { value: 'initial', label: 'Ký nháy (chỉ ảnh nhỏ gọn)' },
                    { value: 'official', label: 'Ký chính thức (đầy đủ)' },
                  ]}
                />
              </Form.Item>

              <Form.Item
                name="signatureImage"
                label={isInitialMode ? 'Ảnh chữ ký nháy' : 'Ảnh chữ ký'}
              >
                <div className="p-3 border border-[var(--app-border)] rounded-md bg-[var(--app-bg)] space-y-3">
                  {effectiveDigitalImageUrl ? (
                    <img
                      src={effectiveDigitalImageUrl}
                      alt={isInitialMode ? 'Ảnh chữ ký nháy' : 'Ảnh chữ ký'}
                      className="max-h-24 object-contain bg-white p-1.5 border border-[var(--app-border)] rounded"
                    />
                  ) : (
                    <Typography.Text type="secondary">
                      {isInitialMode
                        ? 'Chưa có ảnh chữ ký nháy. Tải ảnh lên ngay tại đây.'
                        : 'Chưa có ảnh chữ ký. Tải ảnh lên ngay tại đây để dùng ký số.'}
                    </Typography.Text>
                  )}
                  {isInitialMode && !savedInitialSignatureUrl && savedSignatureUrl && (
                    <div className="text-xs text-[var(--app-text-muted)]">
                      Đang dùng ảnh chữ ký chính vì tài khoản chưa tải riêng ảnh chữ ký nháy.
                    </div>
                  )}
                  <Upload
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    showUploadList={false}
                    beforeUpload={(file) => {
                      void handleUploadSignature(file);
                      return false;
                    }}
                  >
                    <Button
                      icon={<UploadOutlined />}
                      loading={uploadingSignature}
                      type={effectiveDigitalImageUrl ? 'default' : 'primary'}
                    >
                      {isInitialMode
                        ? savedInitialSignatureUrl
                          ? 'Đổi ảnh chữ ký nháy'
                          : 'Tải riêng ảnh chữ ký nháy'
                        : savedSignatureUrl
                          ? 'Đổi ảnh chữ ký'
                          : 'Tải ảnh chữ ký'}
                    </Button>
                  </Upload>
                </div>
              </Form.Item>

              <Form.Item
                name="provider"
                label="Phương thức ký số"
                rules={[{ required: true, message: 'Chọn phương thức ký số' }]}
              >
                <Radio.Group className="w-full">
                  <Space direction="vertical" className="w-full">
                    {(providers.length
                      ? providers
                      : [
                          { value: 'smartca_vnpt', label: 'VNPT SmartCA', mode: 'remote' },
                          { value: 'usb_token', label: 'USB Token', mode: 'local' },
                        ]
                    ).map((item) => (
                      <Radio key={item.value} value={item.value}>
                        {item.mode === 'local' ? <UsbOutlined /> : <SafetyCertificateOutlined />}{' '}
                        {item.label}
                      </Radio>
                    ))}
                  </Space>
                </Radio.Group>
              </Form.Item>

              {provider?.startsWith('smartca_') && (
                <>
                  {!user?.smartCaUserId && (
                    <Alert
                      type="warning"
                      showIcon
                      className="mb-3"
                      message="Chưa tích hợp SmartCA trên tài khoản"
                      description="Vào Cài đặt tài khoản → Tích hợp VNPT SmartCA để gắn CCCD/MST thuê bao. Có thể nhập tạm bên dưới cho lần ký này."
                    />
                  )}
                  <Form.Item
                    name="smartCaUsername"
                    label="CCCD / MST thuê bao SmartCA"
                    rules={[{ required: true, message: 'Nhập CCCD hoặc MST của thuê bao SmartCA' }]}
                    extra={
                      user?.smartCaUserId
                        ? 'Đã điền từ Cài đặt tài khoản. Có thể sửa nếu cần dùng thuê bao khác lần này.'
                        : 'Nhập CCCD đã kích hoạt VNPT SmartCA. Mở ứng dụng trên điện thoại để duyệt khi hệ thống gửi yêu cầu.'
                    }
                  >
                    <Input placeholder="Nhập số CCCD hoặc MST" inputMode="numeric" />
                  </Form.Item>
                </>
              )}

              {provider === 'usb_token' && (
                <Form.Item
                  name="pin"
                  label="Mã PIN USB Token"
                  normalize={(v) => restrictDigitsInput(v, 12)}
                  validateFirst
                  rules={[
                    { required: true, message: 'Nhập mã PIN' },
                    { min: 4, message: 'PIN tối thiểu 4 chữ số' },
                    {
                      pattern: /^\d{4,12}$/,
                      message: 'PIN chỉ gồm 4–12 chữ số',
                    },
                  ]}
                >
                  <Input.Password placeholder="Nhập PIN token (chỉ số)" maxLength={12} inputMode="numeric" />
                </Form.Item>
              )}

              {smartCaPending && (
                <Alert
                  type="warning"
                  showIcon
                  className="mb-4"
                  message={`Đang chờ duyệt trên ứng dụng VNPT SmartCA (${formatCountdown(countdown)})`}
                  description="Mở ứng dụng VNPT SmartCA trên điện thoại và phê duyệt giao dịch. Hệ thống sẽ tự hoàn tất ngay sau khi xác nhận."
                />
              )}
            </>
          )}

          {task?.attachments && task.attachments.length > 0 && (
            <div className="mb-4 p-3 rounded-lg border border-amber-300/60 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-700/60 overflow-hidden">
              <div className="text-xs font-semibold text-amber-900 dark:text-amber-200 mb-2">
                Minh chứng học tập đính kèm ({task.attachments.length} tệp)
              </div>
              <div className="flex flex-wrap gap-2 min-w-0">
                {task.attachments.map((att) => (
                  <Tooltip key={`${att.index}-${att.fileName}`} title={att.fileName}>
                    <button
                      type="button"
                      disabled={attViewingIndex === att.index}
                      className="inline-flex items-center gap-1.5 max-w-full min-w-0 px-2.5 py-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-accent)] hover:text-[var(--app-accent)] text-xs text-[var(--app-text)] cursor-pointer transition-colors disabled:opacity-60"
                      onClick={async () => {
                        const seq = ++attSeqRef.current;
                        setAttViewingIndex(att.index);
                        setAttModal({
                          open: true,
                          loading: true,
                          blob: null,
                          isImage: false,
                          title: `Minh chứng: ${att.fileName}`,
                          fileName: att.fileName,
                        });
                        try {
                          const raw = await workflowsApi.viewSubmissionAttachment(
                            task.submissionId,
                            att.index,
                          );
                          const { blob, isImage } = await normalizePdfOrImageBlob(raw);
                          if (seq !== attSeqRef.current) return;
                          setAttModal((prev) => ({ ...prev, loading: false, blob, isImage }));
                        } catch (err) {
                          if (seq !== attSeqRef.current) return;
                          setAttModal({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
                          message.error(getErrorMessage(err) || 'Không mở được tệp minh chứng');
                        } finally {
                          if (seq === attSeqRef.current) setAttViewingIndex(null);
                        }
                      }}
                    >
                      {attViewingIndex === att.index ? (
                        <LoadingOutlined className="shrink-0 text-[var(--app-accent)]" />
                      ) : (
                        <PaperClipOutlined className="shrink-0 text-[var(--app-text-muted)]" />
                      )}
                      <span className="truncate">{att.fileName}</span>
                    </button>
                  </Tooltip>
                ))}
              </div>
            </div>
          )}

          {requiresSignature && (
            <Form.Item label="Vị trí chữ ký trên tài liệu">
              {task?.fileUrl ? (
                <SignaturePlacer
                  fileUrl={task.fileUrl}
                  signatureImageUrl={placementPreviewImage || undefined}
                  signerName={user?.fullName || ''}
                  boxLabel={placementBoxLabel}
                  signatureType={isDigitalSign ? signatureType : 'official'}
                  onChange={handlePlacementChange}
                />
              ) : (
                <Alert
                  type="warning"
                  showIcon
                  message="Không có tệp để chọn vị trí. Chữ ký sẽ được đặt ở trang xác nhận cuối tài liệu."
                />
              )}
            </Form.Item>
          )}

          <Form.Item name="comment" label="Ghi chú (tuỳ chọn)">
            <Input.TextArea rows={3} placeholder="Ghi chú khi duyệt / ký" />
          </Form.Item>
        </Form>
      </Spin>

      <PdfViewerModal
        open={attModal.open}
        title={attModal.title}
        loading={attModal.loading}
        blob={attModal.blob}
        isImage={attModal.isImage}
        fileName={attModal.fileName}
        onClose={() => {
          attSeqRef.current += 1;
          setAttViewingIndex(null);
          setAttModal({ open: false, loading: false, blob: null, isImage: false, title: '', fileName: '' });
        }}
      />
    </Modal>
  );
}
