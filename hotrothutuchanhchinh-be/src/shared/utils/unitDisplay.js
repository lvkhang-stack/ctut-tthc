/**
 * Rút gọn tên đơn vị / tên bước quy trình khi hiển thị trên giao diện, bảng, thông báo
 * trong khi vẫn giữ nguyên tên đầy đủ (assigneeDepartment) trong MongoDB để khớp phân quyền.
 */

const UNIT_SHORT_NAMES = [
  [/phòng\s+công\s+tác\s+chính\s+trị\s*[-–—]\s*quản\s+lý\s+sinh\s+viên\s*[-–—]\s*khởi\s+nghiệp/i, 'CTCT-QLSV-KN'],
  [/phòng\s+quản\s+lý\s+khoa\s+học\s+công\s+nghệ\s*[-–—]\s*đổi\s+mới\s+sáng\s+tạo\s*[-–—]\s*hợp\s+tác\s+quốc\s+tế/i, 'QLKHCN-ĐMST-HTQT'],
  [/phòng\s+khảo\s+thí\s*[-–—]\s*đảm\s+bảo\s+chất\s+lượng/i, 'KT-ĐBCL'],
  [/phòng\s+kiểm\s+tra\s*[-–—]\s*pháp\s+chế\s*[-–—]\s*truyền\s+thông/i, 'KT-PC-TT'],
  [/phòng\s+quản\s+lý\s+đào\s+tạo/i, 'QLĐT'],
  [/phòng\s+tổ\s+chức\s*[-–—]\s*hành\s+chính/i, 'TC-HC'],
  [/phòng\s+quản\s+trị\s*[-–—]\s*thiết\s+bị/i, 'QT-TB'],
  [/phòng\s+kế\s+hoạch\s*[-–—]\s*tài\s+chính/i, 'KH-TC'],
  [/trung\s+tâm\s+khoa\s+học\s+công\s+nghệ\s*[-–—]\s*đổi\s+mới\s+sáng\s+tạo\s*[-–—]\s*khởi\s+nghiệp/i, 'TT. KHCN-ĐMST-KN'],
  [/trung\s+tâm\s+ngoại\s+ngữ\s*[-–—]\s*tin\s+học/i, 'TT. NN-TH'],
  [/trung\s+tâm\s+đào\s+tạo\s*[-–—]\s*bồi\s+dưỡng/i, 'TT. ĐT-BD'],
  [/trung\s+tâm\s+chuyển\s+đổi\s+số/i, 'TT. CĐS'],
];

/**
 * Rút gọn phần tên đơn vị.
 * @param {string} departmentName
 * @param {{ includePrefix?: boolean }} [opts]
 */
export function shortenUnitName(departmentName, { includePrefix = true } = {}) {
  const raw = String(departmentName || '').trim();
  if (!raw) return '';

  for (const [pattern, shortCode] of UNIT_SHORT_NAMES) {
    if (pattern.test(raw)) {
      if (shortCode.startsWith('TT.')) {
        return includePrefix ? shortCode : shortCode.replace(/^TT\.\s*/i, '');
      }
      return includePrefix ? `P. ${shortCode}` : shortCode;
    }
  }

  // Fallback chung cho phòng/trung tâm khác
  if (/^phòng\s+/i.test(raw)) {
    const rest = raw.replace(/^phòng\s+/i, '').trim();
    return includePrefix ? `P. ${rest}` : rest;
  }
  if (/^trung\s+tâm\s+/i.test(raw)) {
    const rest = raw.replace(/^trung\s+tâm\s+/i, '').trim();
    return includePrefix ? `TT. ${rest}` : rest;
  }
  return raw;
}

/**
 * Tạo nhãn hiển thị ngắn gọn, tự nhiên cho bước quy trình (bỏ lặp "phòng — Phòng").
 * VD:
 * - "Chuyên viên phòng" + "Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp"
 *     => "Chuyên viên P. CTCT-QLSV-KN"
 * - "Trưởng phòng" + "Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp"
 *     => "Trưởng phòng CTCT-QLSV-KN"
 * - "Phó Trưởng phòng" + "Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp"
 *     => "Phó Trưởng phòng CTCT-QLSV-KN"
 */
export function formatConciseStepLabel(stepOrName, fallbackRoleLabel = '') {
  if (!stepOrName) return fallbackRoleLabel || '';

  if (typeof stepOrName === 'object') {
    const rawName = String(stepOrName.stepName || '').trim();
    const dept = String(stepOrName.assigneeDepartment || '').trim();
    const baseRole = fallbackRoleLabel || rawName.split(/\s*[—–-]\s*/)[0]?.trim() || '';

    if (dept) {
      if (/^(trưởng|phó trưởng)\s+phòng$/i.test(baseRole)) {
        const shortNoPrefix = shortenUnitName(dept, { includePrefix: false });
        return `${baseRole} ${shortNoPrefix}`;
      }
      if (/^chuyên\s+viên\s+phòng$/i.test(baseRole)) {
        return `Chuyên viên ${shortenUnitName(dept, { includePrefix: true })}`;
      }
      if (/^(giám đốc|phó giám đốc)\s+trung\s+tâm$/i.test(baseRole)) {
        const shortNoPrefix = shortenUnitName(dept, { includePrefix: false });
        return `${baseRole} ${shortNoPrefix}`;
      }
      if (/^chuyên\s+viên\s+trung\s+tâm$/i.test(baseRole)) {
        return `Chuyên viên ${shortenUnitName(dept, { includePrefix: true })}`;
      }
      return `${baseRole} (${shortenUnitName(dept, { includePrefix: true })})`;
    }

    if (rawName) return formatConciseStepLabel(rawName, fallbackRoleLabel);
    return fallbackRoleLabel || '';
  }

  const text = String(stepOrName).trim();
  const sepMatch = text.match(/^(.+?)\s+[—–]\s+(.+)$/);
  if (sepMatch) {
    const [, left, right] = sepMatch;
    if (/^(phòng|trung\s+tâm)\s+/i.test(right.trim())) {
      return formatConciseStepLabel({ stepName: left.trim(), assigneeDepartment: right.trim() }, left.trim());
    }
  }
  return text;
}
