import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BadgeIndianRupee,
  Bell,
  BanknoteArrowDown,
  BriefcaseBusiness,
  CalendarClock,
  ChartNoAxesCombined,
  ChartPie,
  ChevronRight,
  CircleUserRound,
  ClipboardCheck,
  Compass,
  CreditCard,
  Flag,
  Handshake,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  PiggyBank,
  ReceiptText,
  Settings,
  ShieldCheck,
  Tags,
  Target,
  UserRoundCog,
  UsersRound,
  WalletCards,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth, type Role } from '../context/AuthContext';
import { resolveMediaUrl } from '../services/mediaUrl';
import { NotificationBell } from './NotificationBell';

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: Role[];
  end?: boolean;
};

function AccountAvatarContent({
  src,
  fullName,
}: {
  src?: string | null;
  fullName?: string | null;
}) {
  const resolvedSrc = resolveMediaUrl(src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (resolvedSrc && failedSrc !== resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt=""
        loading="eager"
        decoding="async"
        onError={() => setFailedSrc(resolvedSrc)}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          borderRadius: 'inherit',
          objectFit: 'cover',
        }}
      />
    );
  }

  return <span aria-hidden="true">{fullName?.slice(0, 1).toUpperCase() ?? 'F'}</span>;
}

const ownFinance: NavItem[] = [
  { to: '/member', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/accounts', label: 'Accounts', icon: WalletCards },
  { to: '/credit', label: 'Credit', icon: CreditCard },
  { to: '/portfolio', label: 'Portfolio', icon: ChartPie },
  { to: '/transactions', label: 'Transactions', icon: ReceiptText },
  { to: '/monthly-plan', label: 'Monthly plan', icon: CalendarClock },
  { to: '/budgets', label: 'Budgets', icon: PiggyBank },
  { to: '/goals', label: 'Goals', icon: Target },
];

const marketplace: NavItem[] = [
  { to: '/advisors', label: 'Discover advisors', icon: Compass },
  { to: '/engagements', label: 'My engagements', icon: Handshake },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/become-advisor', label: 'Become an advisor', icon: BriefcaseBusiness, roles: ['MEMBER'] },
];

const advisorArea: NavItem[] = [
  { to: '/advisor', label: 'Advisor home', icon: BriefcaseBusiness, roles: ['ADVISOR'], end: true },
  { to: '/advisor/profile', label: 'Public profile', icon: CircleUserRound, roles: ['ADVISOR'] },
  { to: '/advisor/services', label: 'Services', icon: BadgeIndianRupee, roles: ['ADVISOR'] },
  { to: '/advisor/requests', label: 'Hire requests', icon: ClipboardCheck, roles: ['ADVISOR'] },
  { to: '/advisor/clients', label: 'Clients', icon: UsersRound, roles: ['ADVISOR'] },
];

const adminArea: NavItem[] = [
  { to: '/admin', label: 'Admin home', icon: ShieldCheck, roles: ['ADMIN'], end: true },
  { to: '/admin/applications', label: 'Applications', icon: ClipboardCheck, roles: ['ADMIN'] },
  { to: '/admin/moderation', label: 'Moderation', icon: Flag, roles: ['ADMIN'] },
  { to: '/admin/users', label: 'Users', icon: UserRoundCog, roles: ['ADMIN'] },
  { to: '/admin/categories', label: 'System categories', icon: Tags, roles: ['ADMIN'] },
  { to: '/admin/insights', label: 'Insights', icon: ChartNoAxesCombined, roles: ['ADMIN'] },
];

const accountArea: NavItem[] = [
  { to: '/notifications', label: 'Notifications', icon: Bell, end: true },
  { to: '/profile', label: 'Profile', icon: CircleUserRound, end: true },
  { to: '/settings', label: 'Settings', icon: Settings, end: true },
];

function NavSection({
  title,
  items,
  role,
  close,
}: {
  title: string;
  items: NavItem[];
  role: Role;
  close: () => void;
}) {
  const visible = items.filter((item) => !item.roles || item.roles.includes(role));
  if (!visible.length) return null;
  return (
    <section className="nav-section" aria-label={title}>
      <p className="nav-section-label">{title}</p>
      {visible.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={close}
          className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
        >
          <Icon size={18} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </section>
  );
}

export function AppShell({
  children,
  title,
  eyebrow,
  actions,
}: {
  children: ReactNode;
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
}) {
  const { user, role, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const currentRole = role ?? 'MEMBER';
  const overviewPath =
    currentRole === 'ADMIN' ? '/admin' : currentRole === 'ADVISOR' ? '/advisor' : '/member';
  const ownFinanceForRole = ownFinance.map((item) =>
    item.label === 'Overview' ? { ...item, to: overviewPath } : item,
  );
  const close = () => setMenuOpen(false);

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="mobile-header">
        <button
          className="icon-button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation"
        >
          <Menu size={22} />
        </button>
        <NavLink to="/" className="brand-mark" aria-label="FinPilot home">
          <span className="brand-icon">
            <Landmark size={19} />
          </span>
          Fin<span>Pilot</span>
        </NavLink>
        <div className="cluster">
          <NotificationBell mobile />
          <NavLink to="/profile" className="avatar avatar-small" aria-label="Open profile">
            <AccountAvatarContent src={user?.avatarUrl} fullName={user?.fullName} />
          </NavLink>
        </div>
      </header>

      {menuOpen && <button className="nav-scrim" onClick={close} aria-label="Close navigation" />}
      <aside className={`sidebar${menuOpen ? ' open' : ''}`}>
        <div className="sidebar-top">
          <NavLink to="/" className="brand-mark" onClick={close}>
            <span className="brand-icon">
              <Landmark size={20} />
            </span>
            Fin<span>Pilot</span>
          </NavLink>
          <button
            className="icon-button sidebar-close"
            onClick={close}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav" key={location.pathname}>
          <NavSection title="My money" items={ownFinanceForRole} role={currentRole} close={close} />
          <NavSection title="Marketplace" items={marketplace} role={currentRole} close={close} />
          <NavSection title="Provider" items={advisorArea} role={currentRole} close={close} />
          <NavSection title="Platform" items={adminArea} role={currentRole} close={close} />
          <NavSection title="Account" items={accountArea} role={currentRole} close={close} />
        </nav>

        <div className="sidebar-account">
          <NavLink to="/profile" className="account-summary" onClick={close}>
            <span className="avatar">
              <AccountAvatarContent src={user?.avatarUrl} fullName={user?.fullName} />
            </span>
            <span className="account-copy">
              <strong>{user?.fullName ?? 'FinPilot user'}</strong>
              <small>{currentRole.toLowerCase()}</small>
            </span>
            <ChevronRight size={17} aria-hidden="true" />
          </NavLink>
          <button className="nav-link logout-link" onClick={logout}>
            <LogOut size={18} /> Log out
          </button>
        </div>
      </aside>

      <div className="shell-content">
        <header className="page-header">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h1>{title}</h1>
          </div>
          <div className={`page-actions${actions ? '' : ' page-actions--notifications-only'}`}>
            {actions}
            <NotificationBell />
          </div>
        </header>
        <main id="main-content" className="page-content">
          {children}
        </main>
        <footer className="app-footer">
          <span>FinPilot v1.1</span>
          <span>Personal finance + advisor marketplace</span>
        </footer>
      </div>
    </div>
  );
}

export function PageIntro({ children }: { children: ReactNode }) {
  return <p className="page-intro">{children}</p>;
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-header">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyArt({
  label,
  icon: Icon = BanknoteArrowDown,
}: {
  label: string;
  icon?: typeof BanknoteArrowDown;
}) {
  return (
    <div
      className="image-placeholder empty-art"
      role="img"
      aria-label={`${label} illustration placeholder`}
    >
      <Icon size={34} />
      <span>{label}</span>
      <small>Illustration space</small>
    </div>
  );
}
