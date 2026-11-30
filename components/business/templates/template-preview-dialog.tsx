"use client";

import { Modal } from "@heroui/react";
import type { ReactNode } from "react";

/** 预览共用标题、阅读区和操作栏，窄屏滚动内容时仍可操作页尾按钮。 */
export function TemplatePreviewDialog({
  open,
  dismissible,
  title,
  description,
  onClose,
  children,
  actions,
}: {
  open: boolean;
  dismissible: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <Modal.Backdrop
      variant="opaque"
      className="template-preview-backdrop"
      isOpen={open}
      isDismissable={dismissible}
      isKeyboardDismissDisabled={!dismissible}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <Modal.Container
        size="lg"
        scroll="inside"
        className="template-preview-container"
      >
        <Modal.Dialog className="template-preview-dialog">
          {dismissible && <Modal.CloseTrigger aria-label="关闭" />}
          <Modal.Header>
            <Modal.Heading>{title}</Modal.Heading>
            {description && (
              <p className="template-preview-description">{description}</p>
            )}
          </Modal.Header>
          <Modal.Body>{children}</Modal.Body>
          <Modal.Footer>{actions}</Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
