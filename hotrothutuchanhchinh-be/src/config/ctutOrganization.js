/**
 * Cơ cấu tổ chức chính thức của Trường Đại học Kỹ thuật - Công nghệ Cần Thơ (CTUT):
 * - 08 Phòng chức năng (kind: 'phong')
 * - 04 Trung tâm (kind: 'trung_tam')
 * - 08 Khoa chuyên môn (Khoa)
 */

export const normalizeOrgMatchKey = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s*-\s*/g, ' - ')
    .replace(/\s+/g, ' ');

export const CTUT_PHONG_CHUC_NANG = [
  {
    code: 'PQLDT',
    name: 'Phòng Quản lý đào tạo',
    kind: 'phong',
    website: 'http://pdaotao.ctuet.edu.vn/?MenuID=319',
    aliases: ['Phòng Đào tạo', 'Phòng Quản lý Đào tạo'],
  },
  {
    code: 'PKTDBCL',
    name: 'Phòng Khảo thí - Đảm bảo chất lượng',
    kind: 'phong',
    website: 'http://phongdbcl.ctuet.edu.vn/',
    aliases: [
      'Phòng Khảo thí và Đảm bảo chất lượng',
      'Phòng Đảm bảo chất lượng',
      'Phòng Khảo thí – Đảm bảo chất lượng',
    ],
  },
  {
    code: 'PCTCTQLSVKN',
    name: 'Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp',
    kind: 'phong',
    website: 'http://phongctct.ctuet.edu.vn/',
    aliases: [
      'Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp',
      'Phòng Công tác chính trị - Quản lý sinh viên',
      'Phòng Công tác Chính trị - Quản lý sinh viên',
      'Phòng Công tác sinh viên',
      'Phòng CTSV',
    ],
  },
  {
    code: 'PQLKHCN',
    name: 'Phòng Quản lý khoa học công nghệ - Đổi mới sáng tạo - Hợp tác quốc tế',
    kind: 'phong',
    website: 'http://phongnckh.ctuet.edu.vn/',
    aliases: [
      'Phòng Quản lý khoa học công nghệ - Hợp tác quốc tế',
      'Phòng Khoa học công nghệ - Hợp tác quốc tế',
      'Phòng Nghiên cứu khoa học',
    ],
  },
  {
    code: 'PTCHC',
    name: 'Phòng Tổ chức - Hành chính',
    kind: 'phong',
    website: 'https://phongtchc.ctuet.edu.vn/',
    aliases: ['Phòng Tổ chức Hành chính', 'Phòng Tổ chức – Hành chính', 'Phòng Hành chính - Tổ chức'],
  },
  {
    code: 'PQTTB',
    name: 'Phòng Quản trị - Thiết bị',
    kind: 'phong',
    website: 'http://phongqttb.ctuet.edu.vn/',
    aliases: ['Phòng Quản trị Thiết bị', 'Phòng Quản trị – Thiết bị'],
  },
  {
    code: 'PKHTC',
    name: 'Phòng Kế hoạch - Tài chính',
    kind: 'phong',
    website: 'https://phongtckt.ctuet.edu.vn/',
    aliases: ['Phòng Tài chính - Kế toán', 'Phòng Kế hoạch – Tài chính', 'Phòng Kế hoạch Tài chính'],
  },
  {
    code: 'PKTPCTT',
    name: 'Phòng Kiểm tra - Pháp chế - Truyền thông',
    kind: 'phong',
    website: 'https://phongttpc.ctuet.edu.vn/',
    aliases: [
      'Phòng Thanh tra - Pháp chế',
      'Phòng Thanh tra - Pháp chế - Truyền thông',
      'Phòng Kiểm tra – Pháp chế – Truyền thông',
    ],
  },
];

export const CTUT_TRUNG_TAM = [
  {
    code: 'TTNNTH',
    name: 'Trung tâm Ngoại ngữ - Tin học',
    kind: 'trung_tam',
    website: 'http://trungtamnnth.ctuet.edu.vn/',
    aliases: ['Trung tâm Ngoại ngữ – Tin học', 'Trung tâm Ngoại ngữ Tin học'],
  },
  {
    code: 'TTDTBD',
    name: 'Trung tâm Đào tạo - Bồi dưỡng',
    kind: 'trung_tam',
    website: 'http://trungtamdtbd.ctuet.edu.vn/',
    aliases: ['Trung tâm Đào tạo – Bồi dưỡng', 'Trung tâm Đào tạo Bồi dưỡng'],
  },
  {
    code: 'TTKHCNKN',
    name: 'Trung tâm Khoa học công nghệ - Đổi mới sáng tạo - Khởi nghiệp',
    kind: 'trung_tam',
    website: 'https://trungtamkhcn.ctuet.edu.vn/',
    aliases: [
      'Trung tâm Khoa học công nghệ – Đổi mới sáng tạo – Khởi nghiệp',
      'Trung tâm Nghiên cứu khoa học - Khởi nghiệp',
    ],
  },
  {
    code: 'TTCDS',
    name: 'Trung tâm Chuyển đổi số',
    kind: 'trung_tam',
    website: 'https://dxc.ctuet.edu.vn/',
    aliases: ['Trung tâm Công nghệ thông tin', 'Trung tâm CNTT', 'Trung tâm Chuyển đổi số - Thư viện'],
  },
];

export const CTUT_PHONG_BANS = [...CTUT_PHONG_CHUC_NANG, ...CTUT_TRUNG_TAM];

export const CTUT_KHOAS = [
  {
    code: 'CNTT',
    name: 'Khoa Công nghệ thông tin',
    website: 'http://khoacntt.ctuet.edu.vn/',
    aliases: ['Khoa Công nghệ Thông tin'],
  },
  {
    code: 'DDT',
    name: 'Khoa Điện – Điện tử',
    website: 'https://khoaddt.ctuet.edu.vn/',
    aliases: ['Khoa Điện - Điện tử', 'Khoa Điện Điện tử', 'Khoa Điện — Điện tử'],
  },
  {
    code: 'KTCK',
    name: 'Khoa Kỹ thuật Cơ khí',
    website: 'http://khoaktck.ctuet.edu.vn/',
    aliases: ['Khoa Kỹ thuật cơ khí'],
  },
  {
    code: 'KTXD',
    name: 'Khoa Kỹ thuật Xây dựng',
    website: 'https://khoaktxd.ctuet.edu.vn/',
    aliases: ['Khoa Kỹ thuật xây dựng'],
  },
  {
    code: 'KT',
    name: 'Khoa Kinh tế',
    website: 'http://khoakinhte.ctuet.edu.vn/',
    aliases: ['Khoa Kinh tế - Quản trị'],
  },
  {
    code: 'QLCNL',
    name: 'Khoa Quản lý công nghiệp - Logistics',
    website: 'http://khoaqlcn.ctuet.edu.vn/',
    aliases: [
      'Khoa Quản lý công nghiệp',
      'Khoa Quản lý Công nghiệp',
      'Khoa Quản lý công nghiệp – Logistics',
    ],
  },
  {
    code: 'CNSHCHTP',
    name: 'Khoa Công nghệ sinh học - Công nghệ hóa học - Công nghệ thực phẩm',
    website: 'https://khoacntp.ctuet.edu.vn/',
    aliases: [
      'Khoa Công nghệ thực phẩm',
      'Khoa Công nghệ Thực phẩm',
      'Khoa Công nghệ sinh học - Hóa học - Thực phẩm',
      'Khoa Công nghệ Hóa học - Thực phẩm',
      'Khoa Công nghệ sinh học – Công nghệ hóa học – Công nghệ thực phẩm',
    ],
  },
  {
    code: 'LNN',
    name: 'Khoa Luật - Ngoại ngữ',
    website: 'https://khoakhxh.ctuet.edu.vn/',
    aliases: [
      'Khoa Luật - Ngoại Ngữ',
      'Khoa Luật – Ngoại ngữ',
      'Khoa Khoa học xã hội',
      'Khoa Khoa học Xã hội',
      'Khoa Khoa học Xã hội và Nhân văn',
    ],
  },
];

/** Các mã khoa demo cũ không còn thuộc cơ cấu 8 khoa CTUT — chỉ ngừng hoạt động nếu không có dữ liệu gắn kèm */
export const LEGACY_DEMO_KHOA_CODES = new Set(['DVT']);

export const matchCatalogEntry = (catalog, { code, name }) => {
  const upperCode = String(code || '').trim().toUpperCase();
  const normName = normalizeOrgMatchKey(name);
  return (
    catalog.find((entry) => {
      if (upperCode && entry.code === upperCode) return true;
      if (!normName) return false;
      if (normalizeOrgMatchKey(entry.name) === normName) return true;
      return (entry.aliases || []).some((alias) => normalizeOrgMatchKey(alias) === normName);
    }) || null
  );
};
