import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendEvidenceFile } from '../lib/evidence-upload.ts';

class FakeXHR {
  static latest;
  upload = {};
  headers = {};
  constructor() { FakeXHR.latest = this; }
  open(method, url) { this.method = method; this.url = url; }
  setRequestHeader(name, value) { this.headers[name] = value; }
  send(body) { this.body = body; }
}
globalThis.XMLHttpRequest = FakeXHR;
const options = onProgress => ({url:'https://example.invalid/storage/v1/object/evidence/record/file.pdf',token:'test-token',apiKey:'public-test-key',file:new File(['%PDF-1.7'], '한글 논문.pdf', {type:''}),contentType:'application/pdf',onProgress});

test('uses actual byte progress; waits for server success; normalizes an empty OS MIME type', async () => {
  const progress=[];
  let completed=false;
  const promise=sendEvidenceFile(options(n=>progress.push(n))).then(()=>{completed=true});
  const xhr=FakeXHR.latest;
  assert.equal(xhr.method,'POST');
  assert.equal(xhr.headers['content-type'],'application/pdf');
  assert.equal(xhr.headers['x-upsert'],'false');
  assert.equal(xhr.body.type,'application/pdf');
  xhr.upload.onprogress({lengthComputable:true,loaded:42,total:100});
  xhr.upload.onprogress({lengthComputable:true,loaded:100,total:100});
  await Promise.resolve();
  assert.deepEqual(progress,[42,100]);
  assert.equal(completed,false);
  xhr.status=200;xhr.onload();await promise;
  assert.equal(completed,true);
});

test('network errors, timeout, cancellation and HTTP errors never report successful upload', async () => {
  for (const action of ['onerror','ontimeout','onabort','onload']) {
    const promise=sendEvidenceFile(options(()=>{}));
    const xhr=FakeXHR.latest;
    xhr.status=403;xhr.responseText=JSON.stringify({message:'permission denied'});
    xhr[action]();
    await assert.rejects(promise);
  }
});
