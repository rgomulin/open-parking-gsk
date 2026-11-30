import { useState } from 'react';
import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import brand from '../brand.json';
import { useAuth } from '../src/context/AuthContext';
import { Button, ErrorText, Muted, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { legalOperator, operatorNeedsSetup } from '../src/legal/operator';
import { theme } from '../src/theme';

/** Модалка явного согласия 152-ФЗ. Чекбокс без предзаполнения. */
export default function ConsentScreen() {
  const { acceptConsent, logout } = useAuth();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!agreed) return;
    setBusy(true);
    setError(null);
    try {
      await acceptConsent();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Title>Согласие на обработку данных</Title>
      <Muted>
        Оператор — {legalOperator.fullName} (ИНН {legalOperator.inn}). Редакция от{' '}
        {legalOperator.revisionDate}.
      </Muted>

      {operatorNeedsSetup && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            Демонстрационная редакция: реквизиты оператора ещё не заполнены.
          </Text>
        </View>
      )}

      <Text style={styles.paragraph}>
        Даю согласие на обработку моих персональных данных для работы личного кабинета{' '}
        {brand.appName}: контакты, номера машино-мест, показания счётчиков, квитанции,
        обращения и уведомления. Согласие фиксируется в базе данных с указанием даты и времени.
      </Text>
      <Text style={styles.paragraph}>
        Я ознакомлен(а) с Политикой обработки персональных данных и отдельным документом
        «Согласие на обработку персональных данных». Метрики, рекламные сервисы и сторонние
        аналитики не используются.
      </Text>

      <View style={styles.links}>
        <Link href="/privacy" style={styles.link}>
          Политика обработки персональных данных
        </Link>
        <Link href="/consent-document" style={styles.link}>
          Отдельный документ о согласии
        </Link>
      </View>

      <View style={styles.checkRow}>
        <Pressable
          onPress={() => setAgreed((value) => !value)}
          style={[styles.checkbox, agreed && styles.checkboxOn]}
        >
          {agreed && <Text style={styles.checkMark}>✓</Text>}
        </Pressable>
        <Text style={styles.checkLabel}>
          Даю согласие на обработку персональных данных и ознакомился(ась) с политикой
        </Text>
      </View>

      {error && <ErrorText>{error}</ErrorText>}
      <Button title="Продолжить" onPress={() => void submit()} loading={busy} disabled={!agreed} />
      <Button title="Выйти" variant="secondary" onPress={() => void logout()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: theme.background, padding: 20, paddingTop: 40, flexGrow: 1 },
  paragraph: { fontSize: 14, color: theme.ink, lineHeight: 21, marginTop: 14 },
  warning: { backgroundColor: '#FFFBEB', borderRadius: 12, padding: 12, marginTop: 14 },
  warningText: { color: '#92400E', fontSize: 12 },
  links: { marginVertical: 12 },
  link: { color: theme.primary, fontSize: 13, fontWeight: '600', marginVertical: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 16 },
  checkbox: {
    width: 30,
    height: 30,
    borderWidth: 2,
    borderColor: theme.muted,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  checkMark: { color: '#fff', fontSize: 18, fontWeight: '700' },
  checkLabel: { flex: 1, fontSize: 13, color: theme.ink, lineHeight: 18 },
});
