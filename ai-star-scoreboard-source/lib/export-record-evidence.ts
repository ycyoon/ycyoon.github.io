import type { PerformanceRecord } from "./scoreboard";
import { getSupabaseClient } from "./supabase-client";
import { getAttachmentBlob, type RecordAttachment } from "./record-attachments";
import { buildEvidenceArchive, evidenceExportEntries } from "./evidence-archive";

export async function exportRecordEvidence(records: PerformanceRecord[], csv: string, onProgress: (percent: number, label: string) => void) {
  const attachments: RecordAttachment[] = [];
  const client = getSupabaseClient();
  for (let offset = 0; offset < records.length; offset += 100) {
    const ids = records.slice(offset, offset + 100).map(record => record.id);
    for (let page = 0; ; page += 500) {
      onProgress(0, `첨부 목록 확인 중 · ${Math.min(offset + 100, records.length)}/${records.length}건`);
      const { data, error } = await client.from("record_attachments").select("id,record_id,file_name,object_path,byte_size,uploaded_by_name,created_at").in("record_id", ids).eq("archived", false).order("created_at").order("id").range(page, page + 499).abortSignal(AbortSignal.timeout(30000));
      if (error) throw new Error("첨부 목록을 불러오지 못했습니다. 로그인 상태와 연결을 확인한 뒤 다시 시도해 주세요.");
      attachments.push(...data);
      if (data.length < 500) break;
    }
  }
  const entries = evidenceExportEntries(records, attachments);
  const blob = await buildEvidenceArchive(records, entries, csv, async file => (await getAttachmentBlob(file)).arrayBuffer(), onProgress);
  return { blob, fileCount: entries.length };
}
