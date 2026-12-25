import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { showConfirm } from '@/utils/confirm';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, store, logout } = useAuth();
  const { isDark } = useTheme();

  const colors = {
    bg: isDark ? '#0F172A' : '#F9FAFB',
    card: isDark ? '#1E293B' : '#FFFFFF',
    border: isDark ? '#334155' : '#F3F4F6',
    text: isDark ? '#F8FAFC' : '#111827',
    secondary: isDark ? '#94A3B8' : '#6B7280',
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
      {/* User Info Card */}
      <View style={[styles.profileCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {user?.fullName?.charAt(0)?.toUpperCase() || 'T'}
          </Text>
        </View>
        <Text style={[styles.fullName, { color: colors.text }]}>{user?.fullName || 'Noma\'lum'}</Text>
        <Text style={[styles.phone, { color: colors.secondary }]}>📞 {user?.phoneNumber || '—'}</Text>
      </View>

      {/* Store Info */}
      {store && (
        <View style={[styles.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>🏪 Doʻkon maʻlumotlari</Text>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: colors.secondary }]}>Nomi:</Text>
            <Text style={[styles.infoValue, { color: colors.text }]}>{store.name}</Text>
          </View>
          {store.address ? (
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: colors.secondary }]}>Manzil:</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>{store.address}</Text>
            </View>
          ) : null}
        </View>
      )}

      {/* App Info */}
      <View style={[styles.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>📱 Ilova haqida</Text>
        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: colors.secondary }]}>Ilova:</Text>
          <Text style={[styles.infoValue, { color: colors.text }]}>Temir Daftar</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: colors.secondary }]}>Versiya:</Text>
          <Text style={[styles.infoValue, { color: colors.text }]}>1.0.0</Text>
        </View>
      </View>

      {/* Actions */}
      <TouchableOpacity
        style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push('/edit-profile')}
        activeOpacity={0.8}
      >
        <Text style={[styles.actionText, { color: colors.text }]}>✏️ Profilni tahrirlash</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push('/(tabs)/settings')}
        activeOpacity={0.8}
      >
        <Text style={[styles.actionText, { color: colors.text }]}>⚙️ Sozlamalar</Text>
      </TouchableOpacity>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
        <Text style={styles.logoutText}>🚪 Tizimdan chiqish</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 48 },
  profileCard: {
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    marginBottom: 16,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: { color: '#fff', fontSize: 32, fontWeight: '800' },
  fullName: { fontSize: 20, fontWeight: '800' },
  phone: { fontSize: 14, marginTop: 4, fontWeight: '600' },
  infoCard: { borderRadius: 16, padding: 16, borderWidth: 1, marginBottom: 12 },
  cardTitle: { fontSize: 15, fontWeight: '700', marginBottom: 12 },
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
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 8,
    borderWidth: 1,
  },
  actionText: { fontSize: 16, fontWeight: '700' },
  logoutBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  logoutText: { color: '#DC2626', fontSize: 16, fontWeight: '700' },
});
