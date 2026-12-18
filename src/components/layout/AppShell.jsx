import { useState } from 'react';
import {
  ArrowDownUp,
  Bell,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCheck,
  ChevronDown,
  CircleHelp,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Target,
  Users,
  WalletCards,
  FileText,
} from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../app/ThemeProvider';
import {
  Dropdown,
  Drawer,
  IconButton,
} from '../ui';

const primaryNavigation = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Habits', to: '/habits', icon: Target },
  { label: 'Expenses', to: '/expenses', icon: WalletCards },
];
const todayNavigation = { label: 'Today', to: '/today', icon: CheckCheck };
const mobileNavigation = [
  todayNavigation,
  ...primaryNavigation.slice(0, 2),
  primaryNavigation[2],
];
const secondaryNavigation = [
  { label: 'Calendar', to: '/calendar', icon: CalendarDays },
  { label: 'Accounts & goals', to: '/finance-tools', icon: WalletCards },
  { label: 'People', to: '/people', icon: Users },
  { label: 'Reports', to: '/reports', icon: FileText },
  { label: 'Data & settings', to: '/settings', icon: Settings },
];

export function AppShell({ children }) {
  const { user, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [showMobileMore, setShowMobileMore] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [signOutError, setSignOutError] = useState('');
  const displayName = user?.displayName || user?.email || 'myorbit user';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  function cycleTheme() {
    setTheme(theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system');
  }

  function handleSearch(event) {
    event.preventDefault();
    const query = searchValue.trim();
    if (!query) return;
    navigate(`/expenses?tab=transactions&search=${encodeURIComponent(query)}`);
    setSearchValue('');
    setShowSearch(false);
  }

  async function handleSignOut() {
    setSignOutError('');
    try {
      await signOut();
    } catch (error) {
      setSignOutError(`Could not sign out: ${error.message}`);
    }
  }

  return (
    <div className="app-shell">
      <aside aria-label="Main navigation" className="sidebar">
        <NavLink aria-label="myorbit home" className="brand" to="/today">
          <span className="brand__mark"><Sparkles size={18} /></span>
          <span>
            <strong>myorbit</strong>
            <small>A better you, every day</small>
          </span>
        </NavLink>

        <nav className="sidebar__nav">
          <NavLink
            className={({ isActive }) => `nav-link nav-link--today${isActive ? ' is-active' : ''}`}
            to="/today"
          >
            <CheckCheck size={17} strokeWidth={1.8} />
            <span>Today</span>
          </NavLink>
          <p className="sidebar__label">Workspace</p>
          {primaryNavigation.map(({ label, to, icon: Icon }) => (
            <NavLink
              className={({ isActive }) =>
                `nav-link${isActive ? ' is-active' : ''}`
              }
              key={to}
              to={to}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
          <p className="sidebar__label sidebar__label--tools">More</p>
          {secondaryNavigation.map(({ label, to, icon: Icon }) => (
            <NavLink className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`} key={to} to={to}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar__profile">
          <span aria-hidden="true" className="avatar">{initials || 'U'}</span>
          <span className="sidebar__profile-copy">
            <strong>{displayName}</strong>
            <small>{user?.email}</small>
          </span>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="brand__mark"><Sparkles size={16} /></span>
            <strong>myorbit</strong>
          </div>
          <div className="topbar__actions">
            {showSearch && (
              <form className="topbar-search" onSubmit={handleSearch} role="search">
                <Search aria-hidden="true" size={16} />
                <input
                  aria-label="Search transactions"
                  autoFocus
                  onChange={(event) => setSearchValue(event.target.value)}
                  placeholder="Search transactions"
                  type="search"
                  value={searchValue}
                />
                <button aria-label="Submit transaction search" disabled={!searchValue.trim()} type="submit">Search</button>
              </form>
            )}
            <IconButton
              aria-expanded={showSearch}
              label={showSearch ? 'Close search' : 'Search transactions'}
              onClick={() => setShowSearch((visible) => !visible)}
            >
              <Search size={18} />
            </IconButton>
            <NavLink
              aria-label="Open calendar and upcoming items"
              className="topbar-calendar-link"
              title="Calendar and upcoming items"
              to="/calendar"
            >
              <Bell size={18} />
            </NavLink>
            <Dropdown
              align="right"
              label={<><Plus size={16} /> <span>Add</span> <ChevronDown size={14} /></>}
            >
              <NavLink className="dropdown__item" role="menuitem" to="/habits?new=habit">
                <Target size={16} /> Add a habit
              </NavLink>
              <NavLink className="dropdown__item" role="menuitem" to="/expenses?new=expense">
                <ArrowDownUp size={16} /> Add an expense
              </NavLink>
              <NavLink className="dropdown__item" role="menuitem" to="/expenses?new=income">
                <WalletCards size={16} /> Add income
              </NavLink>
              <NavLink className="dropdown__item" role="menuitem" to="/expenses?new=budget">
                <ChartNoAxesCombined size={16} /> Set a budget
              </NavLink>
            </Dropdown>
            <div className="dropdown">
              <IconButton
                label={`Change theme (current: ${theme})`}
                onClick={cycleTheme}
              >
                {theme === 'dark' ? <Moon size={18} /> : <Sun size={18} />}
              </IconButton>
            </div>
            <Dropdown align="right" label={<><span className="avatar avatar--small">{initials || 'U'}</span><ChevronDown size={13} /></>}>
              <div className="dropdown__profile">
                <strong>{displayName}</strong>
                <small>{user?.email}</small>
              </div>
              <button className="dropdown__item" onClick={cycleTheme} role="menuitem" type="button">
                {theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
                Appearance: {theme}
              </button>
              <button className="dropdown__item" onClick={handleSignOut} role="menuitem" type="button">
                <LogOut size={16} /> Sign out
              </button>
            </Dropdown>
          </div>
        </header>

        {signOutError && <p className="inline-error" role="alert">{signOutError}</p>}
        <div className="page-content">{children}</div>
        <footer className="app-footer">
          <span><CircleHelp size={14} /> Your personal space, built around your life.</span>
          <span>Asia/Kolkata · INR</span>
        </footer>
      </main>
      <nav aria-label="Mobile navigation" className="mobile-nav">
        {mobileNavigation.map(({ label, to, icon: Icon }) => (
          <NavLink
            className={({ isActive }) =>
              `mobile-nav__link${isActive ? ' is-active' : ''}`
            }
            key={to}
            to={to}
          >
            <Icon size={19} />
            <span>{label}</span>
          </NavLink>
        ))}
        <button aria-expanded={showMobileMore} className="mobile-nav__link" onClick={() => setShowMobileMore(true)} type="button">
          <MoreHorizontal size={19} />
          <span>More</span>
        </button>
      </nav>
      <Drawer onClose={() => setShowMobileMore(false)} open={showMobileMore} title="More pages">
        <nav aria-label="Additional mobile navigation" className="mobile-more-nav">
          {secondaryNavigation.map(({ label, to, icon: Icon }) => (
            <NavLink className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`} key={to} onClick={() => setShowMobileMore(false)} to={to}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </Drawer>
    </div>
  );
}
