import type { HTMLAttributes } from 'react';

export function SimulatedPaymentBadge(props: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      {...props}
      title="No real money is charged or transferred"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 10px',
        borderRadius: 999,
        background: '#fff7e6',
        color: '#9a6700',
        border: '1px solid #f5d68a',
        fontSize: 12,
        fontWeight: 700,
        ...props.style,
      }}
    >
      <span aria-hidden="true">◇</span>
      Simulated payment — no real money
    </span>
  );
}

export default SimulatedPaymentBadge;
