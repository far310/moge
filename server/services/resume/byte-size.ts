/** 按 JSON 序列化后的 UTF-8 字节数计量内容配额。 */
export const bytesOf = (value: unknown) =>
  Buffer.byteLength(JSON.stringify(value));
