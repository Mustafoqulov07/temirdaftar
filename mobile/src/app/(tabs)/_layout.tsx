import { Tabs } from 'expo-router';
import { Platform, type ColorValue } from 'react-native';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

export default function TabsLayout() {
  const { isSuperAdmin } = useAuth();
  const { isDark } = useTheme();
  const bg = isDark ? '#111827' : '#fff';
  const border = isDark ? '#374151' : '#E5E7EB';
  const inactive = isDark ? '#9CA3AF' : '#9CA3AF';
  const title = isDark ? '#F9FAFB' : '#111827';

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#4F46E5',
        tabBarInactiveTintColor: inactive,
        tabBarStyle: {
          backgroundColor: bg,
          borderTopColor: border,
          paddingBottom: Platform.OS === 'ios' ? 24 : 10,
          paddingTop: 6,
          height: Platform.OS === 'ios' ? 88 : 76,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
          lineHeight: 16,
          flexShrink: 0,
        },
        headerStyle: {
          backgroundColor: bg,
        },
        headerTitleStyle: {
          fontWeight: '700',
          color: title,
        },
        headerShadowVisible: false,
      }}
    >
      {isSuperAdmin ? (
        <Tabs.Screen name="index" options={{ href: null }} />
      ) : (
        <Tabs.Screen
          name="index"
          options={{
            title: 'Dashboard',
            tabBarLabel: 'Bosh sahifa',
            tabBarIcon: ({ color, size }) => <TabIcon name="home" color={color} size={size} />,
          }}
        />
      )}
      {isSuperAdmin ? (
        <Tabs.Screen name="customers" options={{ href: null }} />
      ) : (
        <Tabs.Screen
          name="customers"
          options={{
            title: 'Mijozlar',
            tabBarIcon: ({ color, size }) => <TabIcon name="people" color={color} size={size} />,
          }}
        />
      )}
      {isSuperAdmin ? (
        <Tabs.Screen
          name="admin"
          options={{
            title: 'Admin',
            tabBarLabel: 'Admin',
            tabBarIcon: ({ color, size }) => <TabIcon name="shield" color={color} size={size} />,
          }}
        />
      ) : (
        <Tabs.Screen name="admin" options={{ href: null }} />
      )}
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profil',
          tabBarIcon: ({ color, size }) => <TabIcon name="person" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Sozlamalar',
          tabBarLabel: 'Sozlamalar',
          tabBarIcon: ({ color, size }) => <TabIcon name="settings" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}

function TabIcon({ name, color, size }: { name: string; color: ColorValue; size: number }) {
  const icons: Record<string, string> = {
    home: '🏠',
    people: '👥',
    person: '👤',
    shield: '🛡️',
    settings: '⚙️',
  };

  const { Text } = require('react-native');
  return <Text style={{ fontSize: size - 4 }}>{icons[name] || '•'}</Text>;
}
