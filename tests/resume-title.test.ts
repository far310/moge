import { expect, it } from "vitest";
import { resumeTitle } from "../features/resume/model/resume-title";
import { createResume } from "../features/resume/model/model";
it("创建名称可留空，手动名称优先，忽略代码与元数据标题", () => {
  expect(createResume("", "# **张三** · 前端工程师").title).toBe(
    "张三 · 前端工程师",
  );
  expect(resumeTitle("# 张三", " 秋招投递 ")).toBe("秋招投递");
  expect(
    resumeTitle("---\ntitle: metadata\n---\n~~~md\n# 示例\n~~~\n# 李四"),
  ).toBe("李四");
  expect(resumeTitle("````md\n```\n# 代码标题\n````\n# 正文标题")).toBe(
    "正文标题",
  );
  expect(resumeTitle("王五\n====\n正文")).toBe("王五");
  expect(resumeTitle("## 经历\n只有正文")).toBe("未命名简历");
});
