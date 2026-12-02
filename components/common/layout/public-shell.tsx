"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu } from "lucide-react";
import { useState, useEffect } from "react";
import { Button, Modal } from "@heroui/react";
import { cn } from "cn";
import { siteLinks } from "@/config/navigation";
/** 渲染指向首页的墨格品牌标识。
 * @param className 追加到品牌链接的样式类，供局部页面调整品牌占比。
 * @returns 可访问的首页品牌链接。
 */
export function Brand({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("brand", className)} aria-label="墨格首页">
      <img src="/brand/mark.svg" alt="" />
      <span>
        墨格<small>MOGE</small>
      </span>
    </Link>
  );
}
/** 渲染公共站点导航，移动端将各页面和工作台入口集中到菜单。 */
export function Header() {
  const path = usePathname(),
    [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  return (
    <>
      <a className="mg-skip-link" href="#main-content">
        跳至正文
      </a>
      <header className="site-header mg-header">
        <Brand />
        <nav aria-label="主导航">
          {siteLinks.map(([label, href]) => (
            <Link
              key={href}
              className={path === href ? "active" : ""}
              aria-current={path === href ? "page" : undefined}
              href={href}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="mg-header-actions">
          <Link className="header-cta" href="/resumes">
            进入工作台 <ArrowUpRight size={16} />
          </Link>
          <Button
            variant="ghost"
            isIconOnly
            className="mg-mobile-menu"
            aria-label="打开主导航"
            onPress={() => setOpen(true)}
          >
            <Menu size={21} />
          </Button>
        </div>
      </header>
      <Modal.Backdrop
        isOpen={open}
        onOpenChange={setOpen}
        className="mg-nav-backdrop"
      >
        <Modal.Container placement="top" size="sm">
          <Modal.Dialog className="mg-mobile-dialog">
            <Modal.Header>
              <Modal.Heading>探索墨格</Modal.Heading>
              <Modal.CloseTrigger aria-label="关闭主导航" />
            </Modal.Header>
            <Modal.Body>
              <nav aria-label="移动端主导航">
                {siteLinks.map(([label, href]) => (
                  <Link
                    key={href}
                    href={href}
                    aria-current={path === href ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    {label}
                    <ArrowUpRight size={16} />
                  </Link>
                ))}
                <Link href="/resumes" onClick={() => setOpen(false)}>
                  进入工作台 <ArrowUpRight size={16} />
                </Link>
              </nav>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
/** 渲染公共站点页脚的品牌、常用链接和版权信息。 */
export function Footer() {
  return (
    <footer className="site-footer mg-footer">
      <div>
        <Brand />
        <p>把经历，写成一张能投的纸。</p>
      </div>
      <nav aria-label="页脚导航">
        <Link href="/templates">探索模板</Link>
        <Link href="/help">使用指南</Link>
        <Link href="/resumes">
          开始制作 <ArrowUpRight size={13} />
        </Link>
      </nav>
      <div className="mg-footer-meta">
        <span>认真表达，从容出发。</span>
        <small>© {new Date().getFullYear()} 墨格 MOGE</small>
      </div>
    </footer>
  );
}
