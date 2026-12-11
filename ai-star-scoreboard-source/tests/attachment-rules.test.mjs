import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachmentType, validateAttachment } from '../lib/attachment-rules.ts';
test('reject oversized, empty, dangerous or disguised files; accept Korean PDF/JPEG/PNG names', async () => {
  assert.throws(() => attachmentType({name:'x.pdf',size:20971521}));
  assert.throws(() => attachmentType({name:'x.pdf',size:0}));
  assert.throws(() => attachmentType({name:'x.html',size:20}));
  assert.throws(() => attachmentType({name:'x.pdf.exe',size:20}));
  await assert.rejects(validateAttachment(new File(['<script>'], 'fake.pdf')));
  assert.equal((await validateAttachment(new File(['%PDF-1.7'], '논문 최종.PDF'))).type,'application/pdf');
  assert.equal((await validateAttachment(new File([new Uint8Array([255,216,255])], '특허 증빙.jpg'))).type,'image/jpeg');
  assert.equal((await validateAttachment(new File([new Uint8Array([137,80,78,71,13,10,26,10])], '등록증.png'))).type,'image/png');
});
