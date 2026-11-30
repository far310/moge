"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useNotice } from "@/components/common/feedback/notice-provider";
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
import { Dialog } from "@/components/ui/overlay/dialog";
import { createResume } from "@/features/resume/model/model";
import { useState } from "react";
import { sampleMarkdown } from "@/features/templates/config/templates";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { WalletControl } from "../account/wallet/wallet";
const schema = z.object({
  title: z.string().trim().max(80, "名称最多 80 个字"),
  start: z.enum(["sample", "blank"]),
});
/** 选择空白或示例内容，新建后跳转到云端编辑器。 */
export function CreateDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const notice = useNotice();
  const session = useSession();
  const [busy, setBusy] = useState(false);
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
      className="workspace-resume-dialog"
      description="创建后直接进入云端实时编辑器，编辑内容会持续同步。"
    >
      {!session.isPending && !session.data?.user && (
        <div className="platform-panel create-login-panel">
          <p>连接钱包后，简历会直接创建到你的云端空间。</p>
          <WalletControl />
        </div>
      )}
      <form
        onSubmit={handleSubmit(async (values) => {
          const resume = createResume(
            values.title,
            values.start === "sample"
              ? sampleMarkdown
              : "# 你的姓名\n求职意向\n\n## 个人简介\n写一段简短而有力量的自我介绍。\n",
          );
          if (busy) return;
          if (!session.data?.user) {
            notice("请先连接钱包，简历会直接创建到云端");
            return;
          }
          setBusy(true);
          try {
            const saved = await api<{ id: string }>("resumes", "POST", {
              resume,
              requestId: crypto.randomUUID(),
            });
            router.push("/editor-v2/" + saved.id);
            onClose();
          } catch (e) {
            notice((e as Error).message || "云端创建失败，请重试");
          } finally {
            setBusy(false);
          }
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
          <Button type="submit" className="primary-btn" isPending={busy}>
            创建并开始编辑 <ArrowUpRight size={16} />
          </Button>
        </div>
        <p className="privacy-note">
          <ShieldCheck size={12} />
          连接中断时会自动暂存编辑内容，恢复连接后继续同步。
        </p>
      </form>
    </Dialog>
  );
}
