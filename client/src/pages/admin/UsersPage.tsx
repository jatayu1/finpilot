import { useState } from 'react';
import type { FormEvent } from 'react';
import { Search, ShieldOff, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { Pagination } from '../../components/Pagination';
import { StaticArtwork } from '../../components/StaticArtwork';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { adminApi, getApiErrorMessage } from '../../services';
import type { UserRole, UserStatus } from '../../types';
import { useResource } from '../../hooks/useResource';
import communityManagementArt from '../../assets/images/community-management.svg';

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const [query, setQuery] = useState({
    q: '',
    role: '' as UserRole | '',
    status: '' as UserStatus | '',
    page: 1,
  });
  const key = JSON.stringify(query);
  const users = useResource(
    () =>
      adminApi.listUsers({
        q: query.q || undefined,
        role: query.role || undefined,
        status: query.status || undefined,
        page: query.page,
        pageSize: 20,
      }),
    [key],
  );
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setQuery({
      q: String(data.get('q') ?? ''),
      role: String(data.get('role') ?? '') as UserRole | '',
      status: String(data.get('status') ?? '') as UserStatus | '',
      page: 1,
    });
  }
  async function toggle(id: string, status: UserStatus) {
    try {
      await adminApi.setUserStatus(id, status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE');
      toast.success(status === 'ACTIVE' ? 'User suspended.' : 'User reactivated.');
      await users.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  }
  return (
    <AppShell title="User management" eyebrow="Platform operations">
      <PageIntro>
        Search account identity and status only. This endpoint never returns wallets, transactions,
        budgets, goals, or other raw finance data.
      </PageIntro>
      <form className="filter-panel" onSubmit={search}>
        <input
          className="input"
          name="q"
          defaultValue={query.q}
          maxLength={120}
          placeholder="Name or email"
        />
        <select className="select" name="role" defaultValue={query.role}>
          <option value="">All roles</option>
          <option value="MEMBER">Member</option>
          <option value="ADVISOR">Advisor</option>
          <option value="ADMIN">Admin</option>
        </select>
        <select className="select" name="status" defaultValue={query.status}>
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <button className="button button-primary">
          <Search size={16} /> Search
        </button>
      </form>
      <AsyncBoundary
        loading={users.loading}
        error={users.error}
        onRetry={users.reload}
        isEmpty={!users.data?.data.length}
        emptyTitle="No users match"
        emptyMessage="Change the filters and try again."
      >
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.data?.data.map((user) => {
                const isCurrentAccount = user.id === currentUser?.id;
                return (
                  <tr key={user.id}>
                    <td>
                      <span className="cluster">
                        <span className="avatar">{user.fullName.slice(0, 1).toUpperCase()}</span>
                        <span>
                          <strong style={{ display: 'block' }}>{user.fullName}</strong>
                          <small className="muted">{user.email}</small>
                        </span>
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={user.role} tone="info" />
                    </td>
                    <td>
                      <StatusBadge status={user.status} />
                    </td>
                    <td>{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</td>
                    <td>
                      <button
                        className={`button button-small ${user.status === 'ACTIVE' ? 'button-danger' : 'button-secondary'}`}
                        disabled={isCurrentAccount && user.status === 'ACTIVE'}
                        title={
                          isCurrentAccount ? 'You cannot suspend your own account.' : undefined
                        }
                        onClick={() => void toggle(user.id, user.status)}
                      >
                        {isCurrentAccount && user.status === 'ACTIVE' ? (
                          'Current account'
                        ) : user.status === 'ACTIVE' ? (
                          <>
                            <ShieldOff size={15} /> Suspend
                          </>
                        ) : (
                          <>
                            <ShieldCheck size={15} /> Reactivate
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          page={users.data?.page ?? 1}
          pageSize={users.data?.pageSize ?? 20}
          total={users.data?.total ?? 0}
          onPageChange={(page) => setQuery((old) => ({ ...old, page }))}
        />
        <StaticArtwork
          src={communityManagementArt}
          variant="banner"
          style={{ marginTop: 18, maxHeight: 180 }}
        />
      </AsyncBoundary>
    </AppShell>
  );
}
