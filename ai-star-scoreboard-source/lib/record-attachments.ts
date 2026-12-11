import { getSupabaseClient, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-client";
import { ATTACHMENT_BUCKET, validateAttachment } from "./attachment-rules";
import { sendEvidenceFile } from "./evidence-upload";
export type RecordAttachment = { id: string; record_id: string; file_name: string; object_path: string; byte_size: number; uploaded_by_name: string; created_at: string };
function failure(error: { message: string } | null) { if (error) throw new Error(error.message); }
export async function listAttachments(recordId: string): Promise<RecordAttachment[]> {
  const { data, error } = await getSupabaseClient().from("record_attachments").select("id,record_id,file_name,object_path,byte_size,uploaded_by_name,created_at").eq("record_id", recordId).eq("archived", false).order("created_at");
  failure(error); return data ?? [];
}
export type UploadProgress = { percent: number; phase: "uploading" | "saving" };
export async function uploadAttachment(recordId: string, file: File, options: { id: string; onProgress: (progress: UploadProgress) => void }) {
  const { ext, type } = await validateAttachment(file);
  const client = getSupabaseClient();
  const id = options.id, path = `${recordId}/${id}.${ext}`;
  const existing = await client.from("record_attachments").select("*").eq("id", id).abortSignal(AbortSignal.timeout(30000)).maybeSingle();
  failure(existing.error);
  if (existing.data) {
    if (existing.data.archived) throw new Error("삭제된 첨부입니다. 파일을 다시 선택해 주세요.");
    return existing.data as RecordAttachment;
  }
  const current = await client.auth.getSession();
  failure(current.error);
  let session = current.data.session;
  if (session && (session.expires_at ?? 0) * 1000 < Date.now() + 60000) {
    const refreshed = await client.auth.refreshSession();
    failure(refreshed.error); session = refreshed.data.session;
  }
  if (!session) throw new Error("로그인이 만료되었습니다. 다시 로그인해 주세요.");
  options.onProgress({ phase: "uploading", percent: 0 });
  try {
    await sendEvidenceFile({ url: `${SUPABASE_URL}/storage/v1/object/${ATTACHMENT_BUCKET}/${path}`, token: session.access_token, apiKey: SUPABASE_PUBLISHABLE_KEY, file, contentType: type,
      onProgress: percent => options.onProgress({ phase: "uploading", percent }) });
  } catch (error) {
    // A lost response or a retry can leave a complete object at this same UUID path.
    const uploaded = await client.storage.from(ATTACHMENT_BUCKET).info(path);
    if (!uploaded.data || uploaded.data.size !== file.size || uploaded.data.contentType !== type) throw error;
  }
  options.onProgress({ phase: "saving", percent: 100 });
  const { data, error } = await client.from("record_attachments").insert({ id, record_id: recordId, file_name: file.name, object_path: path, byte_size: file.size, content_type: type }).select("*").abortSignal(AbortSignal.timeout(30000)).single();
  if (error) {
    // A timeout may occur after the insert committed. Reconcile before cleanup/retry.
    const check = await client.from("record_attachments").select("*").eq("id", id).abortSignal(AbortSignal.timeout(30000)).maybeSingle();
    if (check.data) return check.data as RecordAttachment;
    // Retain the same file/id for retry instead of deleting an ambiguously committed upload.
    throw new Error(`첨부 정보를 저장하지 못했습니다. ‘다시 시도’를 눌러 주세요. (${error.message})`);
  }
  return data as RecordAttachment;
}
export async function archiveAttachment(id: string) {
  const { error } = await getSupabaseClient().from("record_attachments").update({ archived: true }).eq("id", id).eq("archived", false).select("id").single();
  failure(error);
}
export async function getAttachmentBlob(file: RecordAttachment) {
  const { data, error } = await getSupabaseClient().storage.from(ATTACHMENT_BUCKET).download(file.object_path, {}, { signal: AbortSignal.timeout(90000) });
  failure(error);
  if (!data) throw new Error("파일을 내려받지 못했습니다.");
  return data;
}
export async function downloadAttachment(file: RecordAttachment) {
  const data = await getAttachmentBlob(file);
  const url = URL.createObjectURL(data), a = document.createElement("a");
  a.href = url; a.download = file.file_name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
