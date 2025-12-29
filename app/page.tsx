"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getOwnerKey } from "@/lib/owner";
import { getWeekKey } from "@/lib/week";

type RulesRow = {
  weekly_pay_mode: string;
  weekly_pay_amount: number;
  living_budget: number;
};

const DEFAULT_WEEKLY_PAY = 50000;

export default function HomePage() {
  const weekKey = useMemo(() => getWeekKey(), []);
  const [ownerKey, setOwnerKey] = useState("");

  const [loading, setLoading] = useState(true);

  const [totalTasks, setTotalTasks] = useState(0);
  const [doneCount, setDoneCount] = useState(0);

  const [weeklyPayPreview, setWeeklyPayPreview] = useState(DEFAULT_WEEKLY_PAY);
  const [poolBalance, setPoolBalance] = useState(0);

  useEffect(() => {
    setOwnerKey(getOwnerKey());
  }, []);

  useEffect(() => {
    if (!ownerKey) return;

    (async () => {
      setLoading(true);

      // 1) rules -> 주급 미리보기
      const { data: rule, error: rErr } = await supabase
        .from("rules")
        .select("weekly_pay_mode, weekly_pay_amount, living_budget")
        .eq("owner_key", ownerKey)
        .maybeSingle();

      if (!rErr && rule) {
        const rr = rule as RulesRow;
        const mode = rr.weekly_pay_mode;
        const fixed = Number(rr.weekly_pay_amount ?? 0);
        const living = Number(rr.living_budget ?? 0);
        const preview = mode === "divide4" ? Math.floor(living / 4) : fixed || DEFAULT_WEEKLY_PAY;
        setWeeklyPayPreview(preview);
      } else {
        setWeeklyPayPreview(DEFAULT_WEEKLY_PAY);
      }

      // 2) tasks / checks -> 진행률
      const { data: tasks, error: tErr } = await supabase
        .from("tasks")
        .select("id")
        .eq("owner_key", ownerKey);

      if (tErr) {
        setLoading(false);
        return;
      }

      const total = (tasks ?? []).length;

      const { data: checks, error: cErr } = await supabase
        .from("task_checks")
        .select("task_id")
        .eq("owner_key", ownerKey)
        .eq("week_key", weekKey)
        .eq("checked", true);

      if (cErr) {
        setLoading(false);
        return;
      }

      // 3) ledger -> 풀 잔액
      const { data: ledger, error: lErr } = await supabase
        .from("ledger_entries")
        .select("type, amount")
        .eq("owner_key", ownerKey);

      if (lErr) {
        setLoading(false);
        return;
      }

      const deposits = (ledger ?? [])
        .filter((r: any) => r.type === "living_budget_deposit")
        .reduce((a: number, r: any) => a + Number(r.amount), 0);

      const payouts = (ledger ?? [])
        .filter((r: any) => r.type === "weekly_payout")
        .reduce((a: number, r: any) => a + Number(r.amount), 0);

      setPoolBalance(deposits - payouts);
      setTotalTasks(total);
      setDoneCount((checks ?? []).length);

      setLoading(false);
    })();
  }, [ownerKey, weekKey]);

  const progressText =
    totalTasks === 0 ? "할 일이 아직 없어요" : `${doneCount} / ${totalTasks} 완료`;

  const canPay = totalTasks > 0 && doneCount === totalTasks;

  return (
    <main className="max-w-xl mx-auto p-6 space-y-6">
      <h1 className="text-2xl font-bold">주급 앱</h1>

      <section className="rounded-xl border p-4 space-y-2">
        <div className="text-sm text-gray-500">남은 생활비 풀(POOL)</div>
        <div className="text-3xl font-semibold">{loading ? "로딩..." : `${poolBalance.toLocaleString()}원`}</div>
      </section>

      <section className="rounded-xl border p-4 space-y-2">
        <div className="text-sm text-gray-500">이번 주 진행률</div>
        <div className="text-lg">{loading ? "로딩..." : progressText}</div>
        <div className="text-xs text-gray-500">이번 주 키: {weekKey}</div>
      </section>

      <section className="rounded-xl border p-4 space-y-2">
        <div className="text-sm text-gray-500">이번 주 주급 미리보기</div>
        <div className="text-2xl font-semibold">{loading ? "로딩..." : `${weeklyPayPreview.toLocaleString()}원`}</div>
      </section>

      <section className="flex gap-3">
        <Link className="px-4 py-2 rounded-lg bg-black text-white" href="/tasks">
          할 일
        </Link>
        <Link className="px-4 py-2 rounded-lg bg-gray-200" href="/settings">
          설정/적립
        </Link>
        <Link
          className={`px-4 py-2 rounded-lg ${
            canPay ? "bg-green-600 text-white" : "bg-gray-200 text-gray-600"
          }`}
          href="/pay"
        >
          주급 받기
        </Link>
      </section>
    </main>
  );
}