import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { Button, Card, Chip, ErrorText, Muted, Title } from '../../src/components/ui';
import brand from '../../brand.json';
import { useAuth } from '../../src/context/AuthContext';
import { theme } from '../../src/theme';

const roleLabels: Record<string, string> = {
  USER: 'Пайщик',
  BOARD_MEMBER: 'Правление',
  CHAIRMAN: 'Председатель',
  ACCOUNTANT: 'Бухгалтер',
  ADMIN: 'Администратор',
  SECURITY: 'Охрана',
};

export default function ProfileScreen() {
  const { user, logout, needsConsent } = useAuth();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Профиль</Title>
      <Card>
        <Title small>{user?.fullName}</Title>
        <Muted>{user?.phone ?? user?.email}</Muted>
        <View style={styles.chips}>
          <Chip>{roleLabels[user?.role ?? ''] ?? user?.role}</Chip>
          {user?.isMember && <Chip tone="good">Член ГСК</Chip>}
          {user?.isOwnerNonMember && <Chip>Собственник-нечлен</Chip>}
          {user?.isStaff && <Chip>Сотрудник</Chip>}
        </View>
        {needsConsent && <ErrorText>Требуется согласие на обработку персональных данных.</ErrorText>}
      </Card>

      <Card>
        <Title small>Документы</Title>
        <Link href="/privacy" style={styles.link}>
          Политика обработки персональных данных →
        </Link>
        <Link href="/consent-document" style={styles.link}>
          Согласие на обработку персональных данных →
        </Link>
        <Muted>
          В приложении не используются метрики, рекламные cookie и зарубежные аналитики.
        </Muted>
      </Card>

      <Card>
        <Title small>Другое</Title>
        <Link href="/(tabs)/notifications" style={styles.link}>
          Уведомления и настройки →
        </Link>
        <Muted>
          Настройки ГСК, тарифы, биллинг, реестр и управление ролями остаются в веб-панели.
        </Muted>
        <Button
          title="Открыть веб-кабинет"
          variant="secondary"
          onPress={() => void Linking.openURL('https://opengsk.ru/')}
        />
      </Card>

      <Button title="Выйти" variant="secondary" onPress={() => void logout()} />
      <Text style={styles.version}>{brand.appName} · мобильная версия 1.0.0</Text>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  link: { color: theme.primary, fontSize: 14, fontWeight: '600', paddingVertical: 8 },
  version: { textAlign: 'center', color: theme.muted, fontSize: 12, marginTop: 20 },
  attribution: { textAlign: 'center', color: theme.muted, fontSize: 12, marginTop: 8 },
});
