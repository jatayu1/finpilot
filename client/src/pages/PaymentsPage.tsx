import { useMemo } from 'react';
import { CreditCard, ShieldCheck } from 'lucide-react';
import { AppShell, PageIntro } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { Money } from '../components/Money';
import { SimulatedPaymentBadge } from '../components/SimulatedPaymentBadge';
import { StaticArtwork } from '../components/StaticArtwork';
import { StatusBadge } from '../components/StatusBadge';
import secureCheckoutArt from '../assets/images/secure-checkout.svg';
import { paymentsApi } from '../services';
import type { Payment } from '../types';
import { useResource } from '../hooks/useResource';

function paymentPerspective(payments: Payment[]) {
  const perspectives = new Set(payments.map((payment) => payment.perspective));
  if (perspectives.has('BOTH') || (perspectives.has('PAID') && perspectives.has('RECEIVED')))
    return 'Paid as member and received as advisor';
  return perspectives.has('PAID') ? 'Paid as member' : 'Received as advisor';
}

export default function PaymentsPage() {
  const payments = useResource(() => paymentsApi.listPayments(), []);
  const paymentGroups = useMemo(() => {
    const groups = new Map<string, Payment[]>();
    for (const payment of payments.data?.data ?? []) {
      const rows = groups.get(payment.engagementId) ?? [];
      rows.push(payment);
      groups.set(payment.engagementId, rows);
    }
    return Array.from(groups.entries())
      .map(([engagementId, rows]) => ({ engagementId, rows }))
      .sort(
        (left, right) =>
          new Date(right.rows[0].createdAt).getTime() - new Date(left.rows[0].createdAt).getTime(),
      );
  }, [payments.data]);
  return (
    <AppShell title="Payments" eyebrow="Marketplace" actions={<SimulatedPaymentBadge />}>
      <PageIntro>
        This page is an audit trail for the college demo. Every status and label explicitly says
        simulation; FinPilot does not move real money.
      </PageIntro>
      <div className="simulated-note" style={{ marginBottom: 20 }}>
        <ShieldCheck size={22} />
        <div>
          <strong>100% simulated</strong>
          <br />
          <small>
            No payment credentials, payouts, KYC, recurring auto-charge, or gateway integration
            exists in v1.
          </small>
        </div>
      </div>
      <AsyncBoundary
        loading={payments.loading}
        error={payments.error}
        onRetry={payments.reload}
        isEmpty={!payments.data?.data.length}
        emptyTitle="No simulated payments"
        emptyMessage="A payment record appears when an advisor hire request is created."
      >
        <div className="stack">
          {paymentGroups.map((group) => (
            <section className="card" key={group.engagementId}>
              <div className="split" style={{ marginBottom: 14 }}>
                <div>
                  <small className="muted">Engagement</small>
                  <h3 style={{ margin: '3px 0 0' }}>
                    <code>{group.engagementId.slice(0, 8)}</code>
                  </h3>
                </div>
                <span className="badge badge-info">{paymentPerspective(group.rows)}</span>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Payment</th>
                      <th>Perspective</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Amount</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.rows.map((payment) => (
                      <tr key={payment.id}>
                        <td>
                          <span className="cluster">
                            <span className="row-icon">
                              <CreditCard size={17} />
                            </span>
                            <code>{payment.id.slice(0, 8)}</code>
                          </span>
                        </td>
                        <td>
                          {payment.perspective === 'BOTH'
                            ? 'Both sides'
                            : payment.perspective === 'PAID'
                              ? 'Paid as member'
                              : 'Received as advisor'}
                        </td>
                        <td>{payment.type.replace('_', ' ').toLowerCase()}</td>
                        <td>
                          <StatusBadge status={payment.status} />
                        </td>
                        <td>
                          <strong>
                            <Money amount={payment.amount} currency="INR" />
                          </strong>
                        </td>
                        <td>
                          {new Date(payment.paidAt ?? payment.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
        <StaticArtwork src={secureCheckoutArt} variant="banner" style={{ marginTop: 18 }} />
      </AsyncBoundary>
    </AppShell>
  );
}
