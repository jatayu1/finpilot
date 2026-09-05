import { Link } from 'react-router-dom';
import { Eye, UsersRound } from 'lucide-react';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { PortraitImage } from '../../components/PortraitImage';
import { StaticArtwork } from '../../components/StaticArtwork';
import { StatusBadge } from '../../components/StatusBadge';
import { advisorMembersApi } from '../../services';
import { useResource } from '../../hooks/useResource';
import clientCollaborationArt from '../../assets/images/client-collaboration.svg';

export default function AdvisorClientsPage() {
  const clients = useResource(() => advisorMembersApi.listAdvisorClients(), []);
  return (
    <AppShell title="Active clients" eyebrow="Provider area">
      <PageIntro>
        Only members connected to you by an ACTIVE engagement appear here. Every finance screen
        beyond this point is read-only.
      </PageIntro>
      <AsyncBoundary
        loading={clients.loading}
        error={clients.error}
        onRetry={clients.reload}
        isEmpty={!clients.data?.data.length}
        emptyTitle="No active clients"
        emptyMessage="Accept a hire request to begin a consent-scoped client relationship."
      >
        <div className="grid grid-3">
          {clients.data?.data.map((client) => (
            <article className="card interactive" key={client.engagementId}>
              <div className="advisor-card">
                <PortraitImage
                  src={client.member.avatarUrl}
                  alt={`${client.member.fullName}'s profile`}
                  fallbackLabel="Client portrait"
                />
                <div>
                  <div className="split">
                    <StatusBadge status="ACTIVE" />
                    <span className="row-icon">
                      <UsersRound size={16} />
                    </span>
                  </div>
                  <h3 style={{ margin: '12px 0 3px' }}>{client.member.fullName}</h3>
                  <p className="muted">{client.service.title}</p>
                </div>
              </div>
              <hr className="divider" />
              <Link
                className="button button-primary"
                to={`/advisor/clients/${client.member.id}?engagementId=${client.engagementId}&currency=${encodeURIComponent(client.member.baseCurrency)}`}
              >
                <Eye size={16} /> Open read-only view
              </Link>
            </article>
          ))}
          <StaticArtwork src={clientCollaborationArt} variant="landscape" />
        </div>
      </AsyncBoundary>
    </AppShell>
  );
}
