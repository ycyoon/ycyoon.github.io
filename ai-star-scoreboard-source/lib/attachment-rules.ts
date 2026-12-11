export const ATTACHMENT_BUCKET = "performance-evidence";
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
export const MAX_ATTACHMENTS = 10;
export const ATTACHMENT_TYPES: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };
export function attachmentType(file: { name: string; size: number }) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const type = ATTACHMENT_TYPES[ext];
  if (!type) throw new Error("PDF, JPG, PNG 파일만 첨부할 수 있습니다.");
  if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) throw new Error("파일 크기는 0보다 크고 20MB 이하여야 합니다.");
  if (file.name.length > 240) throw new Error("파일 이름은 240자 이하로 입력해 주세요.");
  return { ext, type };
}
export async function validateAttachment(file: File) {
  const result = attachmentType(file);
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const signature = result.ext === "pdf" ? [37,80,68,70,45] : result.type === "image/png" ? [137,80,78,71,13,10,26,10] : [255,216,255];
  if (!signature.every((b, i) => bytes[i] === b)) throw new Error(`${file.name}: 확장자와 파일 내용이 맞지 않습니다.`);
  return result;
}
