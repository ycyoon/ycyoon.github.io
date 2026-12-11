"use client";
import { useEffect, useRef, useState } from "react";
import { MAX_ATTACHMENTS, validateAttachment } from "../lib/attachment-rules";
import { archiveAttachment, downloadAttachment, listAttachments, uploadAttachment, type RecordAttachment, type UploadProgress } from "../lib/record-attachments";

type UploadItem = { id: string; file: File; phase: "waiting" | "error" | UploadProgress["phase"]; percent: number; error?: string };
const message = (e: unknown) => e instanceof Error ? e.message : "첨부파일을 처리하지 못했습니다.";
const sizeLabel = (n: number) => n < 1048576 ? `${Math.ceil(n / 1024)}KB` : `${(n / 1048576).toFixed(1)}MB`;
const mergeFiles = (a: RecordAttachment[], b: RecordAttachment[]) => [...new Map([...a, ...b].map(file => [file.id, file])).values()];

export default function AttachmentEditor({ recordId, disabled, ensureRecord, beforeChoose, onBusy, onChanged }: {
  recordId?: string;
  disabled: boolean;
  ensureRecord: () => Promise<string>;
  beforeChoose: () => boolean;
  onBusy: (busy: boolean) => void;
  onChanged: () => void;
}) {
  const [files, setFiles] = useState<RecordAttachment[]>([]);
  const [queue, setQueue] = useState<UploadItem[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(Boolean(recordId));
  const busyRef = useRef(false), inputRef = useRef<HTMLInputElement>(null);
  const blocked = disabled || busy || loadFailed;
  function start() { busyRef.current = true; setBusy(true); onBusy(true); }
  function stop() { busyRef.current = false; setBusy(false); onBusy(false); }
  useEffect(() => {
    if (!recordId) return;
    let active = true;
    listAttachments(recordId).then(rows => { if (active) { setFiles(previous => mergeFiles(previous, rows)); setLoadFailed(false); } }).catch(e => { if (active) { setError(message(e)); setLoadFailed(true); } });
    return () => { active = false; };
  }, [recordId]);
  useEffect(() => {
    if (!busy) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [busy]);
  function update(id: string, values: Partial<UploadItem>) {
    setQueue(previous => previous.map(item => item.id === id ? { ...item, ...values } : item));
  }
  async function transfer(items: UploadItem[]) {
    try {
      const id = recordId || await ensureRecord();
      for (const item of items) {
        update(item.id, { phase: "uploading", percent: 0, error: undefined });
        try {
          const saved = await uploadAttachment(id, item.file, { id: item.id, onProgress: progress => update(item.id, progress) });
          setFiles(previous => mergeFiles(previous, [saved]));
          setQueue(previous => previous.filter(row => row.id !== item.id));
          onChanged();
        } catch (e) { update(item.id, { phase: "error", error: message(e) }); }
      }
    } catch (e) {
      for (const item of items) update(item.id, { phase: "error", error: message(e) });
    }
  }
  async function choose(selected: File[]) {
    if (busyRef.current || disabled || loadFailed || !selected.length) return;
    start(); setError("");
    try {
      if (files.length + queue.length + selected.length > MAX_ATTACHMENTS) throw new Error("성과당 최대 10개까지 첨부할 수 있습니다.");
      for (const file of selected) await validateAttachment(file);
      const items: UploadItem[] = selected.map(file => ({ id: crypto.randomUUID(), file, phase: "waiting", percent: 0 }));
      setQueue(previous => [...previous, ...items]);
      await transfer(items);
    } catch (e) { setError(message(e)); } finally { stop(); }
  }
  async function retry(item: UploadItem) {
    if (busyRef.current || disabled) return;
    if (!recordId && !beforeChoose()) return;
    start(); setError("");
    try { await transfer([item]); } finally { stop(); }
  }
  async function remove(file: RecordAttachment) {
    if (busyRef.current || disabled || !window.confirm(`“${file.file_name}” 첨부를 삭제할까요? 삭제 이력은 보존됩니다.`)) return;
    start(); setError("");
    try { await archiveAttachment(file.id); setFiles(previous => previous.filter(f => f.id !== file.id)); onChanged(); }
    catch (e) { setError(message(e)); } finally { stop(); }
  }
  return <div className="field-wide attachment-editor" aria-busy={busy}>
    <b>증빙 파일 첨부</b>
    <p id="record-files-help">PDF·JPG·PNG / 파일당 20MB / 최대 10개. 파일을 선택하면 바로 업로드됩니다.</p>
    <input ref={inputRef} id="record-files" type="file" accept=".pdf,.jpg,.jpeg,.png" multiple hidden aria-label="증빙 파일 선택" disabled={blocked} onChange={e => { const selected = Array.from(e.target.files ?? []); e.target.value = ""; void choose(selected); }} />
    <button type="button" className="attachment-select-button" aria-describedby="record-files-help" disabled={blocked} onClick={() => { if (beforeChoose()) inputRef.current?.click(); }}><span aria-hidden="true">＋</span> 파일 선택 · 바로 업로드</button>
    <ul className="attachment-list">
      {files.map(file => <li key={file.id}><div className="attachment-file-detail"><button className="attachment-download" type="button" disabled={disabled || busy} onClick={async () => { start(); setError(""); try { await downloadAttachment(file); } catch (e) { setError(message(e)); } finally { stop(); } }}>{file.file_name} ↓</button><small><span className="attachment-success">업로드 완료</span> · {sizeLabel(file.byte_size)} · {file.uploaded_by_name} · {new Date(file.created_at).toLocaleDateString("ko-KR")}</small></div><button type="button" className="text-button" disabled={disabled || busy} onClick={() => void remove(file)}>첨부 삭제</button></li>)}
      {queue.map(item => <li key={item.id} className={item.phase === "error" ? "attachment-failed" : ""}><div className="attachment-file-detail"><b>{item.file.name}</b><small>{sizeLabel(item.file.size)}</small>
        <progress className="attachment-progress" max={100} value={item.percent} aria-label={`${item.file.name} 업로드 진행률`} />
        <small role="status">{item.phase === "waiting" ? "업로드 준비 중…" : item.phase === "saving" ? "전송 100% · 저장 확인 중…" : item.phase === "error" ? "업로드 실패" : item.percent === 100 ? "전송 100% · 서버 응답 대기 중…" : `업로드 중 ${item.percent}%`}</small>
        {item.error ? <p className="attachment-error" role="alert">{item.error}</p> : null}
      </div>{item.phase === "error" ? <button type="button" className="attachment-retry-button" disabled={disabled || busy} onClick={() => void retry(item)}>다시 시도</button> : null}</li>)}
    </ul>
    {loadFailed && recordId ? <button type="button" className="text-button" disabled={disabled || busy} onClick={async () => { start(); try { setFiles(await listAttachments(recordId)); setLoadFailed(false); setError(""); } catch (e) { setError(message(e)); } finally { stop(); } }}>첨부 목록 다시 불러오기</button> : null}
    {error ? <p className="attachment-error" role="alert">{error}</p> : null}
    <small>{recordId ? "첨부·삭제는 즉시 반영됩니다. 성과 내용 변경은 ‘수정 내용 저장’을 눌러 주세요." : "새 성과는 필수 항목을 입력한 뒤 파일을 선택하면 성과와 파일이 함께 등록됩니다."} 승인된 사용자만 내려받을 수 있습니다.</small>
  </div>;
}
