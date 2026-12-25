import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  MagnifyingGlassIcon,
  UserPlusIcon,
  PhoneIcon,
  ChevronRightIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';

interface Customer {
  id: string;
  serialId: number;
  fullName: string;
  phoneNumber: string | null;
  totalDebt: number;
  lastActivityAt: string;
}

export const Customers: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Mijoz yaratish modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('+998');
  const [modalError, setModalError] = useState('');

  const isOwnerPhone = Boolean(
    newCustomerPhone.length === 13 && user?.phoneNumber && newCustomerPhone === user.phoneNumber
  );

  const fetchCustomers = async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/customers', {
        params: search ? { search } : {},
        signal,
      });
      setCustomers(response.data);
    } catch (err: any) {
      // Bekor qilingan so'rovlar uchun xatolik ko'rsatmaymiz
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
      setError('Mijozlarni yuklashda xatolik yuz berdi.');
    } finally {
      setLoading(false);
    }
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value;
    
    // If they typed a single digit replacing the whole selection (select all + type)
    if (/^\d$/.test(val)) {
      setNewCustomerPhone('+998' + val);
      return;
    }
    
    if (!val.startsWith('+998')) {
      if (val.length < 4) {
        setNewCustomerPhone('+998');
        return;
      }
      val = '+998' + val.replace(/\D/g, '').slice(3);
    }
    
    const digits = val.slice(4).replace(/\D/g, '');
    if (digits.length <= 9) {
      setNewCustomerPhone('+998' + digits);
    }
  };

  useEffect(() => {
    // Kichik debounce/delay qidiruv uchun + eski so'rovni bekor qilish
    // (sekin javob yangi natijani bosib olishining oldini oladi)
    const controller = new AbortController();
    const delayDebounceFn = setTimeout(() => {
      fetchCustomers(controller.signal);
    }, 300);

    return () => {
      clearTimeout(delayDebounceFn);
      controller.abort();
    };
  }, [search]);

  const handleAddCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerName) return;
    setModalError('');

    try {
      const phone = newCustomerPhone.length === 13 ? newCustomerPhone : undefined;
      if (phone && user?.phoneNumber && phone === user.phoneNumber) {
        const msg = "O'zingizning do'kon telefon raqamingizni mijoz sifatida qo'sha olmaysiz";
        setModalError(msg);
        showToast(msg, 'error');
        return;
      }
      const response = await api.post('/customers', {
        fullName: newCustomerName,
        phoneNumber: phone,
      });
      const newCustomer = response.data;
      showToast("Mijoz muvaffaqiyatli qo'shildi", 'success');
      setModalOpen(false);
      setNewCustomerName('');
      setNewCustomerPhone('+998');
      setModalError('');
      
      if (newCustomer && newCustomer.id) {
        navigate(`/dashboard/customers/${newCustomer.id}`);
      } else {
        fetchCustomers();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Mijoz qoʻshishda xatolik yuz berdi';
      setModalError(msg);
      showToast(msg, 'error');
    }
  };

  const formatMoney = (amount: number) => {
    return new Intl.NumberFormat('uz-UZ').format(amount) + " so'm";
  };

  return (
    <div className="space-y-6">
      {/* Top Header Panel */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white leading-tight">Mijozlar bazasi</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Mijozlar roʻyxati va umumiy balanslar</p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md hover:shadow-indigo-200 transition-all duration-200 text-sm"
        >
          <UserPlusIcon className="w-5 h-5 text-white" />
          <span>Yangi mijoz</span>
        </button>
      </div>

      {/* Search Input */}
      <div className="relative">
        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
          <MagnifyingGlassIcon className="h-5 w-5 text-gray-400" />
        </span>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="block w-full pl-11 pr-4 py-3 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-slate-500 text-base shadow-sm transition-all duration-200"
          placeholder="Mijoz ismi, telefoni yoki ID raqami boʻyicha qidirish..."
        />
      </div>

      {error && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-r-xl">
          <p className="text-sm text-red-700 font-medium">{error}</p>
        </div>
      )}

      {/* Loading state */}
      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[40vh] space-y-3">
          <ArrowPathIcon className="w-8 h-8 text-indigo-600 animate-spin" />
          <p className="text-gray-400 text-sm font-medium">Qidirilmoqda...</p>
        </div>
      ) : (
        /* Customers List */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {customers.length === 0 ? (
            <div className="col-span-full bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 p-12 text-center">
              <p className="text-gray-500 font-medium">Mijozlar topilmadi.</p>
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="mt-2 text-indigo-600 font-bold hover:underline text-sm"
                >
                  Qidiruvni tozalash
                </button>
              )}
            </div>
          ) : (
            customers.map((c) => {
              const debt = Number(c.totalDebt);
              return (
                <Link
                  key={c.id}
                  to={`/dashboard/customers/${c.id}`}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800 p-5 shadow-sm hover:shadow-md hover:border-indigo-200 dark:hover:border-indigo-500/40 transition-all duration-300 flex items-center justify-between group"
                >
                  <div className="space-y-1.5 min-w-0 pr-4">
                    <h3 className="font-bold text-gray-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors duration-200 truncate">
                      {c.fullName}
                    </h3>
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="text-[10px] font-mono bg-gray-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-gray-500 dark:text-slate-300 shrink-0">
                        ID: {c.serialId}
                      </span>
                      {c.phoneNumber ? (
                        <span className="text-xs font-semibold text-gray-500 dark:text-slate-400 flex items-center">
                          <PhoneIcon className="w-3.5 h-3.5 mr-1 text-gray-400" />
                          {c.phoneNumber}
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400 italic">Telefon kiritilmagan</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center space-x-2 shrink-0">
                    <div className="text-right">
                      <span
                        className={`text-base font-black ${
                          debt > 0 
                            ? 'text-red-600' 
                            : debt < 0 
                            ? 'text-emerald-600' 
                            : 'text-gray-400'
                        }`}
                      >
                        {formatMoney(c.totalDebt)}
                      </span>
                      <span className="block text-[10px] text-gray-400 font-medium">Balans</span>
                    </div>
                    <ChevronRightIcon className="w-5 h-5 text-gray-300 group-hover:text-indigo-500 transition-all duration-200" />
                  </div>
                </Link>
              );
            })
          )}
        </div>
      )}

      {/* Create Customer Modal — mobil: pastdan chiqadigan sheet */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-gray-100 dark:border-slate-800 space-y-4 max-h-[92vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">Yangi mijoz qoʻshish</h3>

            {modalError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-start space-x-2 animate-slide-in">
                <span className="shrink-0 text-sm">⚠️</span>
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleAddCustomerSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1">Mijozning toʻliq ismi</label>
                <input
                  type="text"
                  required
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm text-gray-900 dark:bg-slate-800 dark:text-white"
                  placeholder="Ism Familiya"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1">Telefon raqami (ixtiyoriy)</label>
                <input
                  type="text"
                  value={newCustomerPhone}
                  onFocus={(e) => {
                    const len = e.target.value.length;
                    e.target.setSelectionRange(len, len);
                  }}
                  onChange={handlePhoneChange}
                  className={`w-full px-3 py-2 border rounded-xl text-sm text-gray-900 dark:bg-slate-800 dark:text-white transition-all ${
                    isOwnerPhone
                      ? 'border-red-500 ring-2 ring-red-100 bg-red-50/20'
                      : 'border-gray-300 dark:border-slate-700 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500'
                  }`}
                  placeholder="+998901234567"
                />
                {isOwnerPhone && (
                  <div className="mt-2 p-2.5 bg-red-50 border border-red-200 rounded-xl flex items-start space-x-2 text-xs text-red-700 font-semibold animate-slide-in">
                    <span className="shrink-0">🚫</span>
                    <span>Bu sizning oʻz doʻkon raqamingiz. Oʻzingizni mijoz qilib qoʻshib boʻlmaydi.</span>
                  </div>
                )}
              </div>
              <div className="flex space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setModalError('');
                  }}
                  className="flex-1 px-4 py-2 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-all duration-200"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isOwnerPhone}
                  className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Mijozni saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
