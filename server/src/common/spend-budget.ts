import { HttpException } from '@nestjs/common';

// Per-process safety rail. Production multi-replica deployments must additionally
// enforce a provider/account-level hard cap or replace this with a shared ledger.
let windowKey = new Date().toISOString().slice(0, 10);
let spentUsd = 0;

function refreshWindow(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== windowKey) { windowKey = today; spentUsd = 0; }
}

export function assertSpendBudget(maxDailyUsd: number): void {
  refreshWindow();
  if (maxDailyUsd > 0 && spentUsd >= maxDailyUsd) {
    throw new HttpException('Daily model spending cap reached.', 429);
  }
}

export function recordSpend(costUsd: number): void {
  refreshWindow();
  if (Number.isFinite(costUsd) && costUsd > 0) spentUsd += costUsd;
}

export function getSpendBudgetStatus(maxDailyUsd: number) {
  refreshWindow();
  return { date: windowKey, spentUsd: +spentUsd.toFixed(6), maxDailyUsd };
}
