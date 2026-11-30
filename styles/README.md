# 样式维护指南

[全局入口](core/globals.css) 只加载 Tailwind、HeroUI、主题变量、基础重置和无障碍设置。工作台、账户、模板社区、后台和公开分享页的布局与视觉样式由对应业务组件维护。

| 需要维护的界面 | 样式归属 |
| --- | --- |
| 使用指南 | [指南入口](../components/business/help/styles/help.scss)，包括页头导航、正文卡片和页脚 |
| 已登录账号入口 | [账号按钮](../components/business/account/wallet/wallet-account.module.scss)和[钱包头像](../components/business/account/wallet/wallet-identity.module.scss)，包括网络标识、积分和菜单 |
| 首页 | [首页入口](../components/business/home/styles/home.scss)，包括品牌动效、导航与纸张预览 |
| 简历编辑器、协作链接 | [编辑器入口](../components/business/editor/styles/editor.scss)，包括工具栏、云端访问提示、设置、导出、弹窗和[可编辑纸面的拖放反馈](../components/business/editor/styles/paper-drag.scss) |
| 工作台 | [共享导航与布局](../components/business/workspace/styles/shell.scss)、[业务页共用界面](../components/business/workspace/styles/surfaces.scss)、[简历库与弹窗](../components/business/workspace/styles/dashboard.scss) |
| 模板中心与原创稿件 | [平台与社区目录](../components/business/templates/styles/library.scss)、[作者工作区](../components/business/templates/styles/author.scss) |
| 账号与会员 | [账号概览、权益、订单与积分](../components/business/account/styles/account.scss) |
| 路由等待和工作台 loading | [路由过渡](../components/common/navigation/styles/navigation.scss)、[工作台骨架](../components/business/workspace/loading/workspace-loading.scss)、[导航等待图标](../components/business/workspace/loading/nav-spinner.scss) |
| 组件 loading | [模板卡片](../components/business/templates/community/loading/skeleton.scss)、[账号占位](../components/business/account/wallet/loading.module.scss) |
| 通用数据表格 | HeroUI Table 提供默认外观，DataGrid 仅补充分页、滚动和窄容器切换等布局。 |
| 管理后台 | 导航、登录与页面布局在业务组件中使用 Tailwind；[后台样式](../components/business/admin/styles/admin.css)保留后台主题、折叠状态、图表和共享控件的局部适配。 |
| 简历内容 | [纸张模板](../components/business/resume/styles/paper/index.scss)、[编辑器打印](../components/business/resume/styles/editor-print.scss)；公开分享的 PDF 也使用同一套纸张版式 |

图片复刻模板与参考模板的专属 CSS 集中在 [纸面模板样式目录](../components/business/resume/styles/paper/templates)，文件名使用模板 ID。图片模板在初始化时将 CSS 写入外观快照，参考模板按纸面的版式标记加载同目录的样式。基础排版与通用主题仍由纸张入口管理。

首页和编辑器通过路由标记限定共用控件的外观，避免离开后旧样式影响其他页面，同时兼容挂在 `body` 下的弹窗。新业务样式从所属页面或组件引入，不要加入根布局。按类名查找可见[选择器索引](CLASS-MAP.md)。
