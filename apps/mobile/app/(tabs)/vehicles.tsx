import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NotifyBlockResult, VehicleView } from '@gsk/shared';
import { Button, Card, Chip, ErrorText, Field, Muted, Title } from '../../src/components/ui';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage } from '../../src/lib/api';
import { theme } from '../../src/theme';

const REASONS = [
  { value: 'BLOCK_EXIT', label: 'Мешает выезду' },
  { value: 'ALARM', label: 'Сработала сигнализация' },
  { value: 'WINDOW_LIGHTS', label: 'Свет/окна' },
  { value: 'FREE_TEXT', label: 'Другое' },
];

export default function VehiclesScreen() {
  const { data, error, loading, reload } = useApi<VehicleView[]>('/portal/vehicles');
  const [plate, setPlate] = useState('');
  const [model, setModel] = useState('');
  const [reason, setReason] = useState('BLOCK_EXIT');
  const [message, setMessage] = useState('');
  const [replyRequested, setReplyRequested] = useState(false);
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const addVehicle = async () => {
    setBusy(true);
    setErrorText(null);
    try {
      await api('/portal/vehicles', {
        method: 'POST',
        body: { plateNumber: plate.trim(), model: model.trim() || null },
      });
      setPlate('');
      setModel('');
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/portal/vehicles/${id}`, { method: 'DELETE' });
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    }
  };

  const notifyBlock = async () => {
    setBusy(true);
    setErrorText(null);
    setNotice(null);
    try {
      const result = await api<NotifyBlockResult>('/portal/vehicles/notify-block', {
        method: 'POST',
        body: {
          plateNumber: plate.trim(),
          reason,
          message: message.trim() || null,
          replyRequested,
          ...(replyRequested
            ? { senderName: senderName.trim(), senderPhone: senderPhone.trim() }
            : {}),
        },
      });
      setNotice(result.message);
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Авто</Title>
      <Muted>
        Свои госномера и кнопка «Мешает выехать». Владелец получает уведомление, но его данные
        вам не показываются.
      </Muted>
      {error && <ErrorText>{error}</ErrorText>}
      {errorText && <ErrorText>{errorText}</ErrorText>}
      {notice && <Text style={styles.notice}>{notice}</Text>}

      <Card>
        <Title small>Добавить автомобиль</Title>
        <Field label="Госномер" value={plate} onChangeText={setPlate} placeholder="А111АА178" />
        <Field label="Модель (необязательно)" value={model} onChangeText={setModel} />
        <Button title="Добавить" onPress={() => void addVehicle()} loading={busy} />
      </Card>

      {!loading && data?.length === 0 && <Muted>Автомобилей пока нет.</Muted>}
      {data?.map((vehicle) => (
        <Card key={vehicle.id}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Title small>{vehicle.plateNumber}</Title>
              {vehicle.model && <Muted>{vehicle.model}</Muted>}
            </View>
            <Button title="Удалить" variant="secondary" onPress={() => void remove(vehicle.id)} />
          </View>
        </Card>
      ))}

      <Card>
        <Title small>Мешает выехать</Title>
        <Field label="Госномер" value={plate} onChangeText={setPlate} />
        <View style={styles.chips}>
          {REASONS.map((item) => (
            <Pressable
              key={item.value}
              onPress={() => setReason(item.value)}
              style={[styles.chip, reason === item.value && styles.chipActive]}
            >
              <Text style={styles.chipText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
        <Field
          label={reason === 'FREE_TEXT' ? 'Описание (обязательно)' : 'Дополнение (необязательно)'}
          value={message}
          onChangeText={setMessage}
        />
        <Pressable onPress={() => setReplyRequested(!replyRequested)} style={styles.checkRow}>
          <View style={[styles.checkbox, replyRequested && styles.checkboxOn]}>
            {replyRequested && <Text style={styles.checkMark}>✓</Text>}
          </View>
          <Muted>Хочу, чтобы владелец мог связаться со мной</Muted>
        </Pressable>
        {replyRequested && (
          <>
            <Field label="Ваше имя" value={senderName} onChangeText={setSenderName} />
            <Field label="Ваш телефон" value={senderPhone} onChangeText={setSenderPhone} />
          </>
        )}
        <Button title="Отправить уведомление" onPress={() => void notifyBlock()} loading={busy} />
        <Chip tone="warn">Не чаще одного раза в 10 минут по одному номеру</Chip>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 },
  chip: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipActive: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  chipText: { fontSize: 12, color: theme.ink },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 10 },
  checkbox: { width: 26, height: 26, borderWidth: 2, borderColor: theme.muted, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  checkMark: { color: '#fff', fontWeight: '700' },
  notice: { color: theme.success, fontWeight: '600', marginBottom: 10 },
});
