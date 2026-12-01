import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import type {
  NotificationPreferenceView,
  NotificationView,
  UpdateNotificationPreferenceDto,
} from '@gsk/shared';
import { Button, Card, Chip, ErrorText, Muted, Title } from '../../src/components/ui';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage } from '../../src/lib/api';
import { formatDate } from '../../src/lib/format';
import { theme } from '../../src/theme';

const EVENT_FLAGS: Array<[keyof NotificationPreferenceView, string]> = [
  ['remindMeters', 'Напоминания о счётчиках'],
  ['remindInvoices', 'Новые квитанции'],
  ['remindPolls', 'Голосования'],
  ['notifyTickets', 'Заявки'],
  ['notifyVehicleBlock', '«Мешает выехать»'],
  ['notifyViolations', 'Нарушения'],
  ['notifyProxy', 'Доверенности'],
];

const CHANNEL_FLAGS: Array<[keyof NotificationPreferenceView, string]> = [
  ['channelInApp', 'В приложении'],
  ['channelMax', 'MAX (демо-чат)'],
  ['channelWebPush', 'Web Push (только в браузере)'],
];

export default function NotificationsScreen() {
  const list = useApi<NotificationView[]>('/portal/notifications');
  const prefs = useApi<NotificationPreferenceView>('/portal/notifications/preferences');
  const [local, setLocal] = useState<NotificationPreferenceView | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(list.reload, 30_000);
    return () => clearInterval(timer);
  }, [list.reload]);

  useEffect(() => {
    if (prefs.data) setLocal(prefs.data);
  }, [prefs.data]);

  const markRead = async (id: string) => {
    try {
      await api(`/portal/notifications/${id}/read`, { method: 'PATCH' });
      list.reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    }
  };

  const readAll = async () => {
    setBusy(true);
    setErrorText(null);
    try {
      await api('/portal/notifications/read-all', { method: 'POST' });
      list.reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (key: keyof NotificationPreferenceView, value: boolean) => {
    if (!local) return;
    setLocal({ ...local, [key]: value });
    setBusy(true);
    setErrorText(null);
    try {
      const body = { [key]: value } as UpdateNotificationPreferenceDto;
      const updated = await api<NotificationPreferenceView>('/portal/notifications/preferences', {
        method: 'PATCH',
        body,
      });
      setLocal(updated);
    } catch (err) {
      setLocal(prefs.data);
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const unread = (list.data ?? []).filter((item) => !item.isRead).length;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Уведомления</Title>
      <Muted>Опрос раз в 30 секунд — без SSE и Web Push в нативном приложении.</Muted>
      {list.error && <ErrorText>{list.error}</ErrorText>}
      {prefs.error && <ErrorText>{prefs.error}</ErrorText>}
      {errorText && <ErrorText>{errorText}</ErrorText>}

      <Card>
        <View style={styles.row}>
          <Title small>Непрочитанные</Title>
          <Chip tone={unread ? 'warn' : 'good'}>{unread}</Chip>
        </View>
        <Button title="Прочитать все" variant="secondary" onPress={() => void readAll()} loading={busy} />
      </Card>

      {!list.loading && (list.data ?? []).length === 0 && <Muted>Уведомлений пока нет.</Muted>}
      {list.data?.map((item) => (
        <Card key={item.id}>
          <Pressable onPress={() => !item.isRead && void markRead(item.id)}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Title small>{item.title}</Title>
                <Text style={styles.body}>{item.body}</Text>
                <Muted>{formatDate(item.createdAt)}</Muted>
              </View>
              {!item.isRead && <Chip tone="warn">Новое</Chip>}
            </View>
          </Pressable>
        </Card>
      ))}

      <Card>
        <Title small>Настройки: события</Title>
        {local &&
          EVENT_FLAGS.map(([key, label]) => (
            <View key={key} style={styles.switchRow}>
              <Text style={styles.switchLabel}>{label}</Text>
              <Switch
                value={Boolean(local[key])}
                disabled={busy}
                onValueChange={(value) => void toggle(key, value)}
              />
            </View>
          ))}
      </Card>

      <Card>
        <Title small>Настройки: каналы</Title>
        {local &&
          CHANNEL_FLAGS.map(([key, label]) => (
            <View key={key} style={styles.switchRow}>
              <Text style={styles.switchLabel}>{label}</Text>
              <Switch
                value={Boolean(local[key])}
                disabled={busy}
                onValueChange={(value) => void toggle(key, value)}
              />
            </View>
          ))}
        <Muted>MAX в демо показывает мок чата; Web Push работает только в браузере.</Muted>
      </Card>

      <Text style={styles.attribution}>
        Автор проекта: rgomulin ·{' '}
        <Text style={styles.link} onPress={() => void Linking.openURL('https://github.com/rgomulin/opengsk')}>
          GitHub
        </Text>
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  body: { fontSize: 14, color: theme.ink, marginVertical: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  switchLabel: { flex: 1, fontSize: 13, color: theme.ink, paddingRight: 12 },
  attribution: { textAlign: 'center', color: theme.muted, fontSize: 12, marginTop: 12 },
  link: { color: theme.primary, fontWeight: '600' },
});
