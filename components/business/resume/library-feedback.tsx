"use client";
import "./styles/storage-feedback.scss";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@heroui/react";
import { AlertCircle } from "lucide-react";
import {
  initialize,
  useLibrary,
  exportBackup,
  retrySave,
} from "@/features/resume/library/store";

/** 初始化本地简历库，并展示备份和重试入口；后台页面不读取本地简历。 */
export function LibraryFeedback() {
  // 混用 Pages API 时，Next 导航类型允许路由上下文缺省。
  const pathname = usePathname() ?? "";
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const { error, saveState } = useLibrary();
  useEffect(() => {
    if (!isAdmin) void initialize();
  }, [isAdmin]);
  return (
    error &&
    !isAdmin && (
      <div role="alert" className="storage-error">
        <AlertCircle size={18} />
        <span>{error}</span>
        <Button size="sm" variant="secondary" onPress={exportBackup}>
          下载完整备份
        </Button>
        <Button
          size="sm"
          variant="outline"
          isPending={saveState === "saving"}
          onPress={() => {
            void retrySave();
          }}
        >
          重试保存
        </Button>
      </div>
    )
  );
}
