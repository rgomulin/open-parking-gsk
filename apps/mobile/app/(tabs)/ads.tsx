import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AdView } from '@gsk/shared';
import { Button, Card, Chip, ErrorText, Field, Muted, Title } from '../../src/components/ui';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage } from '../../src/lib/api';
import { formatDate } from '../../src/lib/format';
import { theme } from '../../src/theme';

const CATEGORIES = [
  { value: 'RENT_OUT', label: 'Сдаю' },
  { value: 'RENT_WANTED', label: 'Ищу в аренду' },
  { value: 'SELL', label: 'Продаю' },
  { value: 'BUY', label: 'Куплю' },
  { value: 'LOST_FOUND', label: 'Потеряно/найдено' },
];

export default function AdsScreen() {
  const { data, error, loading, reload } = useApi<AdView[]>('/portal/ads');
  const [category, setCategory] = useState('RENT_OUT');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceText, setPriceText] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setErrorText(null);
    try {
      await api('/portal/ads', {
        method: 'POST',
        body: {
          category,
          title: title.trim(),
          description: description.trim(),
          priceText: priceText.trim() || null,
          contactInfo: contactInfo.trim(),
        },
      });
      setTitle('');
      setDescription('');
      setPriceText('');
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const changeActive = async (id: string, isActive: boolean) => {
    try {
      await api(`/portal/ads/${id}`, { method: 'PATCH', body: { isActive } });
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/portal/ads/${id}`, { method: 'DELETE' });
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Объявления</Title>
      <Muted>Доска объявлений паркинга: аренда, продажа, потерянные вещи.</Muted>
      {error && <ErrorText>{error}</ErrorText>}
      {errorText && <ErrorText>{errorText}</ErrorText>}

      <Card>
        <Title small>Новое объявление</Title>
        <View style={styles.chips}>
          {CATEGORIES.map((item) => (
            <Pressable
              key={item.value}
              onPress={() => setCategory(item.value)}
              style={[styles.chip, category === item.value && styles.chipActive]}
            >
              <Text style={styles.chipText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
        <Field label="Заголовок" value={title} onChangeText={setTitle} />
        <Field label="Описание" value={description} onChangeText={setDescription} />
        <Field label="Цена (необязательно)" value={priceText} onChangeText={setPriceText} />
        <Field label="Контакт" value={contactInfo} onChangeText={setContactInfo} />
        <Button title="Опубликовать" onPress={() => void create()} loading={busy} />
      </Card>

      {!loading && data?.length === 0 && <Muted>Объявлений пока нет.</Muted>}
      {data?.map((ad) => (
        <Card key={ad.id}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Title small>{ad.title}</Title>
              <Muted>{ad.description}</Muted>
              <Muted>{ad.priceText ?? 'Цена не указана'}</Muted>
              <Muted>{ad.contactInfo}</Muted>
              <Muted>{formatDate(ad.createdAt)}</Muted>
            </View>
            <Chip tone={ad.isActive ? 'good' : 'neutral'}>
              {CATEGORIES.find((item) => item.value === ad.category)?.label ?? ad.category}
            </Chip>
          </View>
          <Button
            title={ad.isActive ? 'Снять с публикации' : 'Опубликовать'}
            variant="secondary"
            onPress={() => void changeActive(ad.id, !ad.isActive)}
          />
          <Button title="Удалить" variant="secondary" onPress={() => void remove(ad.id)} />
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  chip: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipActive: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  chipText: { fontSize: 12, color: theme.ink },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
});
