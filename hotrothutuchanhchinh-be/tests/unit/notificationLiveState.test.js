import { resolveNotificationLiveState } from '../../src/modules/notifications/notification.service.js';

describe('notificationService.resolveNotificationLiveState', () => {
  const baseNotif = {
    type: 'signature_required',
    title: 'Hồ sơ chờ xử lý: Giấy xác nhận tình trạng học tập của sinh viên (QĐ 50/2026/QĐ-TTg)',
    message: 'Đơn mã 3A49E0 của CHÂU TRƯỜNG HẢI đang chờ bạn ở bước «Phó Hiệu trưởng».',
  };

  test('hồ sơ đã hoàn tất → chuyển nhãn sang Hoàn tất và điều hướng về /workflows/processed', () => {
    const state = resolveNotificationLiveState(baseNotif, {
      userId: 'u-pht',
      file: { trangThai: 'da_duyet' },
      instance: {
        status: 'completed',
        currentStepOrder: 3,
        steps: [{ stepOrder: 3, handledBy: 'u-pht', action: 'signed', handledAt: new Date() }],
      },
    });
    expect(state.isHandled).toBe(true);
    expect(state.displayType).toBe('submission_approved');
    expect(state.displayTitle).toContain('Hồ sơ đã hoàn tất:');
    expect(state.displayMessage).toContain('đã ký số');
    expect(state.displayMessage).not.toContain('bạn');
    expect(state.targetPath).toBe('/workflows/processed');
  });

  test('hồ sơ đã từ chối → chuyển nhãn sang Từ chối và không còn câu đang chờ bạn', () => {
    const state = resolveNotificationLiveState(baseNotif, {
      userId: 'u-pht',
      file: { trangThai: 'tu_choi' },
      instance: {
        status: 'rejected',
        currentStepOrder: 3,
        steps: [{ stepOrder: 3, handledBy: 'u-pht', action: 'rejected', handledAt: new Date() }],
      },
    });
    expect(state.isHandled).toBe(true);
    expect(state.displayType).toBe('submission_rejected');
    expect(state.displayTitle).toContain('Hồ sơ đã từ chối:');
    expect(state.displayMessage).not.toContain('đang chờ bạn');
    expect(state.targetPath).toBe('/workflows/processed');
  });

  test('người dùng đã ký nháy ở bước 2 và chuyển sang bước 3 → hiện Đã chuyển bước', () => {
    const state = resolveNotificationLiveState(
      {
        ...baseNotif,
        message: 'Đơn mã 3A49E0 của CHÂU TRƯỜNG HẢI đang chờ bạn ở bước «Trưởng phòng».',
      },
      {
        userId: 'u-tp',
        file: { trangThai: 'cho_duyet' },
        instance: {
          status: 'in_progress',
          currentStepOrder: 3,
          workflowId: {
            steps: [
              { stepOrder: 2, stepName: 'Trưởng phòng ký nháy', role: 'department_head' },
              { stepOrder: 3, stepName: 'Phó Hiệu trưởng ký', role: 'vice_principal' },
            ],
          },
          steps: [{ stepOrder: 2, handledBy: 'u-tp', action: 'signed', handledAt: new Date() }],
        },
      },
    );
    expect(state.isHandled).toBe(true);
    expect(state.displayType).toBe('submission_in_progress');
    expect(state.displayTitle).toContain('Hồ sơ đã chuyển bước:');
    expect(state.displayMessage).toContain('Phó Hiệu trưởng ký');
    expect(state.targetPath).toBe('/workflows/processed');
  });

  test('hồ sơ vẫn đang chờ ở bước của mình → giữ nguyên Chờ xử lý và điều hướng /workflows/pending', () => {
    const state = resolveNotificationLiveState(baseNotif, {
      userId: 'u-pht',
      file: { trangThai: 'cho_duyet' },
      instance: {
        status: 'in_progress',
        currentStepOrder: 3,
        steps: [{ stepOrder: 2, handledBy: 'u-tp', action: 'signed', handledAt: new Date() }],
      },
    });
    expect(state.isHandled).toBe(false);
    expect(state.displayType).toBe('signature_required');
    expect(state.displayTitle).toBe(baseNotif.title);
    expect(state.targetPath).toBe('/workflows/pending');
  });
});
