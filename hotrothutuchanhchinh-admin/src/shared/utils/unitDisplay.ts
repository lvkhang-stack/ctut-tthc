/**
 * Rút gọn tên đơn vị / bước quy trình trên giao diện Admin, giữ tên đầy đủ làm tooltip.
 */
const UNIT_SHORT_NAMES: Array<[RegExp, string]> = [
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

export function shortenUnitName(departmentName?: string | null, includePrefix = true): string {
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

export function formatConciseStepLabel(
  baseRoleLabel?: string | null,
  assigneeDepartment?: string | null,
): string {
  const base = String(baseRoleLabel || '').trim();
  const dept = String(assigneeDepartment || '').trim();

  if (dept) {
    if (/^(trưởng|phó trưởng)\s+phòng$/i.test(base)) {
      return `${base} ${shortenUnitName(dept, false)}`;
    }
    if (/^chuyên\s+viên\s+phòng$/i.test(base)) {
      return `Chuyên viên ${shortenUnitName(dept, true)}`;
    }
    if (/^(giám đốc|phó giám đốc)\s+trung\s+tâm$/i.test(base)) {
      return `${base} ${shortenUnitName(dept, false)}`;
    }
    if (/^chuyên\s+viên\s+trung\s+tâm$/i.test(base)) {
      return `Chuyên viên ${shortenUnitName(dept, true)}`;
    }
    return `${base} (${shortenUnitName(dept, true)})`;
  }

  const sepMatch = base.match(/^(.+?)\s+[—–]\s+(.+)$/);
  if (sepMatch && /^(phòng|trung\s+tâm)\s+/i.test(sepMatch[2].trim())) {
    return formatConciseStepLabel(sepMatch[1].trim(), sepMatch[2].trim());
  }
  return base;
}
