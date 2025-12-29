// lib/storage.ts
export type Task = { id: string; title: string; done: boolean };
export type LedgerEntry = { id: string; date: string; type: "WEEKLY_PAY"; amount: number; weekKey: string };

const K_TASKS = "weeklypay_tasks";
const K_BALANCE = "weeklypay_balance";
const K_LASTPAID_WEEK = "weeklypay_lastPaidWeek";
const K_LEDGER = "weeklypay_ledger";

export function loadTasks(): Task[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(K_TASKS) || "[]");
  } catch {
    return [];
  }
}

export function saveTasks(tasks: Task[]) {
  localStorage.setItem(K_TASKS, JSON.stringify(tasks));
}

export function loadBalance(): number {
  if (typeof window === "undefined") return 0;
  const v = localStorage.getItem(K_BALANCE);
  return v ? Number(v) : 0;
}

export function saveBalance(balance: number) {
  localStorage.setItem(K_BALANCE, String(balance));
}

export function loadLastPaidWeek(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(K_LASTPAID_WEEK);
}

export function saveLastPaidWeek(weekKey: string) {
  localStorage.setItem(K_LASTPAID_WEEK, weekKey);
}

export function loadLedger(): LedgerEntry[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(K_LEDGER) || "[]");
  } catch {
    return [];
  }
}

export function saveLedger(entries: LedgerEntry[]) {
  localStorage.setItem(K_LEDGER, JSON.stringify(entries));
}