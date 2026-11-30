import { useState } from 'react';
import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import brand from '../brand.json';
import type { FlashCallChallenge } from '@gsk/shared';
import { useAuth } from '../src/context/AuthContext';
import { Button, Card, ErrorText, Field, Muted, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { theme } from '../src/theme';

type Mode = 'password' | 'flash';

/** Те же вымышленные учётки, что и на странице входа веб-кабинета с реальным API. */
const demoUsers = [
  { role: 'Администратор', login: 'admin@gsk.local', phone: '+79160000001' },
  { role: 'Правление', login: 'board@gsk.local', phone: '+79160000002' },
  { role: 'Председатель', login: 'chairman@gsk.local', phone: '+79160000007' },
  { role: 'Бухгалтер', login: 'accountant@gsk.local', phone: '+79160000008' },
  { role: 'Охрана', login: 'security@gsk.local', phone: '+79160000003' },
  { role: 'Пайщик', login: 'user1@gsk.local', phone: '+79160000004' },
  { role: 'Пайщик без ЕГРН', login: 'user2@gsk.local', phone: '+79160000005' },
  { role: 'Собственник-нечлен', login: 'user3@gsk.local', phone: '+79160000006' },
];
const DEMO_PASSWORD = 'Password123!';

function formatIncomingPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length !== 11 || !digits.startsWith('7')) return phone;
  return `+7 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9)}`;
}

export default function LoginScreen() {
  const { loginPhone, loginEmail, requestFlashCall, verifyFlashCall } = useAuth();
  const [mode, setMode] = useState<Mode>('password');
  const [identity, setIdentity] = useState('+79160000004');
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [flashPhone, setFlashPhone] = useState('+79160000004');
  const [challenge, setChallenge] = useState<FlashCallChallenge | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = () => {
    const value = identity.trim();
    void run(() =>
      value.includes('@')
        ? loginEmail({ email: value, password })
        : loginPhone({ phone: value, password }),
    );
  };

  const submitFlash = () =>
    void run(async () => {
      if (!challenge) {
        setChallenge(await requestFlashCall(flashPhone));
        setCode('');
        return;
      }
      await verifyFlashCall(flashPhone, code, challenge.requestId);
    });

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>P</Text>
        </View>
        <Title>{brand.appName}</Title>
        <Muted>Личный кабинет пайщика</Muted>
      </View>

      <Card>
        <View style={styles.tabs}>
          {(
            [
              ['password', 'Телефон или email'],
              ['flash', 'Звонок-сброс'],
            ] as Array<[Mode, string]>
          ).map(([value, label]) => (
            <Pressable
              key={value}
              onPress={() => {
                setMode(value);
                setError(null);
                setChallenge(null);
                setCode('');
              }}
              style={[styles.tab, mode === value && styles.tabActive]}
            >
              <Text style={[styles.tabText, mode === value && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {mode === 'password' ? (
          <>
            <Field
              label="Телефон или email"
              value={identity}
              onChangeText={setIdentity}
              placeholder="+79161234567 или name@example.ru"
            />
            <Field
              label="Пароль"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            {error && <ErrorText>{error}</ErrorText>}
            <Button title="Войти" onPress={submitPassword} loading={busy} />
            <Muted>Только отечественные способы входа — без зарубежных OAuth.</Muted>
          </>
        ) : (
          <>
            <View style={styles.notice}>
              <Text style={styles.noticeText}>
                Эмуляция входа. Реальный звонок не совершается и номер никуда не передаётся —
                «входящий» вызов и его код показываются здесь.
              </Text>
            </View>
            <Field
              label="Номер телефона"
              value={flashPhone}
              onChangeText={setFlashPhone}
              keyboardType="phone-pad"
              editable={!challenge}
            />
            {challenge && (
              <>
                <View style={styles.incoming}>
                  <Text style={styles.incomingLabel}>Эмулируемый входящий вызов</Text>
                  <Text style={styles.incomingPhone}>
                    {formatIncomingPhone(challenge.incomingPhone ?? '')}
                  </Text>
                  <Muted>Последние 4 цифры · {challenge.expiresInSeconds} сек.</Muted>
                </View>
                <Field
                  label="Последние 4 цифры"
                  value={code}
                  onChangeText={(value) => setCode(value.replace(/\D/g, ''))}
                  keyboardType="numeric"
                  maxLength={4}
                />
                <Pressable
                  onPress={() => {
                    setChallenge(null);
                    setCode('');
                    setError(null);
                  }}
                >
                  <Text style={styles.link}>Запросить новый вызов</Text>
                </Pressable>
              </>
            )}
            {error && <ErrorText>{error}</ErrorText>}
            <Button
              title={challenge ? 'Войти с кодом' : 'Позвонить мне'}
              onPress={submitFlash}
              loading={busy}
            />
          </>
        )}
      </Card>

      <Card>
        <Title small>Демо-учётные данные</Title>
        <Muted>Пароль {DEMO_PASSWORD}. Нажмите на номер — вход выполнится сразу.</Muted>
        {demoUsers.map((item) => (
          <Pressable
            key={item.login}
            disabled={busy}
            onPress={() =>
              void run(() => loginPhone({ phone: item.phone, password: DEMO_PASSWORD }))
            }
            style={styles.demoRow}
          >
            <Text style={styles.demoRole}>{item.role}</Text>
            <Text style={styles.link}>{item.phone}</Text>
          </Pressable>
        ))}
      </Card>

      <View style={styles.legal}>
        <Link href="/privacy" style={styles.link}>
          Политика обработки персональных данных
        </Link>
        <Link href="/consent-document" style={styles.link}>
          Согласие на обработку персональных данных
        </Link>
        <Muted>Метрики и сторонние сервисы не используются.</Muted>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: theme.background, padding: 16, paddingTop: 48 },
  brand: { alignItems: 'center', marginBottom: 24 },
  logo: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  logoText: { color: '#fff', fontSize: 28, fontWeight: '700' },
  tabs: { flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 12, padding: 4, marginBottom: 16 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  tabActive: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 3 },
  tabText: { fontSize: 12, color: theme.muted, fontWeight: '600' },
  tabTextActive: { color: theme.primary },
  notice: { backgroundColor: '#FFFBEB', borderRadius: 12, padding: 12, marginBottom: 14 },
  noticeText: { color: '#92400E', fontSize: 12, lineHeight: 17 },
  incoming: { borderWidth: 2, borderColor: '#BFDBFE', borderRadius: 16, padding: 14, marginBottom: 14, backgroundColor: theme.primarySoft },
  incomingLabel: { fontSize: 10, color: theme.primary, fontWeight: '700', textTransform: 'uppercase' },
  incomingPhone: { fontSize: 18, fontWeight: '700', color: theme.ink, marginVertical: 4 },
  link: { color: theme.primary, fontSize: 13, fontWeight: '600', marginVertical: 4 },
  demoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  demoRole: { fontSize: 12, color: theme.ink },
  legal: { alignItems: 'center', gap: 6, paddingVertical: 16 },
});
