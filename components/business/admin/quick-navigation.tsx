"use client";
import { useContext, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, InputGroup, Modal, TextField } from "@heroui/react";
import { ArrowUpRight, Command, Search, SearchX } from "lucide-react";
import { adminGroups } from "@/features/admin/config/navigation";
import { DirtyContext } from "./shared";

const destinations = adminGroups.flatMap((group) =>
  group.items.map(([key, label, Icon]) => ({
    href: "/admin" + (key ? "/" + key : ""),
    label,
    Icon,
    group: group.label,
  })),
);

export function QuickNavigation() {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [active, setActive] = useState(0);
  const { dirty } = useContext(DirtyContext),
    router = useRouter(),
    id = useId();
  const results = destinations.filter((item) =>
    (item.label + item.group).includes(query.trim()),
  );
  function changeOpen(value: boolean) {
    setOpen(value);
    if (value) {
      setQuery("");
      setActive(0);
    }
  }
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
        setQuery("");
        setActive(0);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  function navigate(index: number) {
    const item = results[index];
    if (!item || (dirty && !window.confirm("有尚未保存的更改，确定离开吗？")))
      return;
    setOpen(false);
    router.push(item.href);
  }
  return (
    <>
      <Button
        variant="outline"
        className="adm-quick-trigger"
        onPress={() => changeOpen(true)}
        aria-label="快速跳转"
      >
        <Search size={15} />
        <span>快速跳转</span>
        <kbd>
          <Command size={11} /> K
        </kbd>
      </Button>
      <Modal.Backdrop
        isOpen={open}
        onOpenChange={changeOpen}
        className="adm-theme adm-command-backdrop"
      >
        <Modal.Container placement="top" size="md">
          <Modal.Dialog className="adm-command">
            <Modal.Header>
              <Modal.Heading>快速跳转</Modal.Heading>
              <Modal.CloseTrigger aria-label="关闭快速跳转" />
            </Modal.Header>
            <Modal.Body>
              <TextField
                aria-label="搜索管理页面"
                className="adm-command-search"
                value={query}
                onChange={(value) => {
                  setQuery(value);
                  setActive(0);
                }}
              >
                <InputGroup>
                  <InputGroup.Prefix>
                    <Search size={19} />
                  </InputGroup.Prefix>
                  <InputGroup.Input
                    autoFocus
                    placeholder="要前往哪个页面？"
                    role="combobox"
                    aria-controls={id}
                    aria-expanded="true"
                    aria-activedescendant={
                      results[active] ? `${id}-${active}` : undefined
                    }
                    onKeyDown={(event) => {
                      if (
                        event.key === "ArrowDown" ||
                        event.key === "ArrowUp"
                      ) {
                        event.preventDefault();
                        setActive((index) =>
                          Math.max(
                            0,
                            Math.min(
                              results.length - 1,
                              index + (event.key === "ArrowDown" ? 1 : -1),
                            ),
                          ),
                        );
                      }
                      if (event.key === "Enter") {
                        event.preventDefault();
                        navigate(active);
                      }
                    }}
                  />
                </InputGroup>
              </TextField>
              <div
                className="adm-command-results"
                role="listbox"
                aria-label="管理页面"
                id={id}
              >
                {results.map(({ href, label, Icon, group }, index) => (
                  <div
                    key={href}
                    id={`${id}-${index}`}
                    role="option"
                    aria-selected={active === index}
                  >
                    <Button
                      variant="ghost"
                      className={active === index ? "is-active" : ""}
                      onPress={() => navigate(index)}
                    >
                      <span className="adm-command-icon">
                        <Icon size={18} />
                      </span>
                      <span>
                        <b>{label}</b>
                        <small>{group}</small>
                      </span>
                      <ArrowUpRight size={15} />
                    </Button>
                  </div>
                ))}
                {!results.length && (
                  <div className="adm-command-empty">
                    <SearchX size={24} />
                    <p>没有找到页面，试试“模板”或“设置”。</p>
                  </div>
                )}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd> 选择 <kbd>↵</kbd> 前往
              </span>
              <span>
                <kbd>esc</kbd> 关闭
              </span>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
