import { NavLink, useNavigate } from 'react-router-dom';
import {
  Boxes,
  Building2,
  ChevronsLeft,
  ChevronsRight,
  LayoutDashboard,
  LogOut,
  Pill,
  ReceiptText,
  Settings,
  ShoppingCart,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Logo } from './Logo';
import { useAuth } from '../../features/auth/useAuth';
import { cn } from '../../lib/cn';
import { isAdmin, isSuperAdmin, roleLabel, userDisplayName, userInitials } from '../../lib/permissions';
import type { User } from '../../types';

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  visible: (user: User | null) => boolean;
}

const navItems: NavItem[] = [
  { label: 'Overview', to: '/', icon: LayoutDashboard, end: true, visible: () => true },
  { label: 'Branches', to: '/branches', icon: Building2, visible: isSuperAdmin },
  { label: 'Medicines', to: '/medicines', icon: Pill, visible: () => true },
  { label: 'Inventory', to: '/inventory', icon: Boxes, visible: () => true },
  { label: 'Sales', to: '/sales', icon: ShoppingCart, visible: () => true },
  { label: 'Invoices', to: '/invoices', icon: ReceiptText, visible: () => true },
  { label: 'Users', to: '/users', icon: Users, visible: isAdmin },
  { label: 'Settings', to: '/settings', icon: Settings, visible: () => true },
];

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
}

export function Sidebar({ collapsed, mobileOpen, onCloseMobile, onToggleCollapse }: SidebarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const items = navItems.filter((item) => item.visible(user));

  return (
    <>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={cn(
          'no-print fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          collapsed ? 'lg:w-20' : 'lg:w-64'
        )}
      >
        <div
          className={cn(
            'flex h-16 items-center border-b border-slate-100 px-4',
            collapsed ? 'lg:justify-center lg:px-0' : 'justify-between'
          )}
        >
          <Logo compact={collapsed} className={cn(collapsed && 'lg:justify-center')} />
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-4">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onCloseMobile}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    collapsed && 'lg:justify-center lg:px-0',
                    isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        'h-[18px] w-[18px] shrink-0',
                        isActive ? 'text-emerald-600' : 'text-slate-400 group-hover:text-slate-600'
                      )}
                    />
                    <span className={cn(collapsed && 'lg:hidden')}>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-3">
          <div
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2 py-2',
              collapsed && 'lg:justify-center lg:px-0'
            )}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-700">
              {userInitials(user)}
            </div>
            <div className={cn('min-w-0 flex-1', collapsed && 'lg:hidden')}>
                <p className="truncate text-xs font-semibold text-slate-900">{userDisplayName(user)}</p>
                <p className="truncate text-[11px] text-slate-500">
                  {user ? roleLabel(user.role) : ''}
                </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className={cn(
              'mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600',
              collapsed && 'lg:justify-center lg:px-0'
            )}
            title={collapsed ? 'Log out' : undefined}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" />
            <span className={cn(collapsed && 'lg:hidden')}>Log out</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden items-center justify-center gap-2 border-t border-slate-100 py-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-700 lg:flex"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <ChevronsRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronsLeft className="h-4 w-4" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </aside>
    </>
  );
}
