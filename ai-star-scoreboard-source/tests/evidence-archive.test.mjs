import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { evidenceExportEntries, attachmentIndexCsv, buildEvidenceArchive } from '../lib/evidence-archive.ts';

const paper = { id:'r1', title:'한글논문제목은열다섯글자까지만남깁니다', createdByName:'윤여찬' };
const file = (id, record_id='r1') => ({id, record_id, file_name:'원본 논문.pdf',object_path:`${record_id}/${id}.pdf`,byte_size:8,uploaded_by_name:'김지수',created_at:'2026-12-11'});

test('names use record author and first 15 characters; remove unsafe paths and preserve every collision', () => {
  const records=[paper,{id:'r2',title:'../bad:paper?*|<>"/\\title',createdByName:'작성자/이름\n'}, {id:'r3',title:paper.title,createdByName:'윤여찬'}];
  const entries=evidenceExportEntries(records,[file('a'),file('b'),file('c','r2'),file('d','r3')]);
  const expected=`첨부파일/윤여찬_${Array.from(paper.title).slice(0,15).join('')}`;
  assert.equal(entries[0].path,`${expected}.pdf`);
  assert.equal(entries[1].path,`${expected}_2.pdf`);
  assert.equal(entries[3].path,`${expected}_3.pdf`);
  assert.equal(entries[0].path.includes('김지수'),false);
  assert.doesNotMatch(entries[2].path.split('/')[1], /[<>:"/\\|?*\u0000-\u001f]/);
  assert.equal(new Set(entries.map(x=>x.path)).size,4);
});

test('ZIP preserves CSV, Korean filenames, original bytes and full-title attachment index', async () => {
  const records=[paper,{id:'empty',title:'첨부 없는 논문',createdByName:'장규창'}];
  const entries=evidenceExportEntries(records,[file('a'),file('b')]);
  const payload=new TextEncoder().encode('%PDF-1.7');
  const progress=[];
  const blob=await buildEvidenceArchive(records,entries,'"작성자","논문"\n"윤여찬","전체 제목"',async()=>payload.buffer,(p)=>progress.push(p));
  const zip=await JSZip.loadAsync(await blob.arrayBuffer());
  assert.equal(Object.keys(zip.files).filter(name=>name.endsWith('.pdf')).length,2);
  assert.deepEqual(await zip.file(entries[0].path).async('uint8array'),payload);
  assert.match(await zip.file('성과목록.csv').async('string'),/윤여찬/);
  const index=await zip.file('첨부파일목록.csv').async('string');
  assert.match(index,/첨부파일 없음/);assert.ok(index.includes(paper.title));assert.ok(index.includes('원본 논문.pdf'));
  assert.equal(progress.at(-1),100);
  assert.match(attachmentIndexCsv([{id:'x',createdByName:'=formula',title:'@unsafe'}],[]), /'=formula/);
});

test('download failure or truncated bytes stops export instead of silently omitting a paper', async () => {
  const entries=evidenceExportEntries([paper],[file('a')]);
  await assert.rejects(buildEvidenceArchive([paper],entries,'csv',async()=>{throw Error('network')},()=>{}),/중단/);
  await assert.rejects(buildEvidenceArchive([paper],entries,'csv',async()=>new ArrayBuffer(2),()=>{}),/크기가 일치/);
});
