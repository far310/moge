"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Coins } from "lucide-react";
import { cn } from "cn";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { creditLabels } from "@/features/account/credits/labels";
import type { CreditEntry } from "@/types/business/account/credits";
import { DataGrid } from "@/components/ui/table/data-grid";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { WalletControl } from "./wallet/wallet";

/** 显示当前余额、已记录积分流水和服务端分页。 */
export function Credits() {
  const session = useSession();
  const user = session.data?.user;
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("all");
  const list = useQuery({
    queryKey: ["private-credits", user?.id, page, filter],
    queryFn: () =>
      api<{
        balance: number;
        granted: boolean;
        rows: CreditEntry[];
        total: number;
      }>(
        "account/credits?" +
          new URLSearchParams({ page: String(page), filter }),
      ),
    enabled: !!user,
    retry: false,
    staleTime: 0,
  });

  return (
    <div className="page-content account-center account-credits">
      <Link className="workspace-inline-link" href="/account">
        <ArrowLeft size={15} /> 账号与会员
      </Link>
      <div className="page-heading">
        <div>
          <h1>模板积分</h1>
          <p>查看模板获取、原创收益和其他积分变动。</p>
        </div>
      </div>
      {session.isPending ? (
        <div className="workspace-panel workspace-state" role="status">
          正在读取账号…
        </div>
      ) : !user ? (
        <section className="workspace-panel workspace-state">
          <span className="workspace-icon">
            <Coins size={20} />
          </span>
          <h2>登录后查看积分</h2>
          <WalletControl />
        </section>
      ) : (
        <>
          <section className="workspace-cover community-balance">
            <div>
              <h2>
                <Coins size={18} /> 可用积分
              </h2>
              <strong>
                {(list.data?.balance ?? user.credits).toLocaleString("zh-CN")}
              </strong>
            </div>
            <p>永久有效，仅用于站内模板。积分不可充值、转赠或提现。</p>
          </section>
          {list.data?.granted === false && (
            <p className="account-credit-notice">
              下次完成钱包签名登录时可领取一次初始积分。
            </p>
          )}
          <section className="workspace-panel account-ledger">
            <h2 className="workspace-section-title">收支明细</h2>
            <DataGrid
              label="积分收支明细"
              responsiveRecords
              rows={list.data?.rows ?? []}
              total={list.data?.total}
              page={page}
              pageSize={15}
              onQueryChange={(next) => setPage(Number(next.page) || 1)}
              pending={list.isPending}
              error={list.error}
              onRefresh={() => list.refetch()}
              emptyTitle="暂无积分记录"
              emptyDescription="积分变动会在这里显示。"
              toolbar={
                <StudioSelect
                  label="流水类型"
                  value={filter}
                  onChange={(value) => {
                    setFilter(value);
                    setPage(1);
                  }}
                  options={[
                    { id: "all", label: "全部收支" },
                    ...Object.entries(creditLabels).map(([id, label]) => ({
                      id,
                      label,
                    })),
                  ]}
                />
              }
              columns={[
                {
                  id: "time",
                  title: "时间",
                  rowHeader: true,
                  render: (row) =>
                    new Date(row.createdAt).toLocaleString("zh-CN"),
                },
                {
                  id: "kind",
                  title: "来源",
                  render: (row) => creditLabels[row.kind],
                },
                {
                  id: "amount",
                  title: "变动",
                  render: (row) => (
                    <strong
                      className={cn({ "community-income": row.amount > 0 })}
                    >
                      {row.amount > 0 ? "+" : ""}
                      {row.amount}
                    </strong>
                  ),
                },
                {
                  id: "balance",
                  title: "变动后余额",
                  render: (row) => row.balance,
                },
                { id: "reason", title: "说明", render: (row) => row.reason },
              ]}
            />
          </section>
        </>
      )}
    </div>
  );
}
