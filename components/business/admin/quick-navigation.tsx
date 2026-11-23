"use client";

import { useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Autocomplete,
  Button,
  Description,
  Kbd,
  Label,
  ListBox,
  Modal,
  SearchField,
} from "@heroui/react";
import { ArrowUpRight, Search, SearchX } from "lucide-react";
import { adminGroups } from "@/features/admin/config/navigation";
import { DirtyContext } from "./shared";

/** 从侧栏导航生成搜索项，确保快捷跳转和导航栏包含同一组页面。 */
const destinations = adminGroups.flatMap((group) =>
  group.items.map(([key, label, Icon]) => ({
    id: "/admin" + (key ? "/" + key : ""),
    label,
    Icon,
    group: group.label,
  })),
);

/** 在 HeroUI 弹窗中搜索后台页面，过滤和列表键盘交互交给组件库。 */
export function QuickNavigation() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { dirty } = useContext(DirtyContext);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
        setQuery("");
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  return (
    <>
      <Button
        variant="outline"
        className="adm-quick-trigger"
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        aria-label="快速跳转"
        aria-keyshortcuts="Meta+K Control+K"
      >
        <Search size={16} />
        <span>快速跳转</span>
        <Kbd className="ml-auto" aria-hidden="true">
          ⌘ K
        </Kbd>
      </Button>
      <Modal.Backdrop
        isOpen={open}
        onOpenChange={setOpen}
        className="adm-theme"
        isDismissable
      >
        <Modal.Container placement="top" size="md" scroll="inside">
          <Modal.Dialog className="adm-dialog adm-command">
            <Modal.Header>
              <Modal.Heading>快速跳转</Modal.Heading>
              <Modal.CloseTrigger aria-label="关闭快速跳转" />
            </Modal.Header>
            <Modal.Body className="gap-3!">
              <Autocomplete.Filter
                inputValue={query}
                onInputChange={setQuery}
                filter={(value) =>
                  value.toLowerCase().includes(query.trim().toLowerCase())
                }
              >
                <SearchField aria-label="搜索管理页面" autoFocus fullWidth>
                  <SearchField.Group>
                    <SearchField.SearchIcon />
                    <SearchField.Input placeholder="搜索页面" />
                    <SearchField.ClearButton aria-label="清除搜索" />
                  </SearchField.Group>
                </SearchField>
                <ListBox
                  aria-label="管理页面"
                  className="max-h-[min(420px,55dvh)] min-w-0 overflow-y-auto px-0!"
                  items={destinations}
                  selectionMode="none"
                  renderEmptyState={() => (
                    <span className="flex items-center justify-center gap-2 py-6 text-sm text-muted">
                      <SearchX size={17} />
                      未找到匹配页面
                    </span>
                  )}
                  onAction={(key) => {
                    const href = String(key);
                    if (
                      href !== pathname &&
                      dirty &&
                      !window.confirm("有尚未保存的更改，确定离开吗？")
                    )
                      return;
                    setOpen(false);
                    if (href !== pathname) router.push(href);
                  }}
                >
                  {({ id, label, Icon, group }) => (
                    <ListBox.Item
                      id={id}
                      textValue={`${label} ${group}`}
                      className="min-h-11 gap-3 rounded-md!"
                    >
                      <Icon
                        size={17}
                        className="shrink-0 text-muted"
                        aria-hidden="true"
                      />
                      <div className="grid min-w-0 flex-1 gap-0.5">
                        <Label>{label}</Label>
                        <Description>{group}</Description>
                      </div>
                      <ArrowUpRight
                        size={14}
                        className="shrink-0 text-muted"
                        aria-hidden="true"
                      />
                    </ListBox.Item>
                  )}
                </ListBox>
              </Autocomplete.Filter>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
