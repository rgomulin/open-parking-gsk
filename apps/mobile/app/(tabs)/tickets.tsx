import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TicketPhotoUploadResult, TicketView } from '@gsk/shared';
import { PhotoPicker, type PickedPhoto } from '../../src/components/PhotoPicker';
import { Button, Card, Chip, ErrorText, Field, Muted, Title } from '../../src/components/ui';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage, uploadFile } from '../../src/lib/api';
import { formatDate } from '../../src/lib/format';
import { theme } from '../../src/theme';

const CATEGORIES = [
  { value: 'GATES', label: 'Ворота' },
  { value: 'ELECTRICITY', label: 'Электричество' },
  { value: 'LEAK', label: 'Протечка' },
  { value: 'CLEANING', label: 'Уборка' },
  { value: 'PASS', label: 'Пропуск' },
  { value: 'OTHER', label: 'Другое' },
];

const statusTone = (status: TicketView['status']) =>
  status === 'RESOLVED' ? 'good' : status === 'REJECTED' ? 'bad' : 'warn';

export default function TicketsScreen() {
  const { data, error, loading, reload } = useApi<TicketView[]>('/portal/tickets');
  const [category, setCategory] = useState('GATES');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setErrorText(null);
    setNotice(null);
    try {
      const photoKeys: string[] = [];
      for (const photo of photos.slice(0, 3)) {
        const uploaded = await uploadFile<TicketPhotoUploadResult>(
          '/portal/tickets/photos',
          photo.uri,
          photo.name,
          photo.type,
          'photos',
        );
        photoKeys.push(...uploaded.keys);
      }
      await api('/portal/tickets', {
        method: 'POST',
        body: { category, description: description.trim(), spotId: null, photoKeys },
      });
      setNotice('Заявка создана');
      setDescription('');
      setPhotos([]);
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Заявки</Title>
      <Muted>Ваши обращения в правление и охрану со статусами и ответом.</Muted>
      {error && <ErrorText>{error}</ErrorText>}
      {errorText && <ErrorText>{errorText}</ErrorText>}
      {notice && <Text style={styles.notice}>{notice}</Text>}

      <Card>
        <Title small>Новая заявка</Title>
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
        <Field label="Описание" value={description} onChangeText={setDescription} />
        <PhotoPicker onPick={(photo) => setPhotos((list) => [...list, photo].slice(0, 3))} />
        {photos.length > 0 && <Muted>Фото: {photos.length} из 3</Muted>}
        <Button title="Отправить заявку" onPress={() => void create()} loading={busy} />
      </Card>

      {!loading && data?.length === 0 && <Muted>Заявок пока нет.</Muted>}
      {data?.map((ticket) => (
        <Card key={ticket.id}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Title small>{CATEGORIES.find((item) => item.value === ticket.category)?.label ?? ticket.category}</Title>
              <Muted>{ticket.description}</Muted>
              <Muted>{formatDate(ticket.createdAt)}</Muted>
              {ticket.spot && <Muted>Место №{ticket.spot.number}</Muted>}
            </View>
            <Chip tone={statusTone(ticket.status)}>{ticket.status}</Chip>
          </View>
          {ticket.adminComment && <Muted>Ответ: {ticket.adminComment}</Muted>}
          {ticket.photoUrls.map((url) => (
            <Pressable key={url} onPress={() => void Linking.openURL(url)}>
              <Text style={styles.link}>Открыть фото</Text>
            </Pressable>
          ))}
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
  link: { color: theme.primary, fontSize: 13, paddingVertical: 4 },
  notice: { color: theme.success, fontWeight: '600', marginBottom: 10 },
});
