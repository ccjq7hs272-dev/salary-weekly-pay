"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getWeekKey } from "@/lib/week";
import { supabase } from "@/lib/supabase";
import { getOwnerKey } from "@/lib/owner";

type TaskRow = { id: string; title: string; created_at: string; owner_key: string };
type CheckRow = { id: string; task_id: string; week_key: string; checked: boolean; owner_key: string };

type TaskVM = { id: string; title: string; done: boolean };

export default function TasksPage() {
  const weekKey = useMemo(() => getWeekKey(), []);
  const [tasks, setTasks] = useState<TaskVM[]>([]);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const ownerKey = useMemo(() => getOwnerKey(), []);

  async function refresh() {
    setLoading(true);

    // 1) tasks 불러오기
    const { data: taskRows, error: tErr } = await supabase
      .from("tasks")
      .select("id,title,created_at,owner_key")
      .eq("owner_key", ownerKey)
      .order("created_at", { ascending: false });

    if (tErr) {
      alert("tasks 조회 실패: " + tErr.message);
      setLoading(false);
      return;
    }

    const taskList = (taskRows ?? []) as TaskRow[];

    // 2) 이번 주 체크(task_checks) 불러오기
    const { data: checkRows, error: cErr } = await supabase
      .from("task_checks")
      .select("id,task_id,week_key,checked,owner_key")
      .eq("owner_key", ownerKey)
      .eq("week_key", weekKey);

    if (cErr) {
      alert("task_checks 조회 실패: " + cErr.message);
      setLoading(false);
      return;
    }

    const checks = (checkRows ?? []) as CheckRow[];
    const checkedMap = new Map(checks.map((c) => [c.task_id, c.checked]));

    // 3) 합쳐서 화면용(ViewModel) 만들기
    const vm: TaskVM[] = taskList.map((t) => ({
      id: t.id,
      title: t.title,
      done: checkedMap.get(t.id) ?? false,
    }));

    setTasks(vm);
    setLoading(false);
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey]);

  async function addTask() {
    const t = title.trim();
    if (!t) return;

    const { error } = await supabase.from("tasks").insert({
      owner_key: ownerKey,
      title: t,
    });

    if (error) {
      alert("할 일 추가 실패: " + error.message);
      return;
    }

    setTitle("");
    await refresh();
  }

  async function toggle(taskId: string) {
    const current = tasks.find((t) => t.id === taskId)?.done ?? false;
    const nextChecked = !current;

    // upsert: (owner_key, week_key, task_id) 유니크라서 있으면 업데이트, 없으면 insert
    const { error } = await supabase.from("task_checks").upsert(
      {
        owner_key: ownerKey,
        week_key: weekKey,
        task_id: taskId,
        checked: nextChecked,
      },
      { onConflict: "owner_key,week_key,task_id" }
    );

    if (error) {
      alert("체크 저장 실패: " + error.message);
      return;
    }

    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, done: nextChecked } : t)));
  }

  async function remove(taskId: string) {
    const { error } = await supabase.from("tasks").delete().eq("id", taskId).eq("owner_key", ownerKey);
    if (error) {
      alert("삭제 실패: " + error.message);
      return;
    }
    await refresh();
  }

  async function resetThisWeek() {
    // 이번 주 체크를 전부 false로
    // (row가 없던 애들은 그대로 false라서 괜찮고, 있던 애들은 업데이트)
    for (const t of tasks) {
      const { error } = await supabase.from("task_checks").upsert(
        {
          owner_key: ownerKey,
          week_key: weekKey,
          task_id: t.id,
          checked: false,
        },
        { onConflict: "owner_key,week_key,task_id" }
      );
      if (error) {
        alert("초기화 실패: " + error.message);
        return;
      }
    }
    await refresh();
  }

  const doneCount = tasks.filter((t) => t.done).length;

  return (
    <main className="max-w-xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">할 일 (DB버전)</h1>
        <Link className="text-sm underline" href="/">홈으로</Link>
      </div>

      <div className="rounded-xl border p-4 space-y-3">
        <div className="text-sm text-gray-500">이번 주 키: {weekKey}</div>
        <div className="text-lg">진행률: {doneCount} / {tasks.length}</div>

        <div className="flex gap-2">
          <input
            className="flex-1 border rounded-lg px-3 py-2"
            placeholder="예: 운동 30분"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => (e.key === "Enter" ? addTask() : null)}
          />
          <button className="px-4 py-2 rounded-lg bg-black text-white" onClick={addTask}>
            추가
          </button>
        </div>

        <button className="text-sm underline text-gray-600" onClick={resetThisWeek}>
          이번 주 체크 초기화
        </button>

        <div className="text-xs text-gray-400">
          owner_key: {ownerKey.slice(0, 8)}...
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-gray-500">로딩 중...</div>
      ) : (
        <ul className="space-y-2">
          {tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-3 rounded-xl border p-3">
              <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} />
              <div className={`flex-1 ${t.done ? "line-through text-gray-400" : ""}`}>{t.title}</div>
              <button className="text-sm text-red-600 underline" onClick={() => remove(t.id)}>
                삭제
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-3">
        <Link className="px-4 py-2 rounded-lg bg-gray-200" href="/pay">
          주급 받기 가기
        </Link>
      </div>
    </main>
  );
}