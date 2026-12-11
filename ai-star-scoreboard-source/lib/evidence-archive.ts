import JSZip from "jszip";
import type { PerformanceRecord } from "./scoreboard";
import type { RecordAttachment } from "./record-attachments";

type ExportRecord = Pick<PerformanceRecord, "id" | "title" | "createdByName">;
export type EvidenceEntry = { record: ExportRecord; attachment: RecordAttachment; path: string };
const safePart = (value: string, limit: number, fallback: string) => {
  const cleaned = value.normalize("NFC").replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "_").replace(/\s+/g, " ").trim();
  return Array.from(cleaned).slice(0, limit).join("").replace(/^[. ]+|[. ]+$/g, "") || fallback;
};
export function evidenceExportEntries(records: ExportRecord[], attachments: RecordAttachment[]): EvidenceEntry[] {
  const used = new Set<string>();
  const entries: EvidenceEntry[] = [];
  for (const record of records) {
    for (const attachment of attachments.filter(file => file.record_id === record.id)) {
      const base = `${safePart(record.createdByName, 40, "작성자미상")}_${safePart(record.title, 15, "제목없음")}`;
      const ext = attachment.object_path.split(".").pop()?.toLowerCase();
      if (!ext || !["pdf", "png", "jpg", "jpeg"].includes(ext)) throw new Error("첨부파일 형식을 확인할 수 없습니다.");
      let name = `${base}.${ext}`, index = 2;
      while (used.has(name.toLowerCase())) name = `${base}_${index++}.${ext}`;
      used.add(name.toLowerCase());
      entries.push({ record, attachment, path: `첨부파일/${name}` });
    }
  }
  return entries;
}
const cell = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};
export function attachmentIndexCsv(records: ExportRecord[], entries: EvidenceEntry[]) {
  const rows: unknown[][] = [["성과 ID", "작성자", "논문·성과명 (전체)", "ZIP 내 파일명", "원본 파일명", "첨부자", "상태"]];
  for (const record of records) {
    const matches = entries.filter(entry => entry.record.id === record.id);
    if (!matches.length) rows.push([record.id, record.createdByName, record.title, "", "", "", "첨부파일 없음"]);
    for (const entry of matches) rows.push([record.id, record.createdByName, record.title, entry.path, entry.attachment.file_name, entry.attachment.uploaded_by_name, "포함"]);
  }
  return "\ufeff" + rows.map(row => row.map(cell).join(",")).join("\r\n");
}
export async function buildEvidenceArchive(records: ExportRecord[], entries: EvidenceEntry[], csv: string, readFile: (file: RecordAttachment) => Promise<ArrayBuffer>, onProgress: (percent: number, label: string) => void) {
  const totalBytes = entries.reduce((sum, entry) => sum + entry.attachment.byte_size, 0);
  if (totalBytes > 250 * 1024 * 1024) throw new Error("첨부파일 합계가 250MB를 초과합니다. 연도나 검색 조건으로 범위를 나누어 내려받아 주세요.");
  const zip = new JSZip();
  zip.file("성과목록.csv", "\ufeff" + csv);
  zip.file("첨부파일목록.csv", attachmentIndexCsv(records, entries));
  let done = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    onProgress(totalBytes ? done / totalBytes * 90 : 0, `첨부파일 ${i + 1}/${entries.length} 내려받는 중 · ${entry.attachment.file_name}`);
    let bytes: ArrayBuffer;
    try { bytes = await readFile(entry.attachment); }
    catch { throw new Error(`‘${entry.attachment.file_name}’을 내려받지 못했습니다. 파일을 빠뜨리지 않도록 ZIP 생성을 중단했습니다. 다시 시도해 주세요.`); }
    if (bytes.byteLength !== entry.attachment.byte_size) throw new Error(`‘${entry.attachment.file_name}’ 파일 크기가 일치하지 않습니다. 다시 시도해 주세요.`);
    zip.file(entry.path, bytes, { compression: "STORE" });
    done += bytes.byteLength;
  }
  const bytes = await zip.generateAsync({ type: "arraybuffer", compression: "STORE", streamFiles: true }, meta => onProgress(90 + meta.percent / 10, `ZIP 파일 만드는 중 · ${Math.round(meta.percent)}%`));
  return new Blob([bytes], { type: "application/zip" });
}
