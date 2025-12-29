"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getOwnerKey } from "@/lib/owner";
import { getWeekKey } from "@/lib/week";

type LedgerRow = {
  id: string;
  created_at: string;
  owner_key: string;
  week_key: string;
  type: string;
  amount: number;
};

type RulesRow = {
  weekly_pay_mode: string; // 'fixed' | 'divide4'
  weekly_pay_amount: number;
  living_budget: number;
};

const DEFAULT_WEEKLY_PAY = 50000;

export default function PayPage() {
  const weekKey = useMemo(() => getWeekKey(), []);
  const [ownerKey, setOwnerKey] = useState("");

  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState("");
  const [canPay, setCanPay] = useState(false);

  const [weeklyPay, setWeeklyPay] = useState(DEFAULT_WEEKLY_PAY);
  const [paidSum, setPaidSum] = useState(0); // 주급 지급 누적
  const [poolBalance, setPoolBalance] = useState(0); // 생활비 풀 잔액
  const [ledger, setLedger] = useState<LedgerRow[]>([]);

  useEffect(() => {
    setOwnerKey(getOwnerKey());
  }, []);

  async function fetchWeeklyPayAmount(ok: string): Promise<number> {
    const { data, error } = await supabase
      .from("rules")
      .select("weekly_pay_mode, weekly_pay_amount, living_budget")
      .eq("owner_key", ok)
      .maybeSingle();

    if (error || !data) return DEFAULT_WEEKLY_PAY;

    const r = data as RulesRow;
    const mode = r.weekly_pay_mode;
    const fixed = Number(r.weekly_pay_amount ?? 0);
    const living = Number(r.living_budget ?? 0);

    if (mode === "divide4") return Math.floor(living / 4);
    return fixed > 0 ? fixed : DEFAULT_WEEKLY_PAY;
  }

  async function fetchProgress(ok: string): Promise<{ total: number; done: number }> {
    const { data: tasks, error: tErr } = await supabase.from("tasks").select("id").eq("owner_key", ok);
    if (tErr) throw new Error("tasks 조회 실패: " + tErr.message);
    const total = (tasks ?? []).length;

    const { data: checks, error: cErr } = await supabase
      .from("task_checks")
      .select("task_id")
      .eq("owner_key", ok)
      .eq("week_key", weekKey)
      .eq("checked", true);
    if (cErr) throw new Error("task_checks 조회 실패: " + cErr.message);

    const done = (checks ?? []).length;
    return { total, done };
  }

  async function alreadyPaidThisWeek(ok: string): Promise<boolean> {
    const { data, error } = await supabase
      .from("ledger_entries")
      .select("id")
      .eq("owner_key", ok)
      .eq("week_key", weekKey)
      .eq("type", "weekly_payout")
      .maybeSingle();

    if (error && error.code !== "PGRST116") {
      throw new Error("weekly_payout 확인 실패: " + error.message);
    }
    return !!data;
  }

  async function refreshLedgerPaidAndPool(ok: string) {
    const { data, error } = await supabase
      .from("ledger_entries")
      .select("id, created_at, owner_key, week_key, type, amount")
      .eq("owner_key", ok)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw new Error("ledger 조회 실패: " + error.message);

    const rows = (data ?? []) as LedgerRow[];
    setLedger(rows);

    const deposits = rows
      .filter((r) => r.type === "living_budget_deposit")
      .reduce((acc, r) => acc + Number(r.amount), 0);

    const payouts = rows
      .filter((r) => r.type === "weekly_payout")
      .reduce((acc, r) => acc + Number(r.amount), 0);

    setPaidSum(payouts);
    setPoolBalance(deposits - payouts);
  }

  async function getPoolBalanceFromDB(ok: string): Promise<number> {
    const { data, error } = await supabase
      .from("ledger_entries")
      .select("type, amount")
      .eq("owner_key", ok);

    if (error) throw new Error("pool 조회 실패: " + error.message);

    const rows = data ?? [];
    const deposits = rows
      .filter((r: any) => r.type === "living_budget_deposit")
      .reduce((a: number, r: any) => a + Number(r.amount), 0);

    const payouts = rows
      .filter((r: any) => r.type === "weekly_payout")
      .reduce((a: number, r: any) => a + Number(r.amount), 0);

    return deposits - payouts;
  }

  async function refreshAll(ok: string) {
    setLoading(true);
    try {
      const amount = await fetchWeeklyPayAmount(ok);
      setWeeklyPay(amount);

      const { total, done } = await fetchProgress(ok);
      const paid = await alreadyPaidThisWeek(ok);

      await refreshLedgerPaidAndPool(ok);

      if (total === 0) {
        setCanPay(false);
        setReason("할 일이 없어요. /tasks에서 할 일을 추가해줘.");
      } else if (done !== total) {
        setCanPay(false);
        setReason(`아직 조건 미달이에요. (${done}/${total} 완료)`);
      } else if (paid) {
        setCanPay(false);
        setReason("이번 주는 이미 주급을 받았어요. (DB 기준)");
      } else {
        setCanPay(true);
        setReason("조건 충족! 주급을 받을 수 있어요.");
      }
    } catch (e: any) {
      setCanPay(false);
      setReason(e?.message ?? "알 수 없는 오류");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!ownerKey) return;
    refreshAll(ownerKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerKey, weekKey]);

  async function pay() {
    if (!ownerKey) return;

    try {
      setLoading(true);

      // 1) 주급 금액
      const amount = await fetchWeeklyPayAmount(ownerKey);
      setWeeklyPay(amount);

      // 2) 조건(할일 완료/중복 지급) 재확인
      const { total, done } = await fetchProgress(ownerKey);
      if (total === 0) {
        setCanPay(false);
        setReason("할 일이 없어서 주급을 받을 수 없어요.");
        return;
      }
      if (done !== total) {
        setCanPay(false);
        setReason(`아직 조건 미달이에요. (${done}/${total} 완료)`);
        return;
      }
      const paid = await alreadyPaidThisWeek(ownerKey);
      if (paid) {
        setCanPay(false);
        setReason("이번 주는 이미 주급을 받았어요.");
        return;
      }

      // ✅ 3) 풀 잔액 체크(여기가 핵심)
      const pool = await getPoolBalanceFromDB(ownerKey);
      if (pool < amount) {
        setCanPay(false);
        setReason(
          `풀 잔액 부족! (남은 풀: ${pool.toLocaleString()}원) /settings에서 이번 달 생활비를 적립해줘.`
        );
        await refreshLedgerPaidAndPool(ownerKey);
        return;
      }

      // 4) 지급
      const { error } = await supabase.from("ledger_entries").insert({
        owner_key: ownerKey,
        week_key: weekKey,
        type: "weekly_payout",
        amount,
      });

      if (error) {
        setCanPay(false);
        setReason("지급 실패: " + error.message);
        return;
      }

      setCanPay(false);
      setReason("주급 지급 완료! (DB 기록됨)");
      await refreshLedgerPaidAndPool(ownerKey);
    } catch (e: any) {
      setCanPay(false);
      setReason(e?.message ?? "알 수 없는 오류");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="max-w-xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">주급 받기</h1>
        <Link className="text-sm underline" href="/">
          홈으로
        </Link>
      </div>

      <section className="rounded-xl border p-4 space-y-2">
        <div className="text-sm text-gray-500">남은 생활비 풀(POOL)</div>
        <div className="text-3xl font-semibold">{loading ? "로딩..." : `${poolBalance.toLocaleString()}원`}</div>
        <div className="text-xs text-gray-500">* 생활비 적립 - 주급 지급 누적</div>
      </section>

      <section className="rounded-xl border p-4 space-y-2">
        <div className="text-sm text-gray-500">이번 주 주급(설정 기준)</div>
        <div className="text-2xl font-semibold">{weeklyPay.toLocaleString()}원</div>
        <div className="text-sm text-gray-600">{reason}</div>

        <button
          className={`w-full mt-2 px-4 py-3 rounded-lg ${
            canPay ? "bg-green-600 text-white" : "bg-gray-200 text-gray-600"
          }`}
          onClick={pay}
          disabled={!canPay || loading}
        >
          주급 받기
        </button>

        <div className="flex gap-3 pt-2">
          <Link className="text-sm underline text-gray-600" href="/tasks">
            할 일
          </Link>
          <Link className="text-sm underline text-gray-600" href="/settings">
            설정(생활비 적립)
          </Link>
        </div>
      </section>

      <section className="rounded-xl border p-4 space-y-2">
        <div className="font-semibold">주급 지급 누적</div>
        <div className="text-lg">{loading ? "로딩..." : `${paidSum.toLocaleString()}원`}</div>
      </section>

      <section className="rounded-xl border p-4 space-y-2">
        <div className="font-semibold">최근 장부 기록</div>
        {ledger.length === 0 ? (
          <div className="text-sm text-gray-500">아직 기록이 없어요.</div>
        ) : (
          <ul className="space-y-2">
            {ledger.slice(0, 10).map((e) => (
              <li key={e.id} className="flex items-center justify-between text-sm border rounded-lg p-2">
                <span>
                  {e.type} / {e.week_key}
                </span>
                <span className="font-medium">{Number(e.amount).toLocaleString()}원</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}