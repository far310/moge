"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, FieldError, Input, Label, Radio, RadioGroup, TextField } from "@heroui/react";
import { ArrowLeft, ArrowUpRight, FileText, LayoutTemplate, PenLine } from "lucide-react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { createResume } from "@/features/resume/model/model";
import { sampleMarkdown } from "@/features/templates/config/templates";
import { useSession } from "@/features/account/session/queries";
import { api } from "@/lib/http/platform-client";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { TemplatePicker } from "../templates/template-picker";
import { WalletControl } from "../account/wallet/wallet";

/** 新建表单保留原来的示例和空白起点，并允许选中平台模板。 */
const schema = z.object({
  title: z.string().trim().max(80, "名称最多 80 个字"),
  start: z.enum(["template", "sample", "blank"]),
});

const startingPoints = [
  { id: "template", label: "使用平台模板", detail: "从已发布的版式和示例正文开始", icon: LayoutTemplate },
  { id: "sample", label: "使用示例内容", detail: "参考示例，替换成你的经历", icon: FileText },
  { id: "blank", label: "从空白开始", detail: "从一张干净的纸开始写", icon: PenLine },
] as const;

/** 在同一个弹窗完成模板浏览与创建，成功后打开云端简历。 */
export function CreateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const client = useQueryClient();
  const notice = useNotice();
  const session = useSession();
  const user = session.data?.user;
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState<ResumeTemplate>();
  const creating = useRef(false);
  const request = useRef<{ fingerprint: string; id: string }>(null);
  const {
    reset, watch, setValue, handleSubmit, formState: { errors },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { title: "", start: "sample" },
  });
  const start = watch("start");
  const missingTemplate = start === "template" && (!selected || (selected.premium && !user?.vip));

  useEffect(() => {
    if (!open) return;
    reset({ title: "", start: "sample" });
    setSelected(undefined);
    setChoosing(false);
    request.current = null;
  }, [open, reset]);

  /** 相同输入重试沿用请求标识，模板路径取服务端已发布快照。 */
  const submit = handleSubmit(async (values) => {
    if (!user || creating.current) return;
    const picked = values.start === "template" ? selected : undefined;
    if (values.start === "template" && (!picked || (picked.premium && !user.vip))) return;
    const fingerprint = JSON.stringify([values, picked?.id]);
    if (request.current?.fingerprint !== fingerprint) {
      request.current = { fingerprint, id: crypto.randomUUID() };
    }
    const requestId = request.current.id;
    creating.current = true;
    setBusy(true);
    try {
      const saved = await api<{ id: string }>("resumes", "POST",
        picked
          ? { templateId: picked.id, title: values.title || undefined, requestId }
          : {
              resume: createResume(values.title, values.start === "sample"
                ? sampleMarkdown
                : "# 你的姓名\n求职意向\n\n## 个人简介\n写一段简短而有力量的自我介绍。\n"),
              requestId,
            },
      );
      void client.invalidateQueries({ queryKey: ["private-cloud", user.id] });
      router.push("/editor-v2/" + saved.id);
      onClose();
    } catch (cause) {
      notice((cause as Error).message || "云端创建失败，请重试");
    } finally {
      creating.current = false;
      setBusy(false);
    }
  });

  return (
    <Dialog
      open={open}
      onClose={choosing ? () => setChoosing(false) : onClose}
      dismissible={!busy}
      title={choosing ? "选择模板" : "新建简历"}
      className="workspace-resume-dialog"
      wide={choosing}
    >
      {choosing ? (
        <div className="grid min-w-0 gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onPress={() => setChoosing(false)}>
              <ArrowLeft size={15} /> 返回新建简历
            </Button>
            <Link href="/templates" className="text-sm font-semibold text-accent">浏览社区模板</Link>
          </div>
          <TemplatePicker
            initialId={selected?.id}
            vip={user?.vip}
            onChoose={(template) => {
              setSelected(template);
              setValue("start", "template");
              setChoosing(false);
            }}
          />
        </div>
      ) : (
        <form onSubmit={submit} className="mg-create-form">
          <RadioGroup
            className="mg-create-options"
            value={start}
            isDisabled={busy}
            // 单选组的方向键只切换起点，模板浏览由独立按钮打开。
            onChange={(value) => setValue("start", value as z.infer<typeof schema>["start"])}
          >
            <Label>从哪里开始</Label>
            {startingPoints.map(({ id, label, detail, icon: Icon }) => (
              <Radio key={id} value={id}>
                <Radio.Content>
                  <Icon aria-hidden="true" />
                  <span className="mg-create-option-copy">
                    <b>{label}</b>
                    <small>{id === "template" && selected ? selected.name : detail}</small>
                  </span>
                  <Radio.Control><Radio.Indicator /></Radio.Control>
                </Radio.Content>
              </Radio>
            ))}
          </RadioGroup>
          {start === "template" && (
            <Button variant="outline" className="justify-self-start" isDisabled={busy} onPress={() => setChoosing(true)}>
              {selected ? "更换模板" : "选择模板"}
            </Button>
          )}
          <TextField
            name="title"
            value={watch("title")}
            onChange={(value) => setValue("title", value, { shouldValidate: true })}
            isDisabled={busy}
            isInvalid={!!errors.title}
          >
            <Label>简历名称（可选）</Label>
            <Input placeholder={selected && start === "template" ? selected.name + " · 我的简历" : "留空时根据正文生成"} />
            <FieldError>{errors.title?.message}</FieldError>
          </TextField>
          {!session.isPending && !user && (
            <div className="platform-panel create-login-panel">
              <p>登录后可以把简历保存到你的云端空间。</p>
              <WalletControl />
            </div>
          )}
          <div className="dialog-actions">
            <Button variant="outline" isDisabled={busy} onPress={onClose}>取消</Button>
            <Button type="submit" className="primary-btn" isPending={busy} isDisabled={!user || missingTemplate}>
              创建并开始编辑 <ArrowUpRight size={16} />
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
