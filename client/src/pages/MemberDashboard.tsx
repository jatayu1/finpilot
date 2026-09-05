import { AppShell } from '../components/AppShell';
import { FinanceOverview } from '../components/FinanceOverview';

export default function MemberDashboard() {
  return (
    <AppShell title="Overview" eyebrow="Member dashboard">
      <FinanceOverview />
    </AppShell>
  );
}
