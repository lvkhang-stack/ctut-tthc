import { NEED_KEYWORDS_FROM_KB } from './procedureKnowledge.js';

/**
 * Catalog intent chatbot cổng sinh viên — rule/keyword, không LLM.
 * score: trọng số khi khớp pattern.
 */
export const INTENT_CATALOG = [
  {
    id: 'compare_procedures',
    label: 'So sánh thủ tục',
    score: 14,
    patterns: [
      /khac nhau/,
      /khac gi (giua|voi)/,
      /hay (bao luu|thoi hoc|hoc lai)/,
      /nen (bao luu|thoi hoc)/,
      /bao luu.*(hay|hoac|va|khac).*thoi/,
      /thoi hoc.*(hay|hoac|va|khac).*bao/,
      /so sanh/,
    ],
  },
  {
    id: 'workflow_steps',
    label: 'Các bước quy trình của đơn',
    score: 15,
    patterns: [
      /buoc (quy trinh|cua don|duyet)/,
      /cac buoc/,
      /quy trinh (cua |don |cho )/,
      /quy trinh.*(bao luu|thoi hoc|hoc lai|the|thuc tap|hoan canh)/,
      /(bao luu|thoi hoc|hoc lai|cap lai the|thuc tap|hoan canh).*quy trinh/,
      /don .* (co may buoc|gom may buoc|qua may buoc)/,
      /ai duyet don/,
      /luong (duyet|xu ly) don/,
    ],
  },
  {
    id: 'explain_procedure',
    label: 'Giải thích một thủ tục',
    score: 13,
    patterns: [
      /don (bao luu|thoi hoc|hoc lai|cap lai)/,
      /giay (xac nhan|gioi thieu)/,
      /(bao luu|thoi hoc|hoc lai|cap lai the|hoan canh|thuc tap).*(la gi|dung (de|khi)|muc dich|can gi)/,
      /(la gi|dung (de|khi nao)|muc dich|ai (duyet|ky)|can (nhung )?giay).*(bao luu|thoi hoc|hoc lai|the sinh vien|hoan canh|thuc tap|gioi thieu)/,
      /don (nay |do )?(la gi|dung|nop)/,
      /huong dan.*(bao luu|thoi hoc|hoc lai|the|thuc tap|hoan canh)/,
    ],
  },
  {
    id: 'recommend_procedure',
    label: 'Gợi ý đơn phù hợp',
    score: 12,
    patterns: [
      /don nao/,
      /thu tuc nao/,
      /lam don/,
      /nop don nao/,
      /phu hop/,
      /nen lam/,
      /muon (xin |duoc )?/,
      /toi muon/,
      /em muon/,
      /can lam gi/,
      /thu tuc nao phu hop/,
      /goi y.*don/,
    ],
  },
  {
    id: 'org_leadership',
    label: 'Lãnh đạo trường / khoa / bộ môn',
    score: 14,
    patterns: [
      /hieu truong/,
      /pho hieu/,
      /ban giam hieu/,
      /truong khoa/,
      /pho truong khoa/,
      /truong bo mon/,
      /pho truong bo mon/,
      /lanh dao (khoa|bo mon)/,
      /ai la (hieu truong|truong khoa)/,
      /(hieu truong|truong khoa).*(ten|la ai)/,
      /(ten|la ai).*(hieu truong|truong khoa)/,
    ],
  },
  {
    id: 'my_advisor',
    label: 'Cố vấn lớp của tôi',
    score: 12,
    requiresAuth: true,
    patterns: [
      /co van/,
      /cvht/,
      /co van (lop|hoc tap)/,
      /co van (cua )?toi/,
      /lop (cua )?toi.*co van/,
      /ai (la )?co van/,
    ],
  },
  {
    id: 'my_faculty_dean',
    label: 'Trưởng khoa của tôi',
    score: 12,
    requiresAuth: true,
    patterns: [
      /truong khoa/,
      /pho truong khoa/,
      /ban chu nhiem khoa/,
      /lanh dao khoa/,
      /ai (la )?truong khoa/,
      /khoa (cua )?toi.*(truong|lanh dao)/,
    ],
  },
  {
    id: 'my_department_chair',
    label: 'Trưởng bộ môn của tôi',
    score: 12,
    requiresAuth: true,
    patterns: [
      /truong bo mon/,
      /pho truong bo mon/,
      /bo mon (cua )?toi/,
      /ai (la )?truong bo mon/,
      /lanh dao bo mon/,
    ],
  },
  {
    id: 'my_org_contacts',
    label: 'Cán bộ liên quan đến tôi',
    score: 11,
    requiresAuth: true,
    patterns: [
      /can bo (lop|khoa|bo mon)/,
      /ai quan ly (lop|khoa)/,
      /lien he (ai|can bo|co van|khoa)/,
      /thong tin can bo/,
      /lanh dao (cua )?toi/,
    ],
  },
  {
    id: 'my_submissions',
    label: 'Hồ sơ của tôi',
    score: 11,
    patterns: [
      /ho so (cua )?toi/,
      /don (cua )?toi/,
      /don dang/,
      /trang thai (don|ho so)/,
      /dang o buoc/,
      /dang cho duyet/,
      /tien do/,
      /ho so nao/,
    ],
    requiresAuth: true,
  },
  {
    id: 'how_to_withdraw',
    label: 'Rút hồ sơ',
    score: 10,
    patterns: [/rut don/, /huy don/, /rut ho so/, /muon rut/, /co rut (duoc|lai)/],
  },
  {
    id: 'how_to_submit',
    label: 'Cách nộp hồ sơ',
    score: 9,
    patterns: [/nop don/, /cach nop/, /lam the nao de nop/, /huong dan nop/, /dien form/],
  },
  {
    id: 'processing_time',
    label: 'Thời gian xử lý',
    score: 8,
    patterns: [/bao lau/, /may ngay/, /thoi gian (xu ly|duyet)/, /xu ly mat/],
  },
  {
    id: 'download_result',
    label: 'Tải kết quả đã ký',
    score: 8,
    patterns: [/tai (ket qua|file|pdf|ho so)/, /ban da ky/, /chu ky so.*tai/, /in quyet dinh/],
  },
  {
    id: 'parent_signature',
    label: 'Chữ ký phụ huynh',
    score: 8,
    patterns: [/phu huynh/, /chu ky (cua )?phu huynh/, /tai sao.*phu huynh/],
  },
  {
    id: 'digital_signature',
    label: 'Chữ ký số',
    score: 7,
    patterns: [/chu ky so/, /gia tri phap ly/, /ky so/, /chung thu so/],
  },
  {
    id: 'login_help',
    label: 'Đăng nhập',
    score: 7,
    patterns: [/dang nhap/, /email (ca nhan|sinh vien)/, /tai khoan/, /google/],
  },
  {
    id: 'forgot_password',
    label: 'Quên mật khẩu',
    score: 8,
    patterns: [/quen mat khau/, /khong dang nhap (duoc|duoc)/, /mat khau/],
  },
  {
    id: 'list_procedures',
    label: 'Danh sách thủ tục',
    score: 15,
    patterns: [
      /danh sach (don|thu tuc)/,
      /co nhung (don|thu tuc)/,
      /nhung (don|thu tuc) nao/,
      /cac loai don/,
      /thu tuc nao co/,
      /he thong co (nhung )?don/,
      /co (may|nhung) thu tuc/,
    ],
  },
  {
    id: 'status_meaning',
    label: 'Ý nghĩa trạng thái',
    score: 6,
    patterns: [/trang thai/, /da rut/, /da phe duyet/, /bi tu choi/, /tre han/, /cho duyet/, /dang xu ly/],
  },
  {
    id: 'navigate_my_forms',
    label: 'Mở hồ sơ của tôi',
    score: 6,
    patterns: [/mo ho so/, /vao ho so cua toi/, /xem ho so da nop/],
  },
];

/** Từ khóa nhu cầu → ưu tiên khớp tên đơn (đồng bộ 6 thủ tục trong procedureKnowledge) */
export const NEED_KEYWORDS = NEED_KEYWORDS_FROM_KB;

export const FAQ_ENTRIES = [
  {
    intent: 'login_help',
    answer:
      'Sinh viên đăng nhập bằng địa chỉ email do Trường cấp (đuôi @student.ctuet.edu.vn) hoặc chọn "Đăng nhập bằng Google" bằng tài khoản email trường. Email cá nhân (Gmail thường) không dùng để đăng nhập cổng dịch vụ sinh viên.',
    actions: [{ type: 'navigate', page: 'login', label: 'Đến trang đăng nhập' }],
  },
  {
    intent: 'forgot_password',
    answer:
      'Sinh viên ưu tiên chọn nút "Đăng nhập bằng Google" bằng tài khoản @student.ctuet.edu.vn đã được cấp. Trường hợp cần cấp lại mật khẩu tài khoản hệ thống, vui lòng liên hệ trực tiếp Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp để được hỗ trợ.',
    actions: [{ type: 'navigate', page: 'login', label: 'Thử đăng nhập lại' }],
  },
  {
    intent: 'digital_signature',
    answer:
      'Mọi giấy xác nhận điện tử trên hệ thống được Lãnh đạo Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp ký nháy và Ban Giám hiệu ký số bằng chứng thư số VNPT SmartCA (chuẩn PAdES), có giá trị pháp lý đầy đủ theo Luật Giao dịch điện tử 2023 kèm mã QR xác thực bản gốc.',
    actions: [{ type: 'navigate', page: 'search', label: 'Hồ sơ của tôi' }],
  },
  {
    intent: 'parent_signature',
    answer:
      'Các biểu mẫu hiện hành của Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp (NVQS, Xác nhận tình trạng học tập QĐ 50, Vay vốn STEM Phụ lục 1/2) không yêu cầu chữ ký phụ huynh. Đối với mẫu Vay vốn STEM, sinh viên chỉ cần ký tên người học trực tiếp trên biểu mẫu trước khi xem trước và nộp hồ sơ.',
  },
  {
    intent: 'processing_time',
    answer:
      'Thông thường hồ sơ được xử lý trong khoảng 2 đến 4 ngày làm việc theo quy trình 3 bước: Chuyên viên Phòng CTCT - QLSV - KN kiểm tra → Trưởng/Phó phòng ký nháy → Ban Giám hiệu ký số ban hành. Có thể theo dõi tiến độ trực tiếp tại mục Hồ sơ của tôi.',
    actions: [{ type: 'navigate', page: 'search', label: 'Xem hồ sơ của tôi' }],
  },
  {
    intent: 'how_to_withdraw',
    answer:
      'Khi hồ sơ đang ở Bước 1 (Chuyên viên phòng chưa duyệt), sinh viên có thể vào trang tiến độ hồ sơ → chọn Rút hồ sơ → nhập lý do để hủy hồ sơ cũ và nộp lại hồ sơ mới. Khi Chuyên viên đã duyệt chuyển lên Lãnh đạo ký hoặc hồ sơ đã hoàn tất thì không thể rút hồ sơ.',
    actions: [{ type: 'navigate', page: 'search', label: 'Mở hồ sơ để rút' }],
  },
  {
    intent: 'download_result',
    answer:
      'Khi hồ sơ hiển thị trạng thái Đã phê duyệt, vào mục Hồ sơ của tôi chọn Xem PDF hoặc mở chi tiết tiến độ và chọn Tải PDF. Tệp PDF tải về chứa đầy đủ chữ ký số VNPT SmartCA, số văn bản và mã QR tra cứu.',
    actions: [{ type: 'navigate', page: 'search', label: 'Hồ sơ của tôi' }],
  },
  {
    intent: 'how_to_submit',
    answer:
      'Quy trình nộp hồ sơ: (1) Đăng nhập bằng email @student.ctuet.edu.vn, (2) Chọn biểu mẫu trên trang chủ, (3) Kiểm tra thông tin tự động điền và bổ sung các mục bắt buộc (*), (4) Đính kèm minh chứng và ký tên người học nếu biểu mẫu yêu cầu, (5) Nhấn Xem trước PDF kiểm tra kỹ, (6) Xác nhận & Nộp hồ sơ.',
    actions: [{ type: 'navigate', page: 'home', label: 'Chọn thủ tục' }],
  },
  {
    intent: 'status_meaning',
    answer:
      'Ý nghĩa các trạng thái hồ sơ: Đang xử lý — hồ sơ đang trong luồng duyệt của Phòng/Ban Giám hiệu; Trễ hạn — bước hiện tại quá hạn xử lý; Cần chỉnh sửa — hồ sơ được trả về để sinh viên sửa và nộp lại; Hoàn tất — văn bản đã được ký số ban hành; Bị từ chối — hồ sơ không đạt điều kiện; Đã rút — sinh viên đã rút hồ sơ.',
    actions: [{ type: 'navigate', page: 'search', label: 'Xem hồ sơ của tôi' }],
  },
];
