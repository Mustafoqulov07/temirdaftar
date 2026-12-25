import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  UserCircleIcon,
  ShieldCheckIcon,
  CheckIcon,
  ArrowLeftStartOnRectangleIcon,
} from '@heroicons/react/24/outline';
import { useNavigate } from 'react-router-dom';

export const AdminProfile: React.FC = () => {
  const { user, login, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [telegramId, setTelegramId] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get('/auth/profile');
        const data = res.data;
        setFullName(data.user?.fullName || '');
        setPhoneNumber(data.user?.phoneNumber || '');
        setTelegramId(data.user?.telegramId || '');
      } catch {
        setFullName(user?.fullName || '');
        setPhoneNumber(user?.phoneNumber || '');
        setTelegramId(user?.telegramId || '');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [user]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '');
    const local = digits.startsWith('998') ? digits.slice(3) : digits;
    setPhoneNumber('+998' + local.slice(0, 9));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\+998\d{9}$/.test(phoneNumber)) {
      showToast('Telefon raqam +998XXXXXXXXX formatida boʻlishi kerak', 'warning');
      return;
    }
    if (password && (password.length < 6 || password.length > 20)) {
      showToast('Parol uzunligi 6 dan 20 gacha boʻlishi kerak', 'warning');
      return;
    }

    try {
      setSaving(true);
      const res = await api.patch('/auth/profile', {
        fullName: fullName.trim(),
        phoneNumber,
        telegramId: telegramId.trim() || undefined,
        password: password || undefined,
      });
      const { token, user: updatedUser, store: updatedStore } = res.data;
      if (token) login(token, updatedUser, updatedStore || null);
      setPassword('');
      showToast('Admin profili saqlandi', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Profilni saqlashda xatolik', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="w-10 h-10 border-4 border-indigo-500/30 border-t-indigo-400 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
          <UserCircleIcon className="w-7 h-7 text-indigo-500 dark:text-indigo-400" />
          Admin Profili
        </h1>
        <p className="text-xs sm:text-sm text-gray-500 dark:text-slate-400 mt-1">
          Super Admin akkaunti maʼlumotlari va xavfsizlik sozlamalari
        </p>
      </div>

      <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/30 p-4 flex items-start gap-3">
        <ShieldCheckIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
        <p className="text-xs text-indigo-800 dark:text-indigo-200 leading-relaxed">
          Bu hisob butun tizimni boshqaradi. Parolni kuchli qiling va hech kimga bermang.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900/70 border border-gray-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1.5">
            Toʻliq ism
          </label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            minLength={3}
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1.5">
            Telefon raqam
          </label>
          <input
            type="text"
            value={phoneNumber}
            onChange={handlePhoneChange}
            required
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1.5">
            Telegram ID (ixtiyoriy)
          </label>
          <input
            type="text"
            value={telegramId}
            onChange={(e) => setTelegramId(e.target.value)}
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
            placeholder="123456789"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1.5">
            Yangi parol (ixtiyoriy)
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            minLength={6}
            maxLength={20}
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
            placeholder="Oʻzgartirmaslik uchun boʻsh qoldiring"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-5 py-3 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-bold rounded-xl shadow-lg shadow-indigo-600/20 transition disabled:opacity-50"
          >
            <CheckIcon className="w-4 h-4" />
            {saving ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center justify-center gap-2 px-5 py-3 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 rounded-xl text-sm font-semibold transition"
          >
            <ArrowLeftStartOnRectangleIcon className="w-4 h-4" />
            Chiqish
          </button>
        </div>
      </form>
    </div>
  );
};
