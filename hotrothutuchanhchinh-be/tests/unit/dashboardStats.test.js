import { resolveRecentStatusView } from '../../src/modules/dashboard/dashboard.service.js';

describe('dashboardService.resolveRecentStatusView', () => {
  test('hồ sơ đang ở bước 2 không hiển thị mâu thuẫn "Đã phê duyệt" từ bước 1', () => {
    const view = resolveRecentStatusView({
      status: 'in_progress',
      currentStepOrder: 2,
      workflowId: {
        steps: [
          { stepOrder: 1, stepName: 'Chuyên viên phòng kiểm tra', role: 'phong_assistant' },
          { stepOrder: 2, stepName: 'Trưởng phòng ký', role: 'department_head' },
        ],
      },
      steps: [{ stepOrder: 1, action: 'approve' }],
    });
    expect(view).toEqual({
      status: 'pending',
      authType: 'Chờ Trưởng phòng ký',
    });
  });

  test('hồ sơ trả về sinh viên (status=pending, currentStepOrder=0) có nhãn riêng không lẫn với chờ duyệt', () => {
    const view = resolveRecentStatusView({
      status: 'pending',
      currentStepOrder: 0,
      steps: [{ stepOrder: 1, action: 'returned' }],
    });
    expect(view).toEqual({
      status: 'returned',
      authType: 'Chờ sinh viên chỉnh sửa',
    });
  });

  test('hồ sơ SV đã rút (cancelled) không rơi về pending', () => {
    const view = resolveRecentStatusView({
      status: 'cancelled',
      currentStepOrder: 1,
      steps: [{ stepOrder: 0, action: 'withdrawn' }],
    });
    expect(view).toEqual({
      status: 'cancelled',
      authType: '',
    });
  });

  test('hồ sơ hoàn tất và từ chối trả về đúng trạng thái', () => {
    expect(
      resolveRecentStatusView({
        status: 'completed',
        steps: [{ stepOrder: 3, action: 'sign' }],
      }),
    ).toEqual({ status: 'approved', authType: 'Đã ký số' });

    expect(
      resolveRecentStatusView({
        status: 'rejected',
        steps: [{ stepOrder: 2, action: 'reject' }],
      }),
    ).toEqual({ status: 'rejected', authType: 'Đã từ chối' });
  });
});
