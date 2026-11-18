import type * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { Resume, Snapshot } from "@/types/business/resume/model";

/** 两版编辑器共享的云端会话、当前原稿与保存动作。 */
export type EditorCloudSession = {
  resume: Resume;
  history: Snapshot[];
  saveState: "saved" | "saving" | "error";
  statusLabel: string;
  owner: boolean;
  readOnly: boolean;
  sourceDraft: string;
  collaboration: {
    doc: Y.Doc;
    provider?: HocuspocusProvider;
    user: { name: string; color: string };
  };
  setSourceDraft: (value: string) => void;
  update: (
    patch: Partial<
      Pick<Resume, "title" | "markdown" | "appearance" | "plugins">
    >,
  ) => void;
  saveVersion: (label?: string) => Promise<boolean>;
  restoreVersion: (snapshot: Snapshot) => Promise<boolean>;
  flush: () => Promise<void>;
  refresh: () => void;
};
