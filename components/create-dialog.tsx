"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useNotice } from "./providers";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Button,
  TextField,
  Label,
  Input,
  RadioGroup,
  Radio,
  FieldError,
} from "@heroui/react";
import { FileText, PenLine, ShieldCheck, ArrowUpRight } from "lucide-react";
import { Dialog } from "./dialog";
import { createResume } from "@/lib/model";
import { insertResume } from "@/lib/store";
import { sampleMarkdown } from "@/lib/templates";
const schema = z.object({
  title: z.string().trim().max(80, "名称最多 80 个字"),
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
  const notice = useNotice();
  const {
    reset,
    watch,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { title: "", start: "sample" },
  });
  useEffect(() => {
    if (open) reset({ title: "", start: "sample" });
  }, [open, reset]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="新建简历"
      description="可直接开始，留空名称时自动使用 Markdown 的一级标题。"
    >
      <form
        onSubmit={handleSubmit((values) => {
          const resume = createResume(
            values.title,
            values.start === "sample"
              ? sampleMarkdown
              : "# 你的姓名\n求职意向\n\n## 个人简介\n写一段简短而有力量的自我介绍。\n",
          );
          if (!insertResume(resume)) {
            notice("简历暂存于内存，浏览器保存失败，请下载备份后重试");
            return;
          }
          router.push(`/editor/${resume.id}`);
          onClose();
        })}
        className="mg-create-form"
      >
        <TextField
          name="title"
          value={watch("title")}
          onChange={(value) =>
            setValue("title", value, { shouldValidate: true })
          }
          isInvalid={!!errors.title}
        >
          <Label>简历名称（可选）</Label>
          <Input autoFocus placeholder="留空，自动从 Markdown 标题获取" />
          <FieldError>{errors.title?.message}</FieldError>
        </TextField>
        <RadioGroup
          className="mg-create-options"
          aria-label="从哪里开始"
          value={watch("start")}
          onChange={(value) => setValue("start", value as "sample" | "blank")}
        >
          <Label>从哪里开始</Label>
          <Radio value="sample">
            <Radio.Content>
              <FileText />
              <span className="mg-create-option-copy">
                <b>使用示例内容</b>
                <small>完整内容参考，替换成你的经历就好</small>
              </span>
              <Radio.Control>
                <Radio.Indicator />
              </Radio.Control>
            </Radio.Content>
          </Radio>
          <Radio value="blank">
            <Radio.Content>
              <PenLine />
              <span className="mg-create-option-copy">
                <b>从空白开始</b>
                <small>给自己的表达，留一张干净的纸</small>
              </span>
              <Radio.Control>
                <Radio.Indicator />
              </Radio.Control>
            </Radio.Content>
          </Radio>
        </RadioGroup>
        <div className="dialog-actions">
          <Button variant="outline" onPress={onClose}>
            取消
          </Button>
          <Button type="submit" className="primary-btn">
            创建并开始编辑 <ArrowUpRight size={16} />
          </Button>
        </div>
        <p className="privacy-note">
          <ShieldCheck size={12} />
          仅保存在当前浏览器，建议定期下载备份。
        </p>
      </form>
    </Dialog>
  );
}
