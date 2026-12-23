import {
  CTUT_KHOAS,
  CTUT_PHONG_BANS,
  CTUT_PHONG_CHUC_NANG,
  CTUT_TRUNG_TAM,
  matchCatalogEntry,
} from '../../src/config/ctutOrganization.js';
import { KHOA_CODE_REGEX, KHOA_NAME_REGEX } from '../../src/shared/validators/khoaText.js';
import { ORG_CODE_REGEX } from '../../src/shared/validators/organizationText.js';

describe('Danh mục cơ cấu tổ chức CTUT (8 Phòng, 4 Trung tâm, 8 Khoa)', () => {
  test('đủ đúng số lượng đơn vị và không trùng mã / tên', () => {
    expect(CTUT_PHONG_CHUC_NANG).toHaveLength(8);
    expect(CTUT_TRUNG_TAM).toHaveLength(4);
    expect(CTUT_PHONG_BANS).toHaveLength(12);
    expect(CTUT_KHOAS).toHaveLength(8);

    const pbCodes = CTUT_PHONG_BANS.map((u) => u.code);
    expect(new Set(pbCodes).size).toBe(pbCodes.length);

    const khoaCodes = CTUT_KHOAS.map((k) => k.code);
    expect(new Set(khoaCodes).size).toBe(khoaCodes.length);
  });

  test('tất cả mã và tên đều hợp lệ theo ràng buộc Schema MongoDB', () => {
    for (const u of CTUT_PHONG_BANS) {
      expect(u.code.length).toBeLessThanOrEqual(15);
      expect(ORG_CODE_REGEX.test(u.code)).toBe(true);
      expect(u.name.length).toBeLessThanOrEqual(120);
      expect(['phong', 'trung_tam']).toContain(u.kind);
      expect(u.website).toMatch(/^https?:\/\/.+\.ctuet\.edu\.vn/i);
    }

    for (const k of CTUT_KHOAS) {
      expect(k.code.length).toBeLessThanOrEqual(15);
      expect(KHOA_CODE_REGEX.test(k.code)).toBe(true);
      expect(k.name.length).toBeLessThanOrEqual(100);
      expect(KHOA_NAME_REGEX.test(k.name)).toBe(true);
      expect(k.website).toMatch(/^https?:\/\/.+\.ctuet\.edu\.vn/i);
    }
  });

  test('nhận diện và quy đổi chính xác các tên gọi cũ (alias) tránh trùng lặp dữ liệu', () => {
    expect(
      matchCatalogEntry(CTUT_PHONG_BANS, {
        name: 'Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp',
      })?.code,
    ).toBe('PCTCTQLSVKN');

    expect(
      matchCatalogEntry(CTUT_PHONG_BANS, { name: 'Phòng Tài chính - Kế toán' })?.code,
    ).toBe('PKHTC');

    expect(
      matchCatalogEntry(CTUT_PHONG_BANS, { name: 'Trung tâm CNTT' })?.code,
    ).toBe('TTCDS');

    expect(
      matchCatalogEntry(CTUT_KHOAS, { name: 'Khoa Điện - Điện tử' })?.code,
    ).toBe('DDT');

    expect(
      matchCatalogEntry(CTUT_KHOAS, { name: 'Khoa Công nghệ thực phẩm' })?.code,
    ).toBe('CNSHCHTP');

    expect(
      matchCatalogEntry(CTUT_KHOAS, { name: 'Khoa Khoa học xã hội' })?.code,
    ).toBe('LNN');
  });
});
