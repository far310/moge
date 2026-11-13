"use client";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@heroui/react";
import { Dialog } from "./dialog";
import { createResume } from "@/lib/model";
import { insertResume } from "@/lib/store";
import { sampleMarkdown } from "@/lib/templates";
const schema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "请为简历取个名字")
    .max(80, "名称最多 80 个字"),
  start: z.enum(["sample", "blank"]),
});
export function CreateDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { title: "我的第一份简历", start: "sample" },
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="新的经历，新的可能。"
      description="给这份简历起个名字，开始书写你的下一站。"
    >
      <form
        onSubmit={handleSubmit((values) => {
          const resume = createResume(
            values.title,
            values.start === "sample"
              ? sampleMarkdown
              : "# 你的姓名\n求职意向\n\n## 个人简介\n写一段简短而有力量的自我介绍。\n",
          );
          insertResume(resume);
          router.push(`/editor/${resume.id}`);
          onClose();
        })}
        className="form-stack"
      >
        <label>
          简历名称
          <input
            autoFocus
            {...register("title")}
            placeholder="例如：前端工程师 · 秋招"
          />
          {errors.title && (
            <small className="error-text">{errors.title.message}</small>
          )}
        </label>
        <fieldset>
          <legend>从哪里开始</legend>
          <label className="radio-option">
            <input type="radio" value="sample" {...register("start")} />
            <span>
              <b>使用示例内容</b>
              <small>一份完整的内容参考，轻松开始</small>
            </span>
          </label>
          <label className="radio-option">
            <input type="radio" value="blank" {...register("start")} />
            <span>
              <b>从空白开始</b>
              <small>把空间留给自己的表达</small>
            </span>
          </label>
        </fieldset>
        <Button type="submit" className="primary-btn">
          创建并开始编辑
        </Button>
        <p className="privacy-note">仅保存在当前浏览器，建议定期下载备份。</p>
      </form>
    </Dialog>
  );
}
