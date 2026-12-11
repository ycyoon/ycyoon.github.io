import { getSupabaseClient } from "./supabase-client";
import { ATTACHMENT_BUCKET, validateAttachment } from "./attachment-rules";
export type RecordAttachment = { id: string; record_id: string; file_name: string; object_path: string; byte_size: number; uploaded_by_name: string; created_at: string };
function failure(error: { message: string } | null) { if (error) throw new Error(error.message); }
export async function listAttachments(recordId: string): Promise<RecordAttachment[]> {
  const { data, error } = await getSupabaseClient().from("record_attachments").select("id,record_id,file_name,object_path,byte_size,uploaded_by_name,created_at").eq("record_id", recordId).eq("archived", false).order("created_at");
  failure(error); return data ?? [];
}
export async function uploadAttachment(recordId: string, file: File) {
  const { ext, type } = await validateAttachment(file);
  const client = getSupabaseClient();
  const id = crypto.randomUUID(), path = `${recordId}/${id}.${ext}`;
  const { error: uploadError } = await client.storage.from(ATTACHMENT_BUCKET).upload(path, file, { contentType: type, upsert: false });
  failure(uploadError);
  const { data, error } = await client.from("record_attachments").insert({ id, record_id: recordId, file_name: file.name, object_path: path, byte_size: file.size, content_type: type }).select("*").single();
  if (error) {
    // A timeout may occur after the insert committed. Reconcile before cleanup/retry.
    const check = await client.from("record_attachments").select("*").eq("id", id).maybeSingle();
    if (check.data) return check.data as RecordAttachment;
    if (!check.error) await client.storage.from(ATTACHMENT_BUCKET).remove([path]);
    throw new Error(`${file.name}: 첨부 정보를 저장하지 못했습니다. 파일 목록을 확인한 뒤 다시 시도해 주세요.`);
  }
  return data as RecordAttachment;
}
export async function archiveAttachment(id: string) {
  const { error } = await getSupabaseClient().from("record_attachments").update({ archived: true }).eq("id", id).eq("archived", false).select("id").single();
  failure(error);
}
export async function downloadAttachment(file: RecordAttachment) {
  const { data, error } = await getSupabaseClient().storage.from(ATTACHMENT_BUCKET).download(file.object_path);
  failure(error);
  if (!data) throw new Error("파일을 내려받지 못했습니다.");
  const url = URL.createObjectURL(data), a = document.createElement("a");
  a.href = url; a.download = file.file_name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
