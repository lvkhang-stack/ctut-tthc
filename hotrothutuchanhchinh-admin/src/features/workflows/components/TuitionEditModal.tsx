import { useEffect, useState } from 'react';
import { Alert, Form, Input, Modal, Tag } from 'antd';
import { DollarOutlined } from '@ant-design/icons';
import type { PendingTask } from '../types/workflows.types';

const formatVndDigits = (raw: string): string => {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const parseDigits = (raw: string): number | null => {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
};

interface TuitionEditModalProps {
  open: boolean;
  task: PendingTask | null;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: (payload: { monthlyFee: number; totalPaidFee: number }) => Promise<void> | void;
}

export function TuitionEditModal({
  open,
  task,
  loading,
  onCancel,
  onConfirm,
}: TuitionEditModalProps) {
  const [monthlyInput, setMonthlyInput] = useState('');
  const [totalPaidInput, setTotalPaidInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open || !task) return;
    setMonthlyInput(
      task.tuitionMonthlyFee != null
        ? formatVndDigits(String(task.tuitionMonthlyFee))
        : task.tuitionMonthlyFeeText || '',
    );
    setTotalPaidInput(
      task.tuitionTotalPaidFee != null
        ? formatVndDigits(String(task.tuitionTotalPaidFee))
        : task.tuitionTotalPaidFeeText || '',
    );
    setErrorMsg('');
  }, [open, task]);

  const handleSubmit = async () => {
    const monthlyFee = parseDigits(monthlyInput);
    const totalPaidFee = parseDigits(totalPaidInput);
    if (monthlyFee == null || monthlyFee <= 0) {
      setErrorMsg('Vui lòng nhập Số tiền học phí phải nộp (đồng/tháng) lớn hơn 0.');
      return;
    }
    if (totalPaidFee == null || totalPaidFee < 0) {
      setErrorMsg('Vui lòng nhập Tổng học phí HSSV đã nộp trong khóa học (đồng) hợp lệ (≥ 0).');
      return;
    }
    setErrorMsg('');
    await onConfirm({ monthlyFee, totalPaidFee });
  };

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      onOk={() => void handleSubmit()}
      okText="Lưu & tái tạo PDF"
      cancelText="Hủy"
      confirmLoading={loading}
      width={520}
      title={
        <div className="flex items-center gap-2 pr-6">
          <DollarOutlined className="text-[var(--app-accent)]" />
          <span>Cập nhật học phí xác nhận (Phòng KH-TC)</span>
        </div>
      }
    >
      {task && (
        <div className="space-y-4 pt-1">
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Sinh viên: <strong className="text-[var(--app-text)]">{task.submittedBy}</strong>
                {task.studentCode ? ` (${task.studentCode})` : ''}
              </span>
              <Tag className="m-0 font-mono">{task.submissionCode}</Tag>
            </div>
            <div className="text-[var(--app-text-muted)]">{task.formName}</div>
          </div>

          <Alert
            type="info"
            showIcon
            message="Sau khi lưu, hệ thống sẽ tự động điền 2 số liệu này vào biểu mẫu và tái tạo bản PDF mới để kiểm tra, trình ký."
          />

          {errorMsg && <Alert type="error" showIcon message={errorMsg} />}

          <Form layout="vertical" requiredMark>
            <Form.Item
              label="Số tiền học phí phải nộp (đồng/tháng)"
              required
              extra="Nhập số tiền theo xác nhận của Phòng KH-TC (VD: 1.800.000)"
            >
              <Input
                value={monthlyInput}
                onChange={(e) => {
                  setMonthlyInput(formatVndDigits(e.target.value));
                  setErrorMsg('');
                }}
                placeholder="VD: 1.800.000"
                suffix="đồng/tháng"
                inputMode="numeric"
              />
            </Form.Item>

            <Form.Item
              label="Tổng học phí HSSV đã nộp trong khóa học (đồng)"
              required
              extra="Nhập tổng học phí SV đã nộp do Phòng KH-TC cung cấp (VD: 27.000.000 hoặc 0)"
              className="mb-0"
            >
              <Input
                value={totalPaidInput}
                onChange={(e) => {
                  setTotalPaidInput(formatVndDigits(e.target.value));
                  setErrorMsg('');
                }}
                placeholder="VD: 27.000.000"
                suffix="đồng"
                inputMode="numeric"
              />
            </Form.Item>
          </Form>
        </div>
      )}
    </Modal>
  );
}
