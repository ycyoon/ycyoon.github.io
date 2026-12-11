"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { MAX_ATTACHMENTS, validateAttachment } from "../lib/attachment-rules";
import { archiveAttachment, downloadAttachment, listAttachments, uploadAttachment, type RecordAttachment } from "../lib/record-attachments";
export type AttachmentEditorHandle = { savePending: (recordId: string) => Promise<void> };
const message = (e: unknown) => e instanceof Error ? e.message : "첨부파일을 처리하지 못했습니다.";
const sizeLabel = (n: number) => n < 1048576 ? `${Math.ceil(n / 1024)}KB` : `${(n / 1048576).toFixed(1)}MB`;
export default forwardRef<AttachmentEditorHandle, { recordId?: string; disabled: boolean; onBusy: (busy: boolean) => void }>(function AttachmentEditor({ recordId, disabled, onBusy }, ref) {
  const [files, setFiles] = useState<RecordAttachment[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const pendingRef = useRef<File[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [progress, setProgress] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const busyRef = useRef(false);
  function updatePending(value: File[]) { pendingRef.current = value; setPending(value); }
  function start() { busyRef.current = true; setBusy(true); onBusy(true); }
  function stop() { busyRef.current = false; setBusy(false); onBusy(false); }
  useEffect(() => {
    if (!recordId) return;
    let active = true;
    setLoadFailed(true);
    listAttachments(recordId).then(rows => { if (active) { setFiles(rows); setLoadFailed(false); } }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [recordId]);
  useImperativeHandle(ref, () => ({
    async savePending(id) {
      if (loadFailed && recordId) throw new Error("첨부 목록을 다시 불러온 뒤 저장해 주세요.");
      setError("");
      const queue = [...pendingRef.current];
      for (let i = 0; i < queue.length; i++) {
        setProgress(`파일 업로드 중 ${i + 1}/${queue.length}: ${queue[i].name}`);
        try {
          const saved = await uploadAttachment(id, queue[i]);
          setFiles(previous => [...previous.filter(f => f.id !== saved.id), saved]);
          updatePending(pendingRef.current.filter(file => file !== queue[i]));
        } catch (e) { setProgress(""); setError(message(e)); throw e; }
      }
      setProgress("");
    },
  }));
  async function choose(selected: File[]) {
    if (busyRef.current) return;
    start(); setError("");
    try {
      if (files.length + pendingRef.current.length + selected.length > MAX_ATTACHMENTS) throw new Error("성과당 최대 10개까지 첨부할 수 있습니다.");
      for (const file of selected) await validateAttachment(file);
      updatePending([...pendingRef.current, ...selected]);
    } catch (e) { setError(message(e)); } finally { stop(); }
  }
  async function remove(file: RecordAttachment) {
    if (!window.confirm(`“${file.file_name}” 첨부를 삭제할까요? 삭제 이력은 보존됩니다.`)) return;
    start(); setError("");
    try { await archiveAttachment(file.id); setFiles(previous => previous.filter(f => f.id !== file.id)); }
    catch (e) { setError(message(e)); } finally { stop(); }
  }
  return <div className="field-wide attachment-editor">
    <label htmlFor="record-files"><b>증빙 파일 첨부</b></label>
    <p id="record-files-help">논문 PDF, 특허 출원·등록증 등을 첨부하세요. PDF·JPG·PNG / 파일당 20MB / 최대 10개. 승인된 사용자만 내려받을 수 있습니다.</p>
    <input id="record-files" type="file" accept=".pdf,.jpg,.jpeg,.png" multiple aria-describedby="record-files-help" disabled={disabled || busy || loadFailed} onChange={e => { const selected = Array.from(e.target.files ?? []); e.target.value = ""; void choose(selected); }} />
    <ul className="attachment-list">
      {files.map(file => <li key={file.id}><div><button className="attachment-download" type="button" disabled={disabled || busy} onClick={async () => { start(); setError(""); try { await downloadAttachment(file); } catch (e) { setError(message(e)); } finally { stop(); } }}>{file.file_name} ↓</button><small>{sizeLabel(file.byte_size)} · {file.uploaded_by_name} · {new Date(file.created_at).toLocaleDateString("ko-KR")}</small></div><button type="button" className="text-button" disabled={disabled || busy} onClick={() => void remove(file)}>첨부 삭제</button></li>)}
      {pending.map((file, i) => <li key={i}><div><span>{file.name}</span><small>{sizeLabel(file.size)} · 저장 시 업로드</small></div><button type="button" className="text-button" disabled={disabled || busy} onClick={() => updatePending(pendingRef.current.filter((_, index) => index !== i))}>선택 취소</button></li>)}
    </ul>
    {loadFailed && recordId ? <button type="button" className="text-button" disabled={disabled || busy} onClick={async () => { start(); try { setFiles(await listAttachments(recordId)); setLoadFailed(false); setError(""); } catch (e) { setError(message(e)); } finally { stop(); } }}>첨부 목록 다시 불러오기</button> : null}
    {progress ? <p role="status">{progress}</p> : null}
    {error ? <p className="attachment-error" role="alert">{error}</p> : null}
    <small>새 파일은 성과 저장 시 업로드됩니다. 기존 첨부 삭제는 즉시 반영되며 이력과 원본은 보존됩니다.</small>
  </div>;
});
