import fs from 'fs';
import path from 'path';
import {
  saveLocalDocxTemplate,
  saveLocalPublicMedia,
  resolveLocalMediaPath,
  deleteLocalPublicMedia,
} from '../../src/shared/storage/localMediaStorage.js';
import { readStoredFileBuffer } from '../../src/shared/storage/privateRawStorage.js';

describe('localMediaStorage (STORAGE_MODE=local fallback)', () => {
  const createdFiles = [];

  afterAll(async () => {
    await Promise.all(
      createdFiles.map((filePath) => fs.promises.unlink(filePath).catch(() => {})),
    );
  });

  test('saveLocalDocxTemplate writes .docx under upload dir and is readable via readStoredFileBuffer', async () => {
    const fakeDocx = Buffer.from('PK\x03\x04fake-docx-template-bytes');
    const saved = await saveLocalDocxTemplate(fakeDocx, 'Đơn xin xác nhận sinh viên.docx');
    createdFiles.push(saved.filePath);

    expect(saved.filePath).toMatch(/\/word-templates\/Don_xin_xac_nhan_sinh_vien-.*\.docx$/);
    expect(saved.publicId).toMatch(/^local:word-templates\/.*\.docx$/);
    expect(fs.existsSync(saved.filePath)).toBe(true);

    const readBack = await readStoredFileBuffer(saved.filePath);
    expect(Buffer.compare(readBack, fakeDocx)).toBe(0);
  });

  test('saveLocalPublicMedia + resolveLocalMediaPath + readStoredFileBuffer + deleteLocalPublicMedia', async () => {
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const saved = await saveLocalPublicMedia(fakePng, {
      category: 'signature-images',
      prefix: 'sig-user123',
      mimeType: 'image/png',
      originalName: 'chu-ky.png',
    });
    createdFiles.push(saved.filePath);

    expect(saved.url).toMatch(/^\/api\/v1\/media\/signature-images\/sig-user123-.*\.png$/);
    expect(saved.publicId).toMatch(/^local:signature-images\/sig-user123-.*\.png$/);

    const resolved = resolveLocalMediaPath(saved.url);
    expect(path.resolve(resolved)).toBe(path.resolve(saved.filePath));

    const readBack = await readStoredFileBuffer(saved.url);
    expect(Buffer.compare(readBack, fakePng)).toBe(0);

    const deleted = await deleteLocalPublicMedia(saved.publicId);
    expect(deleted).toBe(true);
    expect(fs.existsSync(saved.filePath)).toBe(false);
  });

  test('resolveLocalMediaPath blocks path traversal and disallowed categories', () => {
    expect(resolveLocalMediaPath('/api/v1/media/word-templates/secret.docx')).toBeNull();
    expect(resolveLocalMediaPath('/api/v1/media/submissions/doc.pdf')).toBeNull();
    expect(resolveLocalMediaPath('/api/v1/media/avatars/..%2F..%2F.env')).toBeNull();
    expect(resolveLocalMediaPath('/api/v1/media/avatars/../.env')).toBeNull();
  });
});
