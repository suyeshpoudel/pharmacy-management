import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Menu, Settings, LogOut, UserRound } from 'lucide-react';
import { useAuth } from '../../features/auth/useAuth';
import { cn } from '../../lib/cn';
import { roleLabel, userDisplayName, userInitials } from '../../lib/permissions';

const titles: Array<{ prefix: string; title: string; exact?: boolean }> = [
  { prefix: '/branches', title: 'Branches' },
  { prefix: '/medicines', title: 'Medicines' },
  { prefix: '/inventory', title: 'Inventory' },
  { prefix: '/sales', title: 'Sales & Billing' },
  { prefix: '/invoices', title: 'Invoices' },
  { prefix: '/users', title: 'Users' },
  { prefix: '/settings', title: 'Settings' },
  { prefix: '/profile', title: 'Profile' },
  { prefix: '/overview', title: 'Overview', exact: true },
];

function resolveTitle(pathname: string): string {
  if (pathname.startsWith('/invoices/')) return 'Invoice Details';
  const match = titles.find((item) =>
    item.exact ? pathname === item.prefix : pathname.startsWith(item.prefix)
  );
  return match?.title ?? 'PharmacyOS';
}

interface TopbarProps {
  onOpenMobile: () => void;
  mobileOpen: boolean;
  mobileTriggerRef: RefObject<HTMLButtonElement | null>;
}

export function Topbar({ onOpenMobile, mobileOpen, mobileTriggerRef }: TopbarProps) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        accountTriggerRef.current?.focus();
      }
    };
    const handleOutside = (event: PointerEvent | FocusEvent) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target) && !accountTriggerRef.current?.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('focusin', handleOutside);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('focusin', handleOutside);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          ref={mobileTriggerRef}
          onClick={onOpenMobile}
          aria-expanded={mobileOpen}
          aria-controls="primary-navigation"
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">{resolveTitle(location.pathname)}</p>
          <p className="hidden text-[11px] text-slate-500 sm:block">PharmacyOS workspace</p>
        </div>
      </div>

      <div className="relative flex items-center gap-2">
        {user?.branches && user.branches.length > 0 ? (
          <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 md:inline-flex">
            {user.branches.length === 1 ? user.branches[0].name : `${user.branches.length} branches`}
          </span>
        ) : null}

        <button
          type="button"
          ref={accountTriggerRef}
          onClick={() => setMenuOpen((open) => !open)}
          className="flex items-center gap-2 rounded-lg border border-transparent px-1.5 py-1.5 transition-colors hover:border-slate-200 hover:bg-slate-50"
          aria-label="Account options"
          aria-expanded={menuOpen}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-700">
            {userInitials(user)}
          </span>
          <span className="hidden text-left sm:block">
            <span className="block max-w-[140px] truncate text-xs font-semibold text-slate-900">
              {userDisplayName(user)}
            </span>
            <span className="block text-[11px] text-slate-500">{user ? roleLabel(user.role) : ''}</span>
          </span>
          <ChevronDown className={cn('h-4 w-4 text-slate-400 transition-transform', menuOpen && 'rotate-180')} />
        </button>

        {menuOpen ? (
            <div
              ref={accountMenuRef}
              className="absolute right-0 top-12 z-20 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
              aria-label="Account options"
            >
              <div className="border-b border-slate-100 px-3 py-2.5">
                <p className="truncate text-xs font-semibold text-slate-900">{userDisplayName(user)}</p>
                <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
              </div>
              <Link to="/profile" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900">
                <UserRound className="h-4 w-4 text-slate-400" />
                My profile
              </Link>
              <Link
                to="/settings"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <Settings className="h-4 w-4 text-slate-400" />
                Settings
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="h-4 w-4" />
                Log out
              </button>
            </div>
        ) : null}
      </div>
    </header>
  );
}
