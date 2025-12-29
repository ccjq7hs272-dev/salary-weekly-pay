"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getOwnerKey } from "@/lib/owner";
import { getMonthRange, getTodayISO } from "@/lib/date";

type RuleRow = {
  owner_key: string;
  salary_day: number;
  living_budget: number;
  pay_weekday: number;
  weekly_pay_mode: string;   // 'fixed' | 'divide4'
  weekly_pay_amount: number; // fixed일 때 사용
};

export default function SettingsPage() {
  const ownerKey = useMemo(() => getOwnerKey(), []);
  const [loading, setLoading] = useState(true);

  const [salaryDay, setSalaryDay] = useState(25);
  const [livingBudget, setLivingBudget] = useState(0);
  const [payWeekday, setPayWeekday] = useState(1); // 월요일=1
  const [mode, setMode] = useState<"fixed" | "divide4">("fixed");
  const [fixedAmount, setFixedAmount] = useState(50000);

  async function ensureRule() {
    // rules row 가져오기
    const { data, error } = await supabase
      .from("rules")
      .select("owner_key,salary_day,living_budget,pay_weekday,weekly_pay_mode,weekly_pay_amount")
      .eq("owner_key", ownerKey)
      .maybeSingle();

    if (error && error.code !== "PGRST116") {
      alert("rules 조회 실패: " + error.message);
      return;
    }

    if (!data) {
      // 없으면 기본값으로 생성
      const { error: insErr } = await supabase.from("rules").insert({
        owner_key: ownerKey,
        salary_day: 25,
        living_budget: 0,
        pay_weekday: 1,
        weekly_pay_mode: "fixed",
        weekly_pay_amount: 50000,
      });

      if (insErr) {
        alert("rules 생성 실패: " + insErr.message);
        return;
      }

      // 다시 조회
      return ensureRule();
    }

    const r = data as RuleRow;
    setSalaryDay(r.salary_day);
    setLivingBudget(Number(r.living_budget));
    setPayWeekday(r.pay_weekday);
    setMode((r.weekly_pay_mode as any) === "divide4" ? "divide4" : "fixed");
    setFixedAmount(Number(r.weekly_pay_amount));
  }

  useEffect(() => {
    (async () => {
      setLoading(true);
      await ensureRule();
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    const { error } = await supabase.from("rules").update({
      salary_day: salaryDay,
      living_budget: livingBudget,
      pay_weekday: payWeekday,
      weekly_pay_mode: mode,
      weekly_pay_amount: fixedAmount,
    }).eq("owner_key", ownerKey);

    if (error) {
      alert("저장 실패: " + error.message);
      return;
    }
    alert("저장 완료!");
  }



  async function depositLivingBudget() {
  const { startISO, endISO } = getMonthRange();

  // 1) 이번 달에 이미 적립했는지 확인
  const { data: existing, error: checkErr } = await supabase
    .from("ledger_entries")
    .select("id")
    .eq("owner_key", ownerKey)
    .eq("type", "living_budget_deposit")
    .gte("week_key", startISO)
    .lt("week_key", endISO)
    .limit(1);

  if (checkErr) {
    alert("적립 확인 실패: " + checkErr.message);
    return;
  }

  if ((existing ?? []).length > 0) {
    alert("이번 달 생활비는 이미 적립했어!");
    return;
  }

  // 2) rules의 living_budget 만큼 적립(풀에 넣기)
  if (!livingBudget || livingBudget <= 0) {
    alert("생활비 총액(living_budget)을 먼저 설정해줘!");
    return;
  }

  const { error: insErr } = await supabase.from("ledger_entries").insert({
    owner_key: ownerKey,
    week_key: getTodayISO(),
    type: "living_budget_deposit",
    amount: livingBudget,
  });

  if (insErr) {
    alert("적립 실패: " + insErr.message);
    return;
  }

  alert("이번 달 생활비 적립 완료! (풀에 들어갔어)");
}



  const previewWeekly =
    mode === "fixed" ? fixedAmount : Math.floor((livingBudget || 0) / 4);

  return (
    <main className="max-w-xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">설정</h1>
        <Link className="text-sm underline" href="/">홈으로</Link>
      </div>

      {loading ? (
        <div className="text-sm text-gray-500">로딩 중...</div>
      ) : (
        <div className="rounded-xl border p-4 space-y-4">
          <div>
            <div className="text-sm text-gray-500">월급일(일)</div>
            <input
              className="border rounded-lg px-3 py-2 w-full"
              type="number"
              value={salaryDay}
              onChange={(e) => setSalaryDay(Number(e.target.value))}
              min={1}
              max={31}
            />
          </div>

          <div>
            <div className="text-sm text-gray-500">생활비 총액(원)</div>
            <input
              className="border rounded-lg px-3 py-2 w-full"
              type="number"
              value={livingBudget}
              onChange={(e) => setLivingBudget(Number(e.target.value))}
              min={0}
            />
          </div>

          <div>
            <div className="text-sm text-gray-500">주급 지급 방식</div>
            <select
              className="border rounded-lg px-3 py-2 w-full"
              value={mode}
              onChange={(e) => setMode(e.target.value as any)}
            >
              <option value="fixed">고정 주급</option>
              <option value="divide4">생활비/4</option>
            </select>
          </div>

          <div>
            <div className="text-sm text-gray-500">고정 주급 금액(원) (고정 모드일 때)</div>
            <input
              className="border rounded-lg px-3 py-2 w-full"
              type="number"
              value={fixedAmount}
              onChange={(e) => setFixedAmount(Number(e.target.value))}
              min={0}
            />
          </div>

          <div className="rounded-lg bg-gray-50 p-3 text-sm">
            이번 설정 기준 “주급 미리보기”: <b>{previewWeekly.toLocaleString()}원</b>
          </div>

          <button className="px-4 py-2 rounded-lg bg-black text-white w-full" onClick={save}>
            저장
          </button>

          <button
  className="px-4 py-2 rounded-lg bg-blue-600 text-white w-full"
  onClick={depositLivingBudget}
>
  이번 달 생활비 적립하기 (풀에 넣기)
</button>

          <div className="text-xs text-gray-400">owner_key: {ownerKey.slice(0, 8)}...</div>
        </div>
      )}
    </main>
  );
}