"use client";
import { Modal } from "@heroui/react";
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  wide = false,
  dismissible = true,
  className = "",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  wide?: boolean;
  dismissible?: boolean;
  className?: string;
}) {
  return (
    <Modal.Backdrop
      isOpen={open}
      isDismissable={dismissible}
      isKeyboardDismissDisabled={!dismissible}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      variant="blur"
    >
      <Modal.Container size={wide ? "lg" : "md"} scroll="inside">
        <Modal.Dialog className={`moge-dialog ${className}`.trim()}>
          {dismissible && <Modal.CloseTrigger aria-label="关闭" />}
          <Modal.Header>
            <Modal.Heading>{title}</Modal.Heading>
            {description && <p className="muted">{description}</p>}
          </Modal.Header>
          <Modal.Body>{children}</Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
