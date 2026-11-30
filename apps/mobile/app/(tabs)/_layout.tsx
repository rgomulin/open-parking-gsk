import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { BOARD_MEETING_ROLES, OWNER_PORTAL_ROLES } from '@gsk/shared';
import { useAuth } from '../../src/context/AuthContext';
import { theme } from '../../src/theme';

const icons: Record<string, string> = {
  index: '⌂',
  meters: '◉',
  invoices: '₽',
  polls: '✓',
  proxies: '✎',
  tickets: '!',
  ads: '▤',
  vehicles: '▣',
  violations: '⚑',
  documents: '▧',
  meetings: '◫',
  notifications: '♢',
  profile: '◯',
};

const titles: Record<string, string> = {
  index: 'Главная',
  meters: 'Счётчики',
  invoices: 'Квитанции',
  polls: 'Голосования',
  proxies: 'Доверенности',
  tickets: 'Заявки',
  ads: 'Объявления',
  vehicles: 'Авто',
  violations: 'Нарушения',
  documents: 'Документы',
  meetings: 'Заседания',
  notifications: 'Уведомления',
  profile: 'Профиль',
};

export default function TabsLayout() {
  const { user } = useAuth();
  const isOwner = !!user && OWNER_PORTAL_ROLES.includes(user.role);
  const isBoard = !!user && BOARD_MEETING_ROLES.includes(user.role);
  const visible = [
    'index',
    ...(isOwner ? ['meters', 'invoices', 'polls', 'proxies', 'documents'] : []),
    'tickets',
    'ads',
    'vehicles',
    'violations',
    ...(isBoard ? ['meetings'] : []),
    'notifications',
    'profile',
  ];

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
      {visible.map((name) => (
        <Tabs.Screen key={name} name={name} options={{ title: titles[name] }} />
      ))}
    </Tabs>
  );
}
