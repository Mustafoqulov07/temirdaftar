import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from '../components/ThemeToggle';
import {
  HomeIcon,
  UsersIcon,
  UserCircleIcon,
  ArrowLeftStartOnRectangleIcon,
} from '@heroicons/react/24/outline';

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, store, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const isActive = (path: string) => {
    if (path === '/dashboard') return location.pathname === '/dashboard';
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  const navItems = [
    { name: 'Dashboard', path: '/dashboard', icon: HomeIcon },
    { name: 'Mijozlar', path: '/dashboard/customers', icon: UsersIcon },
    { name: 'Profil', path: '/dashboard/profile', icon: UserCircleIcon },
  ];

  const initials = (user?.fullName || 'F')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-950 text-gray-900 dark:text-slate-100 flex flex-col pb-20 md:pb-0 transition-colors">
      {/* Desktop Header */}
      <header className="hidden md:block bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-b border-gray-200 dark:border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-8 min-w-0">
            <Link to="/dashboard" className="flex items-center gap-2.5 shrink-0 group">
              <span className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center text-sm font-black shadow-lg shadow-indigo-500/25 group-hover:scale-105 transition-transform">
                T
              </span>
              <span className="text-lg font-black text-gray-900 dark:text-white tracking-tight">
                Temir <span className="text-indigo-600 dark:text-indigo-400">Daftar</span>
              </span>
            </Link>
            <nav className="flex items-center gap-1">
              {navItems.map((item) => {
                const active = isActive(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-500/30'
                        : 'text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 hover:text-gray-900 dark:hover:text-slate-100 border border-transparent'
                    }`}
                  >
                    {item.name}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-slate-300 bg-gray-100 dark:bg-slate-800 px-3 py-1.5 rounded-full max-w-[200px] truncate">
              🏬 {store?.name || 'Doʻkon'}
            </span>
            <ThemeToggle className="text-gray-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg" />
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-gray-200 dark:border-slate-800">
              <span className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 flex items-center justify-center text-xs font-black">
                {initials}
              </span>
              <span className="text-xs font-semibold text-gray-700 dark:text-slate-300 max-w-[120px] truncate">
                {user?.fullName}
              </span>
            </div>
            <button
              onClick={handleLogout}
              className="text-gray-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition-all duration-200"
              title="Chiqish"
              aria-label="Chiqish"
            >
              <ArrowLeftStartOnRectangleIcon className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Header */}
      <header className="md:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-gray-100 dark:border-slate-800 sticky top-0 z-30 px-4 py-3 flex items-center justify-between">
        <Link to="/dashboard" className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center text-xs font-black">
            T
          </span>
          <span className="text-base font-black text-gray-900 dark:text-white tracking-tight">Temir Daftar</span>
        </Link>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-gray-600 dark:text-slate-300 bg-gray-100 dark:bg-slate-800 px-2.5 py-1 rounded-full truncate max-w-[120px]">
            {store?.name}
          </span>
          <ThemeToggle className="text-gray-500 dark:text-slate-400 rounded-lg" />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-gray-200 dark:border-slate-800 z-30 flex justify-around items-center px-2 pb-safe"
        style={{ height: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-[10px] font-semibold transition-all duration-200 ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300'
              }`}
            >
              <span
                className={`flex items-center justify-center w-9 h-7 rounded-xl mb-0.5 transition-colors ${
                  active ? 'bg-indigo-50 dark:bg-indigo-500/20' : ''
                }`}
              >
                <Icon className="w-5 h-5" />
              </span>
              {item.name}
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
