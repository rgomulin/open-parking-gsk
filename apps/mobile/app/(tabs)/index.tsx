import { useCallback, useEffect, useState } from 'react';
import { Link } from 'expo-router';
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PortalSummary } from '@gsk/shared';
import { greetingName } from '@gsk/shared';
import { Card, ErrorText, Muted, Title } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { api, errorMessage } from '../../src/lib/api';
import { theme } from '../../src/theme';

export default function DashboardScreen() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<PortalSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setSummary(await api<PortalSummary>('/portal/summary'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats: Array<[string, number, string]> = [
    ['Машино-места', summary?.spots ?? 0, '／'],
    ['Неоплаченные квитанции', summary?.unpaidInvoices ?? 0, '₽'],
    ['Открытые заявки', summary?.openTickets ?? 0, '!'],
    ['Активные голосования', summary?.activePolls ?? 0, '✓'],
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void load()} />}
    >
      <Title>Здравствуйте, {greetingName(user?.fullName) || 'пайщик'}</Title>
      <Muted>{user?.role === 'USER' ? 'Личный кабинет пайщика' : user?.role}</Muted>

      {error && <ErrorText>{error}</ErrorText>}

      <Card>
        <Title small>Обзор</Title>
        {stats.map(([label, value, icon]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.icon}>{icon}</Text>
            <Text style={styles.rowLabel}>{label}</Text>
            <Text style={styles.rowValue}>{value}</Text>
          </View>
        ))}
      </Card>

      <Card>
        <Title small>Быстрые действия</Title>
        <Link href="/(tabs)/meters" style={styles.action}>
          Передать показания счётчиков →
        </Link>
        <Link href="/(tabs)/invoices" style={styles.action}>
          Посмотреть квитанции →
        </Link>
        <Link href="/(tabs)/polls" style={styles.action}>
          Голосования →
        </Link>
        <Link href="/(tabs)/tickets" style={styles.action}>
          Заявки →
        </Link>
        <Link href="/(tabs)/violations" style={styles.action}>
          Нарушения →
        </Link>
      </Card>

      <Muted>
        Полный функционал правления, бухгалтера и охраны доступен в веб-кабинете. Здесь —
        кабинет пайщика.
      </Muted>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Автор проекта: rgomulin · </Text>
        <Text style={styles.footerLink} onPress={() => void Linking.openURL('https://github.com/rgomulin/opengsk')}>
          GitHub
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  icon: { width: 24, fontSize: 16, color: theme.primary, fontWeight: '700' },
  rowLabel: { flex: 1, fontSize: 14, color: theme.ink },
  rowValue: { fontSize: 16, fontWeight: '700', color: theme.ink },
  action: { fontSize: 14, color: theme.primary, fontWeight: '600', paddingVertical: 9 },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 16, paddingVertical: 8 },
  footerText: { fontSize: 12, color: theme.muted },
  footerLink: { fontSize: 12, color: theme.primary, fontWeight: '600' },
});
