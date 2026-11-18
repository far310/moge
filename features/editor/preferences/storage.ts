/** 读取设备上的编辑器偏好，存储不可用时回退为默认设置。 */
export function readEditorPreference(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
/** 尝试保存界面偏好；失败不影响简历内容的持久化。 */
export function writeEditorPreference(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 浏览器可能禁用本地存储。 */
  }
}
