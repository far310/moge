import "lenis/dist/lenis.css";
import "@/components/business/home/styles/home.scss";
import { Landing } from "@/components/business/home/landing";
export default function Home() {
  // 路由标记没有布局盒，让挂在 body 上的弹窗也能使用本页样式。
  return (
    <>
      <template data-moge-style="home" />
      <Landing />
    </>
  );
}
