import * as documentNumberService from './documentNumber.service.js';

export const list = async (req, res) => {
  const { year, code, search, status, page, limit } = req.query;
  const data = await documentNumberService.listDocumentNumbers({
    year,
    code,
    search,
    status,
    page,
    limit,
  });
  return res.json({ success: true, data });
};

export const publicVerifyInfo = async (req, res) => {
  const data = await documentNumberService.getPublicVerificationByToken(req.params.token);
  return res.json({ success: true, data });
};

export const publicVerifyPdf = async (req, res) => {
  const { buffer, fileName } = await documentNumberService.getPublicVerifiedPdf(req.params.token);
  const isDownload = req.query.download === '1' || req.query.download === 'true';
  const asciiName = String(fileName || 'van-ban-ky-so.pdf')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/"/g, '');
  res.removeHeader('X-Frame-Options');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader(
    'Content-Disposition',
    `${isDownload ? 'attachment' : 'inline'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  );
  return res.send(buffer);
};
