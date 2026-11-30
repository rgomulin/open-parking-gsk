import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { theme } from '../../src/theme';

const icons: Record<string, string> = {
  index: '⌂',
  meters: '◉',
  invoices: '₽',
  profile: '◯',
};

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={({ route }: { route: { name: string } }) => ({
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.muted,
        tabBarStyle: { paddingBottom: 6, height: 62 },
        tabBarIcon: ({ color, size }: { color: string; size: number }) => (
          <Text style={{ color, fontSize: size - 2, fontWeight: '700' }}>
            {icons[route.name] ?? '•'}
          </Text>
        ),
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Главная' }} />
      <Tabs.Screen name="meters" options={{ title: 'Счётчики' }} />
      <Tabs.Screen name="invoices" options={{ title: 'Квитанции' }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль' }} />
    </Tabs>
  );
}
