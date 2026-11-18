"use client";
import { useState } from "react";
import { Button } from "@heroui/react";
import { Sparkles } from "lucide-react";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { Dialog } from "@/components/ui/overlay/dialog";
import { api } from "@/lib/http/platform-client";
import { useStatus } from "@/features/platform/availability/queries";
import { useNotice } from "@/components/common/feedback/notice-provider";
import type { Resume } from "@/types/business/resume/model";
export function AIDialog({
  id,
  share,
  selection,
  disabled,
  onRefresh,
}: {
  id: string;
  share?: string;
  selection: string;
  disabled: boolean;
  onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false),
    [task, setTask] = useState<"diagnose" | "polish" | "translate">("diagnose"),
    [scope, setScope] = useState<"all" | "selection">("all"),
    [busy, setBusy] = useState(false),
    [original, setOriginal] = useState(""),
    [expected, setExpected] = useState(""),
    [result, setResult] = useState("");
  const status = useStatus(),
    notice = useNotice(),
    route = status.data?.config.ai[task];
  const suffix = share ? "?share=" + encodeURIComponent(share) : "";
  async function submit() {
    setBusy(true);
    setResult("");
    try {
      const live = await api<{ resume: Resume }>("resumes/" + id + suffix);
      const text = scope === "all" ? live.resume.markdown : selection;
      if (!text.trim()) throw Error("请先选择要处理的内容");
      setOriginal(text);
      setExpected(live.resume.markdown);
      const r = await api<{ text: string }>("ai", "POST", {
        task,
        text,
        consent: true,
        revision: route?.revision,
      });
      setResult(r.text);
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function replace() {
    setBusy(true);
    try {
      await api("resumes/" + id + "/ai-apply" + suffix, "POST", {
        expected,
        original,
        replacement: result,
        scope,
      });
      notice("已替换，修改前版本已备份");
      setOpen(false);
      onRefresh();
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        isDisabled={disabled}
        onPress={() => {
          setOpen(true);
          setResult("");
        }}
      >
        <Sparkles size={15} />
        AI 助手
      </Button>
      <Dialog
        open={open}
        dismissible={!busy}
        onClose={() => !busy && setOpen(false)}
        title="让表达更进一步"
        description="由你决定提交范围与是否采用建议。"
        wide
      >
        <div className="form-stack">
          <div className="platform-fields">
            <StudioSelect
              label="AI 任务"
              showLabel
              value={task}
              disabled={busy}
              onChange={(value) => {
                setTask(value as typeof task);
                setResult("");
              }}
              options={[
                { id: "diagnose", label: "简历诊断" },
                { id: "polish", label: "内容润色" },
                { id: "translate", label: "翻译（目标语言由任务配置）" },
              ]}
            />
            <StudioSelect
              label="发送范围"
              showLabel
              value={scope}
              disabled={busy}
              onChange={(value) => {
                setScope(value as typeof scope);
                setResult("");
              }}
              options={[
                { id: "all", label: "整份正文" },
                {
                  id: "selection",
                  label: "选中内容所在段落",
                  disabled: !selection,
                },
              ]}
            />
          </div>
          <section className="ai-consent">
            <b>将发送给：{route?.name || "未配置"}</b>
            <p>
              范围：
              {scope === "all"
                ? "整份 Markdown 正文"
                : "选中内容所在完整段落（保留格式）"}
              。不发送证件照和 Markdown
              图片。你使用自己的每日额度；失败不扣次数。
            </p>
            {!route?.enabled && <p role="status">这个 AI 任务尚未启用。</p>}
          </section>
          <Button
            className="primary-btn"
            isDisabled={!route?.enabled || busy}
            isPending={busy}
            onPress={submit}
          >
            确认发送并
            {task === "diagnose" ? "诊断" : task === "polish" ? "润色" : "翻译"}
          </Button>
          {result && (
            <>
              <div className="compare-grid">
                <div>
                  <b>原文</b>
                  <pre>{original}</pre>
                </div>
                <div>
                  <b>{task === "diagnose" ? "诊断建议" : "建议替换为"}</b>
                  <pre>{result}</pre>
                </div>
              </div>
              {task !== "diagnose" && (
                <div className="dialog-actions">
                  <span className="muted">
                    应用前保存历史；原稿若已变化，会要求重新对比。
                  </span>
                  <Button
                    className="primary-btn"
                    isPending={busy}
                    onPress={replace}
                  >
                    确认替换成这段内容
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </Dialog>
    </>
  );
}
