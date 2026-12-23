import crypto from 'crypto';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream } from 'pdf-lib';

/**
 * Phát hiện PDF đã có chữ ký số PAdES trước đó hay chưa.
 * Nếu đã có, mọi lần ký số tiếp theo PHẢI dùng PDF Incremental Update
 * để giữ nguyên 100% bytes cũ, không làm mất hiệu lực chữ ký trước.
 */
export const hasExistingPdfSignature = (pdfBytes) => {
  if (!Buffer.isBuffer(pdfBytes) && !(pdfBytes instanceof Uint8Array)) return false;
  const buf = Buffer.isBuffer(pdfBytes) ? pdfBytes : Buffer.from(pdfBytes);
  return (
    buf.includes(Buffer.from('/ByteRange', 'ascii')) &&
    (buf.includes(Buffer.from('/adbe.pkcs7.detached', 'ascii')) ||
      buf.includes(Buffer.from('/ETSI.CAdES.detached', 'ascii')) ||
      buf.includes(Buffer.from('/Type /Sig', 'ascii')) ||
      buf.includes(Buffer.from('/Type/Sig', 'ascii')))
  );
};

const pad10 = (num) => String(num).padStart(10, '0');

const formatPdfDate = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad2 = (n) => String(n).padStart(2, '0');
  // GMT+7 (Asia/Ho_Chi_Minh)
  const vn = new Date(safe.getTime() + 7 * 60 * 60 * 1000);
  return `D:${vn.getUTCFullYear()}${pad2(vn.getUTCMonth() + 1)}${pad2(vn.getUTCDate())}${pad2(vn.getUTCHours())}${pad2(vn.getUTCMinutes())}${pad2(vn.getUTCSeconds())}+07'00'`;
};

const escapePdfLiteral = (value = '') =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const findLastStartXrefOffset = (pdfBuf) => {
  const str = pdfBuf.toString('latin1');
  const matches = [...str.matchAll(/startxref[\r\n\s]+(\d+)/g)];
  if (!matches.length) {
    throw new Error('Không tìm thấy startxref trong file PDF để thực hiện incremental update.');
  }
  return Number(matches[matches.length - 1][1]);
};

const serializePdfObject = (pdfObject) => {
  const size = pdfObject.sizeInBytes();
  const out = new Uint8Array(size);
  pdfObject.copyBytesInto(out, 0);
  return Buffer.from(out);
};

/**
 * Copy toàn bộ các object nội dung/resources từ mini-PDF 1 trang (vẽ khối chữ ký)
 * sang tập object number mới để làm Form XObject (/AP /N) cho Signature Widget.
 */
const extractAppearanceFormObjects = async (stampPdfBytes, startObjNum, boxW, boxH) => {
  const stampDoc = await PDFDocument.load(stampPdfBytes);
  const stampCtx = stampDoc.context;
  const stampPage = stampDoc.getPages()[0];
  const pageNode = stampPage.node;

  const contentRefOrArray = pageNode.get(PDFName.of('Contents'));
  const resourcesObj = pageNode.lookup(PDFName.of('Resources'));

  // Gom các content stream bytes của trang stamp
  const streamChunks = [];
  const collectContent = (item) => {
    const resolved = item instanceof PDFRef ? stampCtx.lookup(item) : item;
    if (resolved instanceof PDFRawStream) {
      // Nếu stream đã nén FlateDecode hoặc raw thì lấy trực tiếp decoded/raw bằng cách dùng stream object
      streamChunks.push(resolved);
    } else if (resolved instanceof PDFArray) {
      for (let i = 0; i < resolved.size(); i += 1) {
        collectContent(resolved.get(i));
      }
    }
  };
  if (contentRefOrArray) collectContent(contentRefOrArray);

  // Duyệt đồ thị object bắt đầu từ Resources để đánh số lại sạch sẽ
  const refMap = new Map();
  let nextNum = startObjNum;
  const orderedRefs = [];

  const visit = (obj) => {
    if (!obj) return;
    if (obj instanceof PDFRef) {
      const key = obj.toString();
      if (!refMap.has(key)) {
        const newNum = nextNum++;
        refMap.set(key, PDFRef.of(newNum, 0));
        orderedRefs.push({ oldRef: obj, newNum });
        const target = stampCtx.lookup(obj);
        if (target) visit(target);
      }
      return;
    }
    if (obj instanceof PDFDict) {
      for (const [, val] of obj.entries()) visit(val);
    } else if (obj instanceof PDFArray) {
      for (let i = 0; i < obj.size(); i += 1) visit(obj.get(i));
    } else if (obj instanceof PDFRawStream) {
      visit(obj.dict);
    }
  };

  if (resourcesObj) visit(resourcesObj);

  const remapRefs = (obj) => {
    if (obj instanceof PDFRef) {
      return refMap.get(obj.toString()) || obj;
    }
    if (obj instanceof PDFDict) {
      const entries = obj.entries();
      for (const [k, v] of entries) {
        obj.set(k, remapRefs(v));
      }
      return obj;
    }
    if (obj instanceof PDFArray) {
      for (let i = 0; i < obj.size(); i += 1) {
        obj.set(i, remapRefs(obj.get(i)));
      }
      return obj;
    }
    if (obj instanceof PDFRawStream) {
      remapRefs(obj.dict);
      return obj;
    }
    return obj;
  };

  const remappedResources = resourcesObj ? remapRefs(resourcesObj) : stampCtx.obj({});
  const exportedObjects = [];

  for (const { oldRef, newNum } of orderedRefs) {
    const target = stampCtx.lookup(oldRef);
    if (!target) continue;
    remapRefs(target);
    exportedObjects.push({
      objNum: newNum,
      body: serializePdfObject(target),
    });
  }

  // Tạo Form XObject cho /AP /N
  const formObjNum = nextNum++;
  let streamBody = Buffer.alloc(0);
  let filterEntry = '';
  if (streamChunks.length === 1) {
    streamBody = Buffer.from(streamChunks[0].contents);
    const flt = streamChunks[0].dict.get(PDFName.of('Filter'));
    if (flt) {
      filterEntry = ` /Filter ${serializePdfObject(flt).toString('latin1')}`;
    }
  } else if (streamChunks.length > 1) {
    streamBody = Buffer.concat(streamChunks.map((s) => Buffer.from(s.contents)));
  }

  const resBytes = serializePdfObject(remappedResources);
  const header = Buffer.from(
    `<< /Type /XObject /Subtype /Form /FormType 1 /BBox [0 0 ${boxW.toFixed(2)} ${boxH.toFixed(2)}] /Resources ${resBytes.toString('latin1')}${filterEntry} /Length ${streamBody.length} >>\nstream\n`,
    'latin1',
  );
  const footer = Buffer.from('\nendstream', 'latin1');
  exportedObjects.push({
    objNum: formObjNum,
    body: Buffer.concat([header, streamBody, footer]),
  });

  return {
    formObjNum,
    objects: exportedObjects,
    nextObjNum: nextNum,
  };
};

/**
 * Nối thêm một PDF Incremental Update hợp lệ chứa:
 * - Signature Dictionary + ByteRange placeholder 64KB (tương thích @signpdf/signpdf)
 * - Signature Widget Annotation kèm Appearance Form XObject hiển thị ảnh chữ ký & thông tin ký
 * - Cập nhật Page (/Annots) và Catalog (/AcroForm /Fields)
 * Giữ nguyên tuyệt đối từng byte của PDF gốc từ offset 0..originalPdfBytes.length.
 */
export const appendIncrementalPadesPlaceholder = async ({
  originalPdfBytes,
  stampPdfBytes,
  extraOverlays = [],
  placement,
  signerName,
  reason,
  location,
  contactInfo,
  signedAt,
  signatureLength = 65536,
}) => {
  const baseBuf = Buffer.isBuffer(originalPdfBytes)
    ? originalPdfBytes
    : Buffer.from(originalPdfBytes);

  const prevStartXref = findLastStartXrefOffset(baseBuf);

  const pdfDoc = await PDFDocument.load(baseBuf, { ignoreEncryption: true });
  const ctx = pdfDoc.context;
  const pages = pdfDoc.getPages();
  if (!pages.length) {
    throw new Error('File PDF không có trang nào để gắn chữ ký.');
  }

  const pageIndex = placement
    ? Math.min(Math.max((placement.page || 1) - 1, 0), pages.length - 1)
    : pages.length - 1;
  const targetPage = pages[pageIndex];
  const { width: pw, height: ph } = targetPage.getSize();

  const effectivePlacement = placement || {
    page: pageIndex + 1,
    xRatio: 0.55,
    yRatio: 0.72,
    widthRatio: 0.36,
    heightRatio: 0.16,
  };

  const boxW = effectivePlacement.widthRatio * pw;
  const boxH = effectivePlacement.heightRatio * ph;
  const boxLeft = effectivePlacement.xRatio * pw;
  const boxTop = effectivePlacement.yRatio * ph;
  const boxBottom = ph - boxTop - boxH;
  const widgetRect = [boxLeft, boxBottom, boxLeft + boxW, boxBottom + boxH];

  // Tìm object number của Catalog và Target Page
  const catalogRef = ctx.trailerInfo.Root;
  if (!(catalogRef instanceof PDFRef)) {
    throw new Error('Không đọc được Catalog Root của PDF để ký nối tiếp.');
  }
  const pageRef = targetPage.ref;
  if (!(pageRef instanceof PDFRef)) {
    throw new Error('Không đọc được tham chiếu trang PDF để ký nối tiếp.');
  }

  let nextObjNum = ctx.largestObjectNumber + 1;

  // 1. Trích xuất Form XObject hiển thị chữ ký từ stampPdfBytes
  let apFormObjNum = null;
  const newObjects = [];
  if (stampPdfBytes) {
    const apResult = await extractAppearanceFormObjects(stampPdfBytes, nextObjNum, boxW, boxH);
    apFormObjNum = apResult.formObjNum;
    newObjects.push(...apResult.objects);
    nextObjNum = apResult.nextObjNum;
  }

  // 2. Tạo Signature Dictionary với placeholder tương thích @signpdf/signpdf
  const sigObjNum = nextObjNum++;
  const zeroHex = '0'.repeat(signatureLength * 2);
  const sigDictStr = [
    '<<',
    '/Type /Sig',
    '/Filter /Adobe.PPKLite',
    '/SubFilter /adbe.pkcs7.detached',
    '/ByteRange [0 /********** /********** /**********]',
    `/Contents <${zeroHex}>`,
    `/Reason (${escapePdfLiteral(reason || 'Phe duyet ho so thu tuc hanh chinh')})`,
    `/M (${formatPdfDate(signedAt)})`,
    `/Name (${escapePdfLiteral(signerName || 'Signer')})`,
    `/Location (${escapePdfLiteral(location || 'CTUT')})`,
    contactInfo ? `/ContactInfo (${escapePdfLiteral(contactInfo)})` : '',
    '>>',
  ]
    .filter(Boolean)
    .join('\n');

  newObjects.push({
    objNum: sigObjNum,
    body: Buffer.from(sigDictStr, 'latin1'),
  });

  // 3. Tạo Signature Widget Annotation
  const widgetObjNum = nextObjNum++;
  const uniqueFieldName = `Signature_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const apEntry = apFormObjNum ? `/AP << /N ${apFormObjNum} 0 R >>` : '';
  const widgetDictStr = [
    '<<',
    '/Type /Annot',
    '/Subtype /Widget',
    '/FT /Sig',
    `/Rect [${widgetRect.map((n) => n.toFixed(2)).join(' ')}]`,
    `/V ${sigObjNum} 0 R`,
    `/T (${uniqueFieldName})`,
    '/F 4',
    `/P ${pageRef.objectNumber} ${pageRef.generationNumber} R`,
    apEntry,
    '>>',
  ]
    .filter(Boolean)
    .join('\n');

  newObjects.push({
    objNum: widgetObjNum,
    body: Buffer.from(widgetDictStr, 'latin1'),
  });

  // 4. Chuẩn bị các Stamp Annotation phụ (vd: khung Số văn bản + Mã QR) trong cùng incremental update
  const pageAnnotsToAdd = new Map();
  const queueAnnotForPage = (pIndex, annotObjNum) => {
    if (!pageAnnotsToAdd.has(pIndex)) pageAnnotsToAdd.set(pIndex, []);
    pageAnnotsToAdd.get(pIndex).push(annotObjNum);
  };
  queueAnnotForPage(pageIndex, widgetObjNum);

  if (Array.isArray(extraOverlays) && extraOverlays.length > 0) {
    for (const overlay of extraOverlays) {
      if (!overlay?.stampPdfBytes || !overlay?.placement) continue;
      const ovPageIndex = Math.min(
        Math.max((Number(overlay.placement.page) || pages.length) - 1, 0),
        pages.length - 1,
      );
      const ovPage = pages[ovPageIndex];
      const ovPageRef = ovPage?.ref;
      if (!(ovPageRef instanceof PDFRef)) continue;
      const { width: opw, height: oph } = ovPage.getSize();
      const ovW = overlay.placement.widthRatio * opw;
      const ovH = overlay.placement.heightRatio * oph;
      const ovLeft = overlay.placement.xRatio * opw;
      const ovBottom = oph - overlay.placement.yRatio * oph - ovH;
      const ovRect = [ovLeft, ovBottom, ovLeft + ovW, ovBottom + ovH];

      const ovAp = await extractAppearanceFormObjects(overlay.stampPdfBytes, nextObjNum, ovW, ovH);
      newObjects.push(...ovAp.objects);
      nextObjNum = ovAp.nextObjNum;

      const stampAnnotNum = nextObjNum++;
      const stampDictStr = [
        '<<',
        '/Type /Annot',
        '/Subtype /Stamp',
        `/Rect [${ovRect.map((n) => n.toFixed(2)).join(' ')}]`,
        '/F 4',
        `/P ${ovPageRef.objectNumber} ${ovPageRef.generationNumber} R`,
        `/AP << /N ${ovAp.formObjNum} 0 R >>`,
        '>>',
      ].join('\n');
      newObjects.push({
        objNum: stampAnnotNum,
        body: Buffer.from(stampDictStr, 'latin1'),
      });
      queueAnnotForPage(ovPageIndex, stampAnnotNum);
    }
  }

  // Cập nhật /Annots cho từng trang có thêm Annotation (Widget + Stamp)
  for (const [pIdx, annotObjNums] of pageAnnotsToAdd.entries()) {
    const pNode = pages[pIdx];
    const pRef = pNode.ref;
    const pDict = pNode.node;
    const existingAnnots = pDict.lookupMaybe(PDFName.of('Annots'), PDFArray);
    const nextAnnots = existingAnnots ? existingAnnots.clone(ctx) : ctx.obj([]);
    for (const num of annotObjNums) {
      nextAnnots.push(PDFRef.of(num, 0));
    }
    const updatedPageDict = pDict.clone(ctx);
    updatedPageDict.set(PDFName.of('Annots'), nextAnnots);
    newObjects.push({
      objNum: pRef.objectNumber,
      body: serializePdfObject(updatedPageDict),
    });
  }

  // 5. Cập nhật Catalog /AcroForm: thêm Widget vào /Fields và giữ nguyên các chữ ký cũ
  const catalogDict = pdfDoc.catalog;
  const existingAcroForm = catalogDict.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const updatedAcroForm = existingAcroForm ? existingAcroForm.clone(ctx) : ctx.obj({});
  const existingFields = updatedAcroForm.lookupMaybe(PDFName.of('Fields'), PDFArray);
  const nextFields = existingFields ? existingFields.clone(ctx) : ctx.obj([]);
  nextFields.push(PDFRef.of(widgetObjNum, 0));
  updatedAcroForm.set(PDFName.of('Fields'), nextFields);
  updatedAcroForm.set(PDFName.of('SigFlags'), ctx.obj(3));

  const acroFormRefOrDict = catalogDict.get(PDFName.of('AcroForm'));
  if (acroFormRefOrDict instanceof PDFRef) {
    newObjects.push({
      objNum: acroFormRefOrDict.objectNumber,
      body: serializePdfObject(updatedAcroForm),
    });
  } else {
    const updatedCatalog = catalogDict.clone(ctx);
    updatedCatalog.set(PDFName.of('AcroForm'), updatedAcroForm);
    newObjects.push({
      objNum: catalogRef.objectNumber,
      body: serializePdfObject(updatedCatalog),
    });
  }

  // 6. Ghi nối các object + bảng xref incremental + trailer
  const prefixSep = baseBuf[baseBuf.length - 1] === 0x0a ? Buffer.alloc(0) : Buffer.from('\n', 'latin1');
  const chunks = [baseBuf, prefixSep];
  let cursor = baseBuf.length + prefixSep.length;

  const xrefEntries = [];
  for (const item of newObjects) {
    const offset = cursor;
    const objHeader = Buffer.from(`${item.objNum} 0 obj\n`, 'latin1');
    const objFooter = Buffer.from('\nendobj\n', 'latin1');
    chunks.push(objHeader, item.body, objFooter);
    cursor += objHeader.length + item.body.length + objFooter.length;
    xrefEntries.push({ objNum: item.objNum, offset });
  }

  // Sắp xếp xref entries theo objNum tăng dần và gom thành các subsection liên tiếp
  xrefEntries.sort((a, b) => a.objNum - b.objNum);
  const xrefStart = cursor;
  const xrefLines = ['xref'];

  let idx = 0;
  while (idx < xrefEntries.length) {
    const startNum = xrefEntries[idx].objNum;
    const group = [xrefEntries[idx]];
    while (
      idx + 1 < xrefEntries.length &&
      xrefEntries[idx + 1].objNum === xrefEntries[idx].objNum + 1
    ) {
      idx += 1;
      group.push(xrefEntries[idx]);
    }
    xrefLines.push(`${startNum} ${group.length}`);
    for (const entry of group) {
      xrefLines.push(`${pad10(entry.offset)} 00000 n `);
    }
    idx += 1;
  }

  const totalSize = Math.max(nextObjNum, ctx.largestObjectNumber + 1);
  const infoRef = ctx.trailerInfo.Info;
  const infoLine =
    infoRef instanceof PDFRef ? `/Info ${infoRef.objectNumber} ${infoRef.generationNumber} R` : '';

  const trailerBlock = [
    ...xrefLines,
    'trailer',
    '<<',
    `/Size ${totalSize}`,
    `/Root ${catalogRef.objectNumber} ${catalogRef.generationNumber} R`,
    infoLine,
    `/Prev ${prevStartXref}`,
    '>>',
    'startxref',
    String(xrefStart),
    '%%EOF\n',
  ]
    .filter(Boolean)
    .join('\n');

  chunks.push(Buffer.from(trailerBlock, 'latin1'));
  return {
    readyPdf: Buffer.concat(chunks),
    originalLength: baseBuf.length,
    widgetRect,
  };
};
