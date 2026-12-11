/** Use the browser's byte counters; reaching 100% here still needs server confirmation. */
export function sendEvidenceFile(options: {
  url: string;
  token: string;
  apiKey: string;
  file: File;
  contentType: string;
  onProgress: (percent: number) => void;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) {
        options.onProgress(Math.min(100, Math.round(event.loaded / event.total * 100)));
      }
    };
    xhr.open("POST", options.url);
    xhr.timeout = 180000;
    xhr.setRequestHeader("authorization", `Bearer ${options.token}`);
    xhr.setRequestHeader("apikey", options.apiKey);
    xhr.setRequestHeader("content-type", options.contentType);
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { resolve(); return; }
      let detail = "파일을 전송하지 못했습니다.";
      try { const body = JSON.parse(xhr.responseText); detail = body.message || body.error || detail; } catch { /* Non-JSON gateway response. */ }
      reject(new Error(`업로드 실패 (${xhr.status}): ${detail}`));
    };
    xhr.onerror = () => reject(new Error("네트워크 연결을 확인한 뒤 ‘다시 시도’를 눌러 주세요."));
    xhr.ontimeout = () => reject(new Error("파일 전송 시간이 초과되었습니다. ‘다시 시도’를 눌러 주세요."));
    xhr.onabort = () => reject(new Error("파일 전송이 중단되었습니다. ‘다시 시도’를 눌러 주세요."));
    // Explicit MIME avoids empty or OS-specific File.type values being sent as multipart metadata.
    xhr.send(options.file.slice(0, options.file.size, options.contentType));
  });
}
