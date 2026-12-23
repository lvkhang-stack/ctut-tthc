/**
 * Tạo ảnh tem chữ ký số VNPT SmartCA sắc nét (PNG) để nhúng trực tiếp vào vị trí
 * {%CHU_KY_SV} trên biểu mẫu Word/PDF, khớp chuẩn thẩm mỹ của khung ký số điện tử.
 */

const formatVietnamTimestamp = (dateInput = new Date()) => {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    const date = Number.isNaN(d.getTime()) ? new Date() : d;
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} GMT+7`;
};

const drawRoundedRect = (ctx, x, y, width, height, radius) => {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
};

export const renderDigitalSignatureStampDataUrl = ({
    signerName = '',
    smartCaUserId = '',
    providerLabel = 'VNPT SmartCA',
    signedAt = new Date(),
} = {}) => {
    const width = 560;
    const height = 200;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // Nền khung tem chữ ký số
    ctx.clearRect(0, 0, width, height);
    drawRoundedRect(ctx, 4, 4, width - 8, height - 8, 14);
    ctx.fillStyle = '#f0fdf4';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#16a34a';
    ctx.stroke();

    // Vòng tròn dấu tick xác thực ở góc trái trên
    const cx = 42;
    const cy = 42;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#16a34a';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 1);
    ctx.lineTo(cx - 2, cy + 7);
    ctx.lineTo(cx + 9, cy - 6);
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Tiêu đề tem
    ctx.fillStyle = '#15803d';
    ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`CHỮ KÝ SỐ ĐIỆN TỬ • ${providerLabel}`, 72, 48);

    // Đường kẻ ngăn cách
    ctx.beginPath();
    ctx.moveTo(22, 74);
    ctx.lineTo(width - 22, 74);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#bbf7d0';
    ctx.stroke();

    const safeName = String(signerName || 'Người học').trim();
    const safeId = String(smartCaUserId || '').trim();
    const timeText = formatVietnamTimestamp(signedAt);

    // Nội dung chi tiết
    ctx.fillStyle = '#475569';
    ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
    ctx.fillText('Ký bởi:', 24, 108);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 19px "Segoe UI", Arial, sans-serif';
    ctx.fillText(safeName.slice(0, 36), 116, 108);

    ctx.fillStyle = '#475569';
    ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
    ctx.fillText('CCCD/CA:', 24, 140);
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
    ctx.fillText(safeId || 'Chưa nhập CCCD', 116, 140);

    ctx.fillStyle = '#475569';
    ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
    ctx.fillText('Ngày ký:', 24, 172);
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
    ctx.fillText(timeText, 116, 172);

    return canvas.toDataURL('image/png');
};

export const createDigitalSignatureStampFile = async (options = {}) => {
    const dataUrl = renderDigitalSignatureStampDataUrl(options);
    if (!dataUrl) return null;
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    return new File([blob], 'chu-ky-so-sinh-vien.png', { type: 'image/png' });
};
