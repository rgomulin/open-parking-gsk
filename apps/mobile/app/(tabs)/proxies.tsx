import * as Linking from 'expo-linking';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PortalProxyList, ProxyDocumentView } from '@gsk/shared';
import { PhotoPicker, type PickedPhoto } from '../../src/components/PhotoPicker';
import { Button, Card, Chip, ErrorText, Field, Muted, Title } from '../../src/components/ui';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage, API_URL } from '../../src/lib/api';
import { formatDate } from '../../src/lib/format';
import { theme } from '../../src/theme';

export default function ProxiesScreen() {
  const { data, error, loading, reload } = useApi<PortalProxyList>('/portal/proxies');
  const [name, setName] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [scan, setScan] = useState<PickedPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      if (!scan) throw new Error('Прикрепите скан доверенности');
      const form = new FormData();
      form.append('agentFullName', name.trim());
      form.append('validUntil', validUntil);
      form.append('file', { uri: scan.uri, name: scan.name, type: scan.type } as unknown as Blob);
      const created = await api<ProxyDocumentView>('/portal/proxies', {
        method: 'POST',
        body: form,
      });
      setNotice(`Ссылка: ${API_URL.replace(/\/api$/, '')}${created.link}`);
      setName('');
      setValidUntil('');
      setScan(null);
      reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/portal/proxies/${id}/revoke`, { method: 'PATCH' });
      reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Доверенности</Title>
      <Muted>
        Представитель голосует без аккаунта по защищённой ссылке. Правление проверяет скан.
      </Muted>
      {error && <ErrorText>{error}</ErrorText>}
      {actionError && <ErrorText>{actionError}</ErrorText>}
      {notice && <Text style={styles.notice} selectable>{notice}</Text>}

      <Card>
        <Title small>Новая доверенность</Title>
        <Field label="ФИО представителя" value={name} onChangeText={setName} />
        <Field
          label="Действует до (ГГГГ-ММ-ДД)"
          value={validUntil}
          onChangeText={setValidUntil}
          placeholder="2027-01-31"
        />
        <PhotoPicker label="Скан доверенности" onPick={setScan} />
        {scan && <Muted>Файл: {scan.name}</Muted>}
        <Button title="Выдать доверенность" onPress={() => void create()} loading={busy} />
      </Card>

      {!loading && data?.items.length === 0 && <Muted>Доверенностей пока нет.</Muted>}
      {data?.items.map((proxy) => (
        <Card key={proxy.id}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Title small>{proxy.agentFullName}</Title>
              <Muted>Места: {proxy.spotNumbers.join(', ') || '—'}</Muted>
              <Muted>До {formatDate(proxy.validUntil)}</Muted>
              <Muted>Переходов: {proxy.accessCount}</Muted>
            </View>
            {proxy.isActive ? <Chip tone="good">Активна</Chip> : <Chip tone="bad">Не активна</Chip>}
          </View>
          {proxy.isApproved ? <Chip tone="good">Скан проверен</Chip> : <Chip tone="warn">На проверке</Chip>}
          {proxy.hasVoted && <Chip tone="good">Представитель проголосовал</Chip>}
          <Text style={styles.link} selectable>
            {API_URL.replace(/\/api$/, '')}
            {proxy.link}
          </Text>
          <Button
            title="Открыть скан"
            variant="secondary"
            onPress={() => proxy.url && void Linking.openURL(proxy.url)}
          />
          {!proxy.isRevoked && (
            <Button title="Отозвать" variant="secondary" onPress={() => void revoke(proxy.id)} />
          )}
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  link: { color: theme.primary, fontSize: 12, marginVertical: 8 },
  notice: { color: theme.success, fontWeight: '600', marginBottom: 10 },
});
