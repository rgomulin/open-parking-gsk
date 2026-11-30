import { useCallback, useEffect, useMemo, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  MeterPhotoUploadResponse,
  MyMeter,
  PublicMeterSettings,
} from '@gsk/shared';
import {
  currentMeterPeriod,
  formatMeterValue,
  submitMeterReadingSchema,
  validateMeterValues,
} from '@gsk/shared';
import { Button, Card, Chip, ErrorText, Field, Muted, Title } from '../../src/components/ui';
import { api, errorMessage, uploadFile } from '../../src/lib/api';
import { theme } from '../../src/theme';

interface PhotoAsset {
  uri: string;
  name: string;
  type: string;
}

function toNumber(value: string | null | undefined): number | null {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function MetersScreen() {
  const [meters, setMeters] = useState<MyMeter[]>([]);
  const [settings, setSettings] = useState<PublicMeterSettings | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [period, setPeriod] = useState(currentMeterPeriod());
  const [t1, setT1] = useState('');
  const [t2, setT2] = useState('');
  const [photo, setPhoto] = useState<PhotoAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [list, publicSettings] = await Promise.all([
        api<MyMeter[]>('/portal/meters'),
        api<PublicMeterSettings>('/portal/meters/settings'),
      ]);
      setMeters(list);
      setSettings(publicSettings);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const active = meters.find((meter) => meter.id === activeId) ?? null;

  const openForm = (meter: MyMeter) => {
    setActiveId(meter.id);
    setPeriod(currentMeterPeriod());
    setT1(meter.currentReading?.valueT1 ?? meter.previousReading?.valueT1 ?? '');
    setT2(meter.currentReading?.valueT2 ?? meter.previousReading?.valueT2 ?? '');
    setPhoto(null);
    setNotice(null);
    setError(null);
  };

  const issues = useMemo(() => {
    if (!active) return [];
    return validateMeterValues(
      { period, valueT1: toNumber(t1) ?? 0, valueT2: toNumber(t2), photoKey: photo ? 'pending' : null },
      {
        isTwoTariff: active.isTwoTariff,
        previousPeriod: active.previousReading?.period ?? null,
        previousT1: toNumber(active.previousReading?.valueT1),
        previousT2: toNumber(active.previousReading?.valueT2),
        requirePhoto: settings?.requireMeterPhoto ?? false,
      },
    );
  }, [active, period, t1, t2, photo, settings]);

  const pickPhoto = async (useCamera: boolean) => {
    setError(null);
    const result = useCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setPhoto({ uri: asset.uri, name: asset.fileName ?? `meter-${period}.jpg`, type: asset.mimeType ?? 'image/jpeg' });
  };

  const submit = async () => {
    if (!active || issues.length > 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let photoKey: string | null = null;
      if (photo) {
        const uploaded = await uploadFile<MeterPhotoUploadResponse>(
          `/portal/meters/${active.id}/photo`,
          photo.uri,
          photo.name,
          photo.type,
        );
        photoKey = uploaded.photoKey;
      }
      const dto = submitMeterReadingSchema.parse({
        period,
        valueT1: toNumber(t1),
        valueT2: active.isTwoTariff ? toNumber(t2) : null,
        photoKey,
      });
      await api(`/portal/meters/${active.id}/readings`, { method: 'POST', body: dto });
      setNotice('Показания сохранены');
      setActiveId(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Счётчики</Title>
      <Muted>Передавайте показания за текущий месяц по своим машино-местам.</Muted>
      {error && <ErrorText>{error}</ErrorText>}
      {notice && <Text style={styles.notice}>{notice}</Text>}

      {meters.length === 0 && !busy && <Muted>У вас нет закреплённых счётчиков.</Muted>}

      {meters.map((meter) => (
        <Card key={meter.id}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Title small>Место №{meter.spot.number}</Title>
              <Muted>Счётчик №{meter.serialNumber}</Muted>
              <Muted>{meter.isTwoTariff ? 'Двухтарифный' : 'Однотарифный'}</Muted>
            </View>
            {meter.currentReading ? (
              <Chip tone="good">Сдано</Chip>
            ) : (
              <Chip tone="warn">Не сдано</Chip>
            )}
          </View>
          {meter.previousReading && (
            <Muted>
              Прошлый период {meter.previousReading.period}: Т1{' '}
              {formatMeterValue(Number(meter.previousReading.valueT1))}
              {meter.isTwoTariff && meter.previousReading.valueT2
                ? `, Т2 ${formatMeterValue(Number(meter.previousReading.valueT2))}`
                : ''}
            </Muted>
          )}
          <Button
            title={activeId === meter.id ? 'Закрыть форму' : 'Передать показания'}
            variant={activeId === meter.id ? 'secondary' : 'primary'}
            onPress={() => (activeId === meter.id ? setActiveId(null) : openForm(meter))}
          />
        </Card>
      ))}

      {active && (
        <Card>
          <Title small>Показания за {period}</Title>
          <Field label="Период (ГГГГ-ММ)" value={period} onChangeText={setPeriod} />
          <Field
            label="Т1, кВт·ч"
            value={t1}
            onChangeText={setT1}
            keyboardType="decimal-pad"
          />
          {active.isTwoTariff && (
            <Field
              label="Т2, кВт·ч"
              value={t2}
              onChangeText={setT2}
              keyboardType="decimal-pad"
            />
          )}
          <View style={styles.photoRow}>
            <Button
              title="Сделать фото"
              variant="secondary"
              onPress={() => void pickPhoto(true)}
            />
            <Button
              title="Из галереи"
              variant="secondary"
              onPress={() => void pickPhoto(false)}
            />
          </View>
          {photo && <Muted>Фото прикреплено: {photo.name}</Muted>}
          {settings?.requireMeterPhoto && !photo && (
            <Muted>По настройкам ГСК загрузка фото обязательна.</Muted>
          )}
          {issues.map((issue) => (
            <ErrorText key={`${issue.field}-${issue.message}`}>{issue.message}</ErrorText>
          ))}
          <Button
            title="Сохранить показания"
            onPress={() => void submit()}
            loading={busy}
            disabled={issues.length > 0}
          />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  photoRow: { flexDirection: 'row', gap: 8, marginVertical: 10 },
  notice: { color: theme.success, fontWeight: '600', marginBottom: 10 },
});
