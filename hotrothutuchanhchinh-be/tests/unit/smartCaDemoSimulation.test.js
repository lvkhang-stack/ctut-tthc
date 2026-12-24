import axios from 'axios';
import { jest } from '@jest/globals';
import config from '../../src/config/index.js';
import {
  isDemoSmartCaUserId,
  normalizeSmartCaDemoId,
  requestSignature,
} from '../../src/modules/signatures/caAdapter.js';

describe('VNPT SmartCA Demo Simulation Mode', () => {
  const origDemoIds = [...(config.smartCa.demoUserIds || [])];
  const origDemoDelay = config.smartCa.demoDelayMs;

  afterEach(() => {
    jest.restoreAllMocks();
    config.smartCa.demoUserIds = [...origDemoIds];
    config.smartCa.demoDelayMs = origDemoDelay;
  });

  test('Nhận diện đúng các mã CCCD/MST mô phỏng mặc định và từ chối CCCD thật', () => {
    expect(normalizeSmartCaDemoId('0011 2233-4455')).toBe('001122334455');
    expect(isDemoSmartCaUserId('001122334455')).toBe(true);
    expect(isDemoSmartCaUserId('00112233445566778899')).toBe(true);
    expect(isDemoSmartCaUserId('092099001234')).toBe(false);
    expect(isDemoSmartCaUserId('')).toBe(false);
  });

  test('Tắt mô phỏng khi demoUserIds rỗng (SMARTCA_DEMO_USER_IDS=off)', () => {
    config.smartCa.demoUserIds = [];
    expect(isDemoSmartCaUserId('001122334455')).toBe(false);
    expect(isDemoSmartCaUserId('00112233445566778899')).toBe(false);
  });

  test('requestSignature với mã mô phỏng KHÔNG gọi HTTP tới VNPT và vẫn chờ delay + trả kết quả chuẩn', async () => {
    const axiosPostSpy = jest.spyOn(axios, 'post');
    const axiosGetSpy = jest.spyOn(axios, 'get');
    config.smartCa.demoDelayMs = 150;

    const started = Date.now();
    const res = await requestSignature({
      provider: 'smartca_vnpt',
      smartCaUsername: '001122334455',
      documentHash: 'a'.repeat(64),
      docId: 'DEMO_DOC_01',
      signer: {
        id: '660000000000000000000001',
        fullName: 'Nguyễn Thị Mẫu',
        email: 'mau@ctuet.edu.vn',
      },
    });
    const elapsed = Date.now() - started;

    expect(axiosPostSpy).not.toHaveBeenCalled();
    expect(axiosGetSpy).not.toHaveBeenCalled();
    expect(elapsed).toBeGreaterThanOrEqual(120);
    expect(res.provider).toBe('smartca_vnpt');
    expect(res.providerLabel).toBe('VNPT SmartCA');
    expect(res.isMock).toBe(true);
    expect(res.certSerial).toMatch(/^DEMO-SMARTCA-/);
    expect(res.transactionId).toMatch(/^DEMO-TRAN-/);
    expect(res.meta?.isDemoSimulation).toBe(true);
    expect(res.meta?.demoUserId).toBe('001122334455');
  });

  test('requestSignature cũng hỗ trợ mã 20 số 00112233445566778899', async () => {
    const axiosPostSpy = jest.spyOn(axios, 'post');
    config.smartCa.demoDelayMs = 50;

    const res = await requestSignature({
      provider: 'smartca_vnpt',
      smartCaUsername: '00112233445566778899',
      documentHash: 'b'.repeat(64),
      docId: 'DEMO_DOC_02',
      signer: {
        id: '660000000000000000000002',
        fullName: 'Trưởng Phòng Test',
        email: 'tp@ctuet.edu.vn',
      },
    });

    expect(axiosPostSpy).not.toHaveBeenCalled();
    expect(res.meta?.isDemoSimulation).toBe(true);
    expect(res.meta?.demoUserId).toBe('00112233445566778899');
  });
});
