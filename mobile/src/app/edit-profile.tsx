import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import api from '@/services/api';

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, store, refreshProfile } = useAuth();
  const { isDark } = useTheme();

  const colors = {
    bg: isDark ? '#0F172A' : '#F9FAFB',
    card: isDark ? '#1E293B' : '#FFFFFF',
    border: isDark ? '#334155' : '#E5E7EB',
    text: isDark ? '#F8FAFC' : '#111827',
    secondary: isDark ? '#94A3B8' : '#6B7280',
    inputBg: isDark ? '#0F172A' : '#F9FAFB',
    accent: '#4F46E5',
  };

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [storeName, setStoreName] = useState(store?.name || '');
  const [storeAddress, setStoreAddress] = useState(store?.address || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setPhoneNumber(user?.phoneNumber || '');
    setStoreName(store?.name || '');
    setStoreAddress(store?.address || '');
  }, [user, store]);

  const handleSave = async () => {
    setError(null);
    setSuccess(false);

    if (!fullName.trim()) {
      setError('Ism kiritilishi shart');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setError('Parol kamida 6 ta belgidan iborat boʻlishi kerak');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setError('Parollar mos kelmadi');
      return;
    }

    setLoading(true);
    try {
      const payload: any = {
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim() || undefined,
        storeName: storeName.trim() || undefined,
        storeAddress: storeAddress.trim() || undefined,
      };
      if (newPassword) {
        payload.password = newPassword;
      }
      await api.patch('/auth/profile', payload);
      await refreshProfile();
      setSuccess(true);
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert('Muvaffaqiyat', 'Profil yangilandi');
    } catch (err: any) {
      setError(err?.data?.message || err?.message || 'Saqlashda xatolik');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: colors.text }]}>Profilni tahrirlash</Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
        {success ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>Maʻlumotlar saqlandi</Text>
          </View>
        ) : null}

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.secondary }]}>Toʻliq ism</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
            value={fullName}
            onChangeText={setFullName}
            placeholder="Ism Familiya"
            placeholderTextColor={colors.secondary}
          />

          <Text style={[styles.label, { color: colors.secondary }]}>Telefon raqami</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            keyboardType="phone-pad"
            placeholder="+998901234567"
            placeholderTextColor={colors.secondary}
          />

          <Text style={[styles.label, { color: colors.secondary }]}>Doʻkon nomi</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
            value={storeName}
            onChangeText={setStoreName}
            placeholder="Doʻkon nomi"
            placeholderTextColor={colors.secondary}
          />

          <Text style={[styles.label, { color: colors.secondary }]}>Doʻkon manzili</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
            value={storeAddress}
            onChangeText={setStoreAddress}
            placeholder="Manzil"
            placeholderTextColor={colors.secondary}
          />
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>🔐 Parolni yangilash (ixtiyoriy)</Text>
          <Text style={[styles.label, { color: colors.secondary }]}>Yangi parol</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            placeholder="Kamida 6 belgi"
            placeholderTextColor={colors.secondary}
          />
          <Text style={[styles.label, { color: colors.secondary }]}>Parolni tasdiqlash</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            placeholder="Parolni qayta kiriting"
            placeholderTextColor={colors.secondary}
          />
        </View>

        <TouchableOpacity
          style={[styles.saveBtn, loading && { opacity: 0.6 }]}
          onPress={handleSave}
          disabled={loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveBtnText}>💾 Saqlash</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelBtn}
          onPress={() => router.back()}
          disabled={loading}
        >
          <Text style={styles.cancelBtnText}>Bekor qilish</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 16 },
  card: { borderRadius: 16, padding: 16, borderWidth: 1, marginBottom: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 4, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 4,
  },
  errorBox: { backgroundColor: '#FEF2F2', borderRadius: 12, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: '#FECACA' },
  errorText: { color: '#B91C1C', fontSize: 14 },
  successBox: { backgroundColor: '#ECFDF5', borderRadius: 12, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: '#A7F3D0' },
  successText: { color: '#047857', fontSize: 14 },
  saveBtn: {
    backgroundColor: '#4F46E5',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  cancelBtn: { alignItems: 'center', paddingVertical: 14 },
  cancelBtnText: { color: '#6B7280', fontSize: 15, fontWeight: '600' },
});
