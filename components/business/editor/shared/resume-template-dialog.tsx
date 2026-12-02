"use client";

import { Dialog } from "@/components/ui/overlay/dialog";
import { TemplatePicker } from "@/components/business/templates/template-picker";
import { useSession } from "@/features/account/session/queries";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import type { Appearance } from "@/types/business/resume/model";

/** 按当前外观标记已应用模板，并在备份和应用期间保持弹窗打开。 */
export function ResumeTemplateDialog({ appearance, pending, onClose, onApply }: {
  appearance: Appearance;
  pending: boolean;
  onClose: () => void;
  onApply: (template: ResumeTemplate) => void;
}) {
  const session = useSession();
  return (
    <Dialog
      open
      wide
      title="选择模板"
      description="应用模板版式，保留当前简历的正文和照片。"
      dismissible={!pending}
      onClose={onClose}
    >
      <TemplatePicker
        currentAppearance={appearance}
        vip={session.data?.user?.vip}
        pending={pending}
        actionLabel="应用版式"
        onChoose={onApply}
      />
    </Dialog>
  );
}
