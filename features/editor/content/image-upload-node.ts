import { Node } from "@tiptap/core";

/**
 * 图片上传占位节点的纯文档 schema。
 * 服务端和协作层只需要认识节点结构，浏览器端的上传交互由官方 React NodeView 提供。
 */
export const ImageUploadNodeSchema = Node.create({
  name: "imageUpload",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      accept: { default: "image/*" },
      limit: { default: 1 },
      maxSize: { default: 1024 * 1024 },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="image-upload"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { "data-type": "image-upload", ...HTMLAttributes }];
  },
});
