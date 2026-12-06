import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  classifyFile,
  extractPptxSlidesText,
  extractSpreadsheetText,
  formatFileSize,
  isSafeImagePreviewUrl,
  MAX_FILE_SIZE_BYTES,
  stripRtf,
} from './fileParser';

test('classifyFile categorizes all supported formats and rejects unsupported ones', () => {
  assert.deepEqual(classifyFile('photo.HEIC', ''), {
    category: 'image',
    resolvedMime: 'image/heic',
  });
  assert.deepEqual(classifyFile('notes.pdf', 'application/pdf'), {
    category: 'pdf',
    resolvedMime: 'application/pdf',
  });
  assert.equal(classifyFile('essay.docx', '').category, 'docx');
  assert.equal(classifyFile('grades.xlsx', '').category, 'spreadsheet');
  assert.equal(classifyFile('legacy.xls', '').category, 'spreadsheet');
  assert.equal(classifyFile('lecture.pptx', '').category, 'pptx');
  assert.equal(classifyFile('solution.py', '').category, 'text');
  assert.equal(classifyFile('main.cpp', '').category, 'text');
  assert.equal(classifyFile('notes.rtf', '').category, 'text');
  assert.equal(classifyFile('archive.zip', 'application/zip').category, 'unsupported');
  assert.equal(classifyFile('program.exe', '').category, 'unsupported');
});

test('formatFileSize and MAX_FILE_SIZE_BYTES work accurately', () => {
  assert.equal(MAX_FILE_SIZE_BYTES, 15 * 1024 * 1024);
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(3 * 1024 * 1024), '3.0 MB');
});

test('isSafeImagePreviewUrl allows raster image data URLs and blocks SVG or javascript schemes', () => {
  assert.equal(isSafeImagePreviewUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeImagePreviewUrl('data:image/webp;base64,UklGRg=='), true);
  assert.equal(isSafeImagePreviewUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeImagePreviewUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImagePreviewUrl(undefined), false);
});

test('extractPptxSlidesText unzips PPTX and extracts ordered slide text', async () => {
  const zip = new JSZip();
  zip.file(
    'ppt/slides/slide2.xml',
    '<p:sld><a:p><a:r><a:t>Second slide &amp; summary</a:t></a:r></a:p></p:sld>'
  );
  zip.file(
    'ppt/slides/slide1.xml',
    '<p:sld><a:p><a:r><a:t>Intro to Gravity</a:t></a:r></a:p><a:p><a:r><a:t>F = ma</a:t></a:r></a:p></p:sld>'
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const text = await extractPptxSlidesText(bytes);

  assert.ok(text.indexOf('Slide 1:') < text.indexOf('Slide 2:'));
  assert.ok(text.includes('Intro to Gravity'));
  assert.ok(text.includes('F = ma'));
  assert.ok(text.includes('Second slide & summary'));
});

test('extractSpreadsheetText safely converts OpenXML XLSX sheets to CSV without xlsx package', async () => {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    '<workbook><sheets><sheet name="Kinematics" sheetId="1" r:id="rId1"/></sheets></workbook>'
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'
  );
  zip.file(
    'xl/sharedStrings.xml',
    '<sst><si><t>Time (s)</t></si><si><t>Distance (m)</t></si></sst>'
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<worksheet><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
      <row r="2"><c r="A2"><v>0</v></c><c r="B2"><v>0</v></c></row>
      <row r="3"><c r="A3"><v>2</v></c><c r="B3"><v>19.6</v></c></row>
    </sheetData></worksheet>`
  );

  const data = await zip.generateAsync({ type: 'uint8array' });
  const text = await extractSpreadsheetText(data);

  assert.ok(text.includes('Sheet: Kinematics'));
  assert.ok(text.includes('Time (s),Distance (m)'));
  assert.ok(text.includes('2,19.6'));
});

test('extractSpreadsheetText blocks path traversal targets inside XLSX relationships', async () => {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    '<workbook><sheets><sheet name="Evil" sheetId="1" r:id="rId1"/></sheets></workbook>'
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    '<Relationships><Relationship Id="rId1" Target="../../etc/passwd"/></Relationships>'
  );
  const data = await zip.generateAsync({ type: 'uint8array' });
  const text = await extractSpreadsheetText(data);
  assert.equal(text, '');
});

test('stripRtf cleans RTF control sequences', () => {
  const clean = stripRtf('{\\rtf1\\ansi\\deff0 Hello\\par World}');
  assert.equal(clean, 'Hello\n World');
});
