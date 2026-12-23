import config from '../../src/config/index.js';
import { evaluateRuntimeEnv } from '../../src/config/envValidator.js';
import { listProviders, requestSignature } from '../../src/modules/signatures/caAdapter.js';

describe('envValidator — kiểm tra biến môi trường production', () => {
  test('báo lỗi nghiêm trọng khi thiếu MONGO_URI hoặc JWT secret yếu / trùng nhau ở production', () => {
    const res = evaluateRuntimeEnv({
      nodeEnv: 'production',
      mongoUri: '',
      jwt: { secret: 'short', refreshSecret: 'short' },
      clientUrls: ['http://localhost:5173'],
      allowMockSignatures: false,
      cloudinary: {},
      brevo: {},
      smtp: {},
      google: {},
    });

    expect(res.errors.length).toBeGreaterThanOrEqual(4);
    expect(res.errors.some((e) => e.includes('MONGO_URI'))).toBe(true);
    expect(res.errors.some((e) => e.includes('JWT_SECRET'))).toBe(true);
    expect(res.errors.some((e) => e.includes('khác nhau'))).toBe(true);
  });

  test('chấp nhận khi đủ MONGO_URI và 2 JWT secret mạnh khác nhau', () => {
    const res = evaluateRuntimeEnv({
      nodeEnv: 'production',
      mongoUri: 'mongodb+srv://u:p@cluster.mongodb.net/tthc_db',
      jwt: {
        secret: 'a'.repeat(48),
        refreshSecret: 'b'.repeat(48),
      },
      clientUrls: ['https://admin.ctut.edu.vn', 'https://tthc.ctut.edu.vn'],
      allowMockSignatures: false,
      cloudinary: { cloudName: 'demo', apiKey: 'k', apiSecret: 's' },
      brevo: { apiKey: 'xkeysib-123' },
      smtp: {},
      google: { clientId: 'gid' },
    });

    expect(res.errors).toHaveLength(0);
  });
});

describe('caAdapter — chặn ký số giả lập (mock) ở production', () => {
  const prevAllowMock = config.allowMockSignatures;
  const prevClientId = config.smartCa.clientId;
  const prevClientSecret = config.smartCa.clientSecret;

  afterEach(() => {
    config.allowMockSignatures = prevAllowMock;
    config.smartCa.clientId = prevClientId;
    config.smartCa.clientSecret = prevClientSecret;
  });

  test('ẩn provider chỉ có mock và từ chối ký mock khi allowMockSignatures = false', async () => {
    config.allowMockSignatures = false;
    config.smartCa.clientId = '';
    config.smartCa.clientSecret = '';

    const providers = listProviders().map((p) => p.value);
    expect(providers).toEqual(['smartca_vnpt', 'handwritten']);

    await expect(
      requestSignature({
        provider: 'smartca_vnpt',
        smartCaUsername: '092099001234',
        documentHash: 'a'.repeat(64),
        signer: { id: 'u1', fullName: 'Lanh dao', email: 'ld@ctut.edu.vn' },
      }),
    ).rejects.toThrow(/chưa cấu hình VNPT SmartCA/i);

    await expect(
      requestSignature({
        provider: 'usb_token',
        pin: '123456',
        documentHash: 'a'.repeat(64),
        signer: { id: 'u1', fullName: 'Lanh dao', email: 'ld@ctut.edu.vn' },
      }),
    ).rejects.toThrow(/USB Token chưa được tích hợp/i);
  });
});
