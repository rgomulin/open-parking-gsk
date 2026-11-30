import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PortalViolationView } from '@gsk/shared';
import { PhotoPicker, type PickedPhoto } from '../../src/components/PhotoPicker';
import { Button, Card, Chip, ErrorText, Field, Muted, Title } from '../../src/components/ui';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage, uploadFile } from '../../src/lib/api';
import { formatDate } from '../../src/lib/format';
import { theme } from '../../src/theme';

export default function ViolationsScreen() {
  const { data, error, loading, reload } = useApi<PortalViolationView[]>('/portal/violations');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const resolve = async (id: string) => {
    setBusy(true);
    setErrorText(null);
    setNotice(null);
    try {
      const photoKeys: string[] = [];
      for (const photo of photos.slice(0, 3)) {
        const uploaded = await uploadFile<{ keys: string[] }>(
          '/portal/violations/photos',
          photo.uri,
          photo.name,
          photo.type,
          'photos',
        );
        photoKeys.push(...uploaded.keys);
      }
      if (photoKeys.length === 0) throw new Error('Прикрепите фотоотчёт');
      await api(`/portal/violations/${id}/resolve`, {
        method: 'POST',
        body: { photoKeys, comment: comment.trim() || null },
      });
      setNotice('Фотоотчёт отправлен, ожидайте подтверждения правления');
      setActiveId(null);
      setPhotos([]);
      setComment('');
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Нарушения</Title>
      <Muted>
        Предупреждения правления с сроком устранения. Статус BLOCKED — пометка о приостановке
        проезда, не штраф.
      </Muted>
      {error && <ErrorText>{error}</ErrorText>}
      {errorText && <ErrorText>{errorText}</ErrorText>}
      {notice && <Text style={styles.notice}>{notice}</Text>}

      {!loading && data?.length === 0 && <Muted>Нарушений нет.</Muted>}
      {data?.map((item) => (
        <Card key={item.id}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Title small>{item.category}</Title>
              <Muted>{item.description}</Muted>
              <Muted>Срок: {formatDate(item.deadlineAt)}</Muted>
            </View>
            <Chip tone={item.isBlocked ? 'bad' : item.status === 'RESOLVED' ? 'good' : 'warn'}>
              {item.isBlocked ? 'BLOCKED' : item.status}
            </Chip>
          </View>
          {item.decisionComment && <Muted>Решение правления: {item.decisionComment}</Muted>}
          {item.photoUrls.map((url) => (
            <Pressable key={url} onPress={() => void Linking.openURL(url)}>
              <Text style={styles.link}>Открыть фото нарушения</Text>
            </Pressable>
          ))}
          {item.resolutionPhotoUrls.map((url) => (
            <Pressable key={url} onPress={() => void Linking.openURL(url)}>
              <Text style={styles.link}>Открыть фотоотчёт</Text>
            </Pressable>
          ))}

          {(item.status === 'WARNING_ACTIVE' || item.status === 'BLOCKED') && (
            <>
              <Button
                title="Устранить и отправить фото"
                variant="secondary"
                onPress={() => setActiveId(activeId === item.id ? null : item.id)}
              />
              {activeId === item.id && (
                <View style={styles.form}>
                  <PhotoPicker onPick={(photo) => setPhotos((list) => [...list, photo].slice(0, 3))} />
                  {photos.length > 0 && <Muted>Фото: {photos.length} из 3</Muted>}
                  <Field label="Комментарий (необязательно)" value={comment} onChangeText={setComment} />
                  <Button title="Отправить на проверку" onPress={() => void resolve(item.id)} loading={busy} />
                </View>
              )}
            </>
          )}
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  form: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.line },
  link: { color: theme.primary, fontSize: 13, paddingVertical: 4 },
  notice: { color: theme.success, fontWeight: '600', marginBottom: 10 },
});
