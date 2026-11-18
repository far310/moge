/** 在浏览器保存字符串或 Blob，并在下载开始后释放临时 URL。 */
export function downloadFile(
  content: string | Blob,
  name: string,
  type = "text/plain;charset=utf-8",
) {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
