import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useTheme, ThemePreference } from '@/context/ThemeContext';
import { showConfirm } from '@/utils/confirm';

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: string }[] = [
  { value: 'light', label: 'Yorugʻ rejim', icon: '☀️' },
  { value: 'dark', label: 'Qorongʻi rejim', icon: '🌙' },
  { value: 'system', label: 'Tizim sozlamasi', icon: '📱' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { user, store, logout } = useAuth();
  const { preference, setPreference, isDark } = useTheme();
  const [savingTheme, setSavingTheme] = useState(false);

  const colors = {
    bg: isDark ? '#0F172A' : '#F9FAFB',
    card: isDark ? '#1E293B' : '#FFFFFF',
    border: isDark ? '#334155' : '#F3F4F6',
    text: isDark ? '#F8FAFC' : '#111827',
    secondary: isDark ? '#94A3B8' : '#6B7280',
    accent: '#4F46E5',
  };

  const handleThemeChange = async (next: ThemePreference) => {
    setSavingTheme(true);
    try {
      await setPreference(next);
    } finally {
      setSavingTheme(false);
    }
  };

  const handleLogout = () => {
    showConfirm({
      title: 'Chiqish',
      message: 'Haqiqatan ham tizimdan chiqmoqchimisiz?',
      confirmText: 'Chiqish',
      onConfirm: () => logout(),
    });
  };

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={styles.content}>
      {/* Header */}
      <Text style={[styles.title, { color: colors.text }]}>Sozlamalar</Text>

      {/* Theme section */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>🎨 Mavzu</Text>
        {THEME_OPTIONS.map((opt) => {
          const selected = preference === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              style={[
                styles.optionRow,
                { borderColor: colors.border },
                selected && { backgroundColor: isDark ? '#312E81' : '#EEF2FF' },
              ]}
              onPress={() => handleThemeChange(opt.value)}
              activeOpacity={0.7}
              disabled={savingTheme}
            >
              <Text style={styles.optionIcon}>{opt.icon}</Text>
              <Text style={[styles.optionLabel, { color: colors.text }]}>{opt.label}</Text>
              {selected ? (
                <Text style={styles.checkMark}>✓</Text>
              ) : (
                <View style={{ width: 16 }} />
              )}
            </TouchableOpacity>
          );
        })}
        {savingTheme ? (
          <ActivityIndicator size="small" color={colors.accent} style={{ marginTop: 8 }} />
        ) : null}
      </View>

      {/* Profile section */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>👤 Profil</Text>
        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: colors.secondary }]}>Ism:</Text>
          <Text style={[styles.infoValue, { color: colors.text }]}>{user?.fullName || '—'}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: colors.secondary }]}>Telefon:</Text>
          <Text style={[styles.infoValue, { color: colors.text }]}>{user?.phoneNumber || '—'}</Text>
        </View>
        {store ? (
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: colors.secondary }]}>Doʻkon:</Text>
            <Text style={[styles.infoValue, { color: colors.text }]}>{store.name}</Text>
          </View>
        ) : null}
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: colors.accent }]}
          onPress={() => router.push('/edit-profile')}
          activeOpacity={0.8}
        >
          <Text style={styles.actionBtnText}>✏️ Profilni tahrirlash</Text>
        </TouchableOpacity>
      </View>

      {/* Account section */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>🔐 Hisob</Text>
        <TouchableOpacity
          style={styles.logoutBtn}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Text style={styles.logoutText}>🚪 Tizimdan chiqish</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 16 },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  optionIcon: { fontSize: 20 },
  optionLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
  checkMark: { color: '#4F46E5', fontSize: 18, fontWeight: '800' },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
  },
  infoLabel: { fontSize: 14, fontWeight: '500' },
  infoValue: { fontSize: 14, fontWeight: '600' },
  actionBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  actionBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  logoutBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutText: { color: '#DC2626', fontSize: 15, fontWeight: '700' },
});
