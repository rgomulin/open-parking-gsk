import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PortalInvoiceView } from '@gsk/shared';
import { GostQr } from '../../src/components/GostQr';
import { Button, Card, Chip, ErrorText, Muted, Title } from '../../src/components/ui';
import { api, errorMessage } from '../../src/lib/api';
import { theme } from '../../src/theme';

const rubles = (kopecks: number) => (kopecks / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2 });

const statusTone = (status: PortalInvoiceView['status']) =>
  status === 'PAID' ? 'good' : status === 'VERIFYING' ? 'warn' : 'bad';

const statusLabel: Record<PortalInvoiceView['status'], string> = {
  UNPAID: 'Не оплачена',
  VERIFYING: 'Проверяется',
  PAID: 'Оплачена',
  OVERDUE: 'Просрочена',
};

export default function InvoicesScreen() {
  const [invoices, setInvoices] = useState<PortalInvoiceView[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setInvoices(await api<PortalInvoiceView[]>('/portal/billing/invoices'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markPaid = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/portal/billing/invoices/${id}/mark-paid`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Квитанции</Title>
      <Muted>Начисления за месяц, оплата электроэнергии по показаниям и платёжный QR.</Muted>
      {error && <ErrorText>{error}</ErrorText>}

      {invoices.length === 0 && !busy && <Muted>Квитанций пока нет.</Muted>}

      {invoices.map((invoice) => {
        const open = expanded === invoice.id;
        return (
          <Card key={invoice.id}>
            <Pressable onPress={() => setExpanded(open ? null : invoice.id)}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Title small>
                    {invoice.period} · место №{invoice.spotNumber}
                  </Title>
                  <Muted>{rubles(invoice.totalKopecks)} ₽</Muted>
                </View>
                <Chip tone={statusTone(invoice.status)}>{statusLabel[invoice.status]}</Chip>
              </View>
            </Pressable>

            {open && (
              <>
                <View style={styles.line}>
                  <Muted>Членский взнос / содержание</Muted>
                  <Text style={styles.value}>{rubles(invoice.baseFeeKopecks)} ₽</Text>
                </View>
                <View style={styles.line}>
                  <Muted>Электроэнергия</Muted>
                  <Text style={styles.value}>{rubles(invoice.electricityKopecks)} ₽</Text>
                </View>
                <View style={styles.line}>
                  <Muted>Целевые взносы</Muted>
                  <Text style={styles.value}>{rubles(invoice.targetFeeKopecks)} ₽</Text>
                </View>
                <View style={styles.line}>
                  <Muted>Оплатить до</Muted>
                  <Text style={styles.value}>{invoice.dueDate}</Text>
                </View>

                {invoice.qrString && (
                  <View style={styles.qrWrap}>
                    <GostQr value={invoice.qrString} />
                    <Muted>Платёжный QR по ГОСТ Р 56042-2014</Muted>
                  </View>
                )}

                {invoice.requisites && (
                  <View style={styles.requisites}>
                    <Muted>
                      {invoice.requisites.name} · ИНН {invoice.requisites.inn} · р/с{' '}
                      {invoice.requisites.account}
                    </Muted>
                    <Muted>
                      {invoice.requisites.bankName}, БИК {invoice.requisites.bik}, к/с{' '}
                      {invoice.requisites.corrAccount}
                    </Muted>
                    <Muted>{invoice.purposeText}</Muted>
                  </View>
                )}

                {invoice.status === 'UNPAID' && (
                  <Button
                    title="Я оплатил"
                    variant="secondary"
                    loading={busy}
                    onPress={() => void markPaid(invoice.id)}
                  />
                )}
              </>
            )}
          </Card>
        );
      })}

      <Button title="Обновить" variant="secondary" onPress={() => void load()} loading={busy} />
      <LinkingLink />
    </ScrollView>
  );
}

/** Ссылка на веб-кабинет для операций админ-панели. */
function LinkingLink() {
  return (
    <Pressable
      onPress={() => void Linking.openURL('https://opengsk.ru/')}
      style={styles.webLink}
    >
      <Text style={styles.webLinkText}>Полная веб-панель — на opengsk.ru</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 8 },
  value: { fontSize: 13, fontWeight: '700', color: theme.ink },
  qrWrap: { alignItems: 'center', gap: 8, paddingVertical: 16 },
  requisites: { backgroundColor: '#F8FAFC', borderRadius: 12, padding: 12, gap: 4 },
  webLink: { alignItems: 'center', paddingVertical: 18 },
  webLinkText: { color: theme.primary, fontSize: 13, fontWeight: '600' },
});
