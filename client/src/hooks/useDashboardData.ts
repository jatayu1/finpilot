import { useMemo } from 'react';
import { dashboardApi } from '../services';
import { useResource } from './useResource';

function localIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function currentMonthRange(reference = new Date()) {
  const dateTo = localIsoDate(reference);
  return { dateFrom: `${dateTo.slice(0, 7)}-01`, dateTo };
}

/**
 * Starts the dashboard finance requests independently. The browser dispatches them together, but
 * every returned resource retains its own loading, error and retry state so one failed panel never
 * blanks the others.
 */
export function useDashboardData() {
  const range = useMemo(() => currentMonthRange(), []);
  const summary = useResource(
    () => dashboardApi.getSummary(range.dateFrom, range.dateTo),
    [range.dateFrom, range.dateTo],
  );
  const currentMonthTransactions = useResource(
    () => dashboardApi.getTransactionsInRange(range.dateFrom, range.dateTo),
    [range.dateFrom, range.dateTo],
  );
  const budgets = useResource(() => dashboardApi.getBudgets(), []);
  const goals = useResource(() => dashboardApi.getGoals(), []);
  const recentTransactions = useResource(() => dashboardApi.getRecentTransactions(5), []);
  const portfolioSummary = useResource(() => dashboardApi.getPortfolioSummary(), []);

  return {
    range,
    summary,
    currentMonthTransactions,
    budgets,
    goals,
    recentTransactions,
    portfolioSummary,
  };
}

export default useDashboardData;
