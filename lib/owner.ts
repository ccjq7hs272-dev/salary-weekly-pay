// lib/owner.ts
const STORAGE_KEY = "weeklypay_owner_key";

function makeKey(): string {
  // crypto.randomUUID()가 있으면 그걸 쓰고, 없으면 랜덤 문자열
  return (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)) as string;
}

export function getOwnerKey(): string {
  if (typeof window === "undefined") return "";

  const existing = localStorage.getItem(STORAGE_KEY);
  if (existing) return existing;

  const created = makeKey();
  localStorage.setItem(STORAGE_KEY, created);
  return created;
}