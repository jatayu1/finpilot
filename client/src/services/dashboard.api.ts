import { listBudgets } from './budgets.api';
import { listGoals } from './goals.api';
import { getSummary as getPeriodSummary } from './reports.api';
import { listTransactions } from './transactions.api';
import { getNetWorthSummary } from './portfolio.api';
import type { DashboardData } from '../types';

// These are deliberately thin wrappers around the established finance services. The dashboard
// has no private Axios instance and therefore inherits the same auth/error behaviour as M2/M3.
export function getSummary(dateFrom: string, dateTo: string) {
  return getPeriodSummary({ dateFrom, dateTo });
}

export function getBudgets() {
  return listBudgets();
}

export function getGoals() {
  return listGoals();
}

export function getPortfolioSummary() {
  return getNetWorthSummary();
}

export function getRecentTransactions(limit = 5) {
  return listTransactions({ sort: 'occurredAt:desc', page: 1, pageSize: limit });
}

/** A one-row query gives the summary panel an exact current-month empty state via `total`. */
export function getTransactionsInRange(dateFrom: string, dateTo: string) {
  return listTransactions({
    dateFrom,
    dateTo,
    sort: 'occurredAt:desc',
    page: 1,
    pageSize: 1,
  });
}

/** Convenience loader; pages may call the exported panel functions independently instead. */
export async function getDashboardData(dateFrom: string, dateTo: string): Promise<DashboardData> {
  const [summary, budgets, goals, recentTransactions, portfolioSummary] = await Promise.all([
    getSummary(dateFrom, dateTo),
    getBudgets(),
    getGoals(),
    getRecentTransactions(),
    getPortfolioSummary(),
  ]);

  return { summary, budgets, goals, recentTransactions, portfolioSummary };
}
