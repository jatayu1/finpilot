import { useMemo, useState } from 'react';
import { Check, ListChecks, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { ProgressBar } from '../components/ProgressBar';
import { StatusBadge } from '../components/StatusBadge';
import { getApiErrorMessage, recommendationsApi } from '../services';
import type { Recommendation, RecommendationStatus } from '../types';
import { useResource } from '../hooks/useResource';

const groups: Array<{
  status: RecommendationStatus;
  title: string;
  description: string;
}> = [
  { status: 'OPEN', title: 'Open', description: 'Ready for your response' },
  { status: 'COMPLETED', title: 'Completed', description: 'Finished action items' },
  { status: 'DISMISSED', title: 'Dismissed', description: 'Items you chose not to follow' },
];

export function ActionItemsPanel() {
  const actions = useResource(
    () => recommendationsApi.listRecommendations({ direction: 'RECEIVED' }),
    [],
  );
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const rows = useMemo(() => actions.data?.data ?? [], [actions.data]);
  const completedCount = rows.filter((item) => item.status === 'COMPLETED').length;

  async function update(item: Recommendation, status: 'COMPLETED' | 'DISMISSED') {
    setUpdatingId(item.id);
    try {
      await recommendationsApi.updateRecommendationStatus(item.id, { status });
      toast.success(status === 'COMPLETED' ? 'Action item completed.' : 'Action item dismissed.');
      await actions.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <section className="section">
      <SectionHeader
        title="Action items"
        description="Received recommendations are grouped by status; both sides see each update."
      />
      <AsyncBoundary
        loading={actions.loading}
        error={actions.error}
        onRetry={actions.reload}
        isEmpty={!rows.length}
        emptyTitle="No action items yet"
        emptyMessage="An advisor can add recommendations during an active engagement."
      >
        <div className="stack">
          <div className="card" style={{ boxShadow: 'none' }}>
            <ProgressBar
              percent={rows.length ? (completedCount / rows.length) * 100 : 0}
              label={`${completedCount} of ${rows.length} action items completed`}
              tone="success"
            />
          </div>
          {groups.map((group) => {
            const groupRows = rows.filter((item) => item.status === group.status);
            return (
              <section
                className="stack"
                key={group.status}
                aria-labelledby={`actions-${group.status}`}
              >
                <div className="split">
                  <div>
                    <h3 id={`actions-${group.status}`} style={{ margin: 0 }}>
                      {group.title}
                    </h3>
                    <small className="muted">{group.description}</small>
                  </div>
                  <StatusBadge status={group.status} label={`${groupRows.length} items`} />
                </div>
                {groupRows.length ? (
                  <div className="grid grid-2">
                    {groupRows.map((item) => (
                      <article className="card" key={item.id}>
                        <div className="split">
                          <span className="row-icon">
                            <ListChecks size={18} />
                          </span>
                          <StatusBadge status={item.status} />
                        </div>
                        <h3 style={{ margin: '15px 0 5px' }}>{item.title}</h3>
                        <p className="muted">{item.body}</p>
                        <span className="tag">{item.topic.toLowerCase()}</span>
                        {item.status === 'OPEN' && (
                          <div className="cluster" style={{ marginTop: 17 }}>
                            <button
                              className="button button-primary button-small"
                              disabled={updatingId === item.id}
                              onClick={() => void update(item, 'COMPLETED')}
                            >
                              <Check size={14} /> Complete
                            </button>
                            <button
                              className="button button-secondary button-small"
                              disabled={updatingId === item.id}
                              onClick={() => void update(item, 'DISMISSED')}
                            >
                              <X size={14} /> Dismiss
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="card" style={{ boxShadow: 'none' }}>
                    <small className="muted">No {group.title.toLowerCase()} action items.</small>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </AsyncBoundary>
    </section>
  );
}

export default ActionItemsPanel;
