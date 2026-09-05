import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BriefcaseBusiness, Search, Star } from 'lucide-react';
import { AppShell, PageIntro } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { Pagination } from '../components/Pagination';
import { PortraitImage } from '../components/PortraitImage';
import { StatusBadge } from '../components/StatusBadge';
import { advisorsApi } from '../services';
import type { AdvisorDiscoveryQuery } from '../types';
import { useResource } from '../hooks/useResource';

export default function DiscoverAdvisorsPage() {
  const [params, setParams] = useSearchParams();
  const requestedSort = params.get('sort');
  const query: AdvisorDiscoveryQuery = {
    q: params.get('q') || undefined,
    expertise: params.get('expertise') || undefined,
    openForWork: params.get('openForWork') === 'true' ? true : undefined,
    minRating: params.get('minRating') ? Number(params.get('minRating')) : undefined,
    sort:
      requestedSort === 'rating:asc' || requestedSort === 'newest' ? requestedSort : 'rating:desc',
    page: Number(params.get('page') || 1),
    pageSize: 9,
  };
  const key = params.toString();
  const advisors = useResource(() => advisorsApi.discoverAdvisors(query), [key]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const name of ['q', 'expertise', 'minRating', 'sort']) {
      const value = String(data.get(name) ?? '').trim();
      if (value) next.set(name, value);
    }
    if (data.get('openForWork')) next.set('openForWork', 'true');
    setParams(next);
  }

  return (
    <AppShell title="Discover advisors" eyebrow="Marketplace">
      <PageIntro>
        Browse approved profiles and combine keyword, expertise, availability, rating, and sort
        filters. Hiring always uses a clearly simulated payment.
      </PageIntro>
      <form className="filter-panel" onSubmit={submit} key={key}>
        <input
          className="input"
          name="q"
          defaultValue={query.q}
          maxLength={120}
          placeholder="Search headline or bio"
          aria-label="Search advisors"
        />
        <input
          className="input"
          name="expertise"
          defaultValue={query.expertise}
          maxLength={40}
          placeholder="Expertise tag"
          aria-label="Expertise"
        />
        <select
          className="select"
          name="minRating"
          defaultValue={query.minRating ?? ''}
          aria-label="Minimum rating"
        >
          <option value="">Any rating</option>
          <option value="3">3+ stars</option>
          <option value="4">4+ stars</option>
          <option value="4.5">4.5+ stars</option>
        </select>
        <select className="select" name="sort" defaultValue={query.sort} aria-label="Sort">
          <option value="rating:desc">Top rated</option>
          <option value="rating:asc">Rating: low to high</option>
          <option value="newest">Newest</option>
        </select>
        <label className="checkbox-field">
          <input type="checkbox" name="openForWork" defaultChecked={query.openForWork} /> Open for
          work
        </label>
        <button className="button button-primary">
          <Search size={16} /> Apply
        </button>
      </form>

      <AsyncBoundary
        loading={advisors.loading}
        error={advisors.error}
        onRetry={advisors.reload}
        isEmpty={!advisors.data?.data.length}
        emptyTitle="No advisors match"
        emptyMessage="Try clearing one or more filters."
      >
        <div className="grid grid-3">
          {advisors.data?.data.map((advisor) => (
            <article className="card interactive advisor-card" key={advisor.id}>
              <PortraitImage
                src={advisor.avatarUrl}
                alt={`${advisor.fullName || 'FinPilot advisor'} portrait`}
                fallbackLabel="Advisor photo"
              />
              <div className="stack" style={{ gap: 10 }}>
                <div>
                  <div className="split">
                    <StatusBadge
                      status={advisor.isOpenForWork ? 'ACTIVE' : 'ENDED'}
                      label={advisor.isOpenForWork ? 'Open for work' : 'Unavailable'}
                    />
                    <span className="rating">
                      <Star size={15} fill="currentColor" /> {advisor.ratingAvg}{' '}
                      <small>({advisor.ratingCount})</small>
                    </span>
                  </div>
                  <h3 style={{ margin: '11px 0 4px' }}>{advisor.fullName || 'FinPilot advisor'}</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    {advisor.headline || 'Financial accountability advisor'}
                  </p>
                </div>
                <div className="tag-list">
                  {advisor.expertiseTags.slice(0, 3).map((tag) => (
                    <span className="tag" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
                <Link
                  className="button button-secondary button-small"
                  to={`/advisors/${advisor.userId}`}
                >
                  <BriefcaseBusiness size={15} /> View profile
                </Link>
              </div>
            </article>
          ))}
        </div>
        <Pagination
          page={advisors.data?.page ?? 1}
          pageSize={advisors.data?.pageSize ?? 9}
          total={advisors.data?.total ?? 0}
          onPageChange={(page) => {
            const next = new URLSearchParams(params);
            next.set('page', String(page));
            setParams(next);
          }}
        />
      </AsyncBoundary>
    </AppShell>
  );
}
