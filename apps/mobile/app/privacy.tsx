import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Muted, Title } from '../src/components/ui';
import { legalOperator, operatorNeedsSetup } from '../src/legal/operator';
import { API_URL } from '../src/lib/api';
import { theme } from '../src/theme';

const publicUrl = API_URL.replace(/\/api$/, '');

/** Краткая версия публичного документа; полный текст открывается на сайте. */
export default function PrivacyScreen() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Title>Политика обработки персональных данных</Title>
      <Muted>
        {legalOperator.shortName} · редакция от {legalOperator.revisionDate} · 152-ФЗ
      </Muted>
      {operatorNeedsSetup && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>Демонстрационная редакция: реквизиты оператора не заполнены.</Text>
        </View>
      )}
      <Text style={styles.text}>
        Оператор: {legalOperator.fullName}, ИНН {legalOperator.inn}, адрес: {legalOperator.address}.
        По вопросам обработки данных: {legalOperator.email}, {legalOperator.phone}.
      </Text>
      <Text style={styles.text}>
        Обрабатываются только данные, необходимые для личного кабинета: контакты, признаки
        члена ГСК, машино-места, показания счётчиков, квитанции, заявки, объявления, автомобили,
        уведомления и записи о согласии. Данные и файлы хранятся в России.
      </Text>
      <Text style={styles.text}>
        Сторонние метрики, рекламные сервисы и зарубежные аналитики не используются. Доступ к
        данным имеют только роли, которым он необходим для работы с паркингом.
      </Text>
      <Button
        title="Открыть полный текст на сайте"
        variant="secondary"
        onPress={() => void Linking.openURL(`${publicUrl}/privacy`)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: theme.background, padding: 20, flexGrow: 1 },
  text: { fontSize: 14, color: theme.ink, lineHeight: 21, marginTop: 14 },
  warning: { backgroundColor: '#FFFBEB', borderRadius: 12, padding: 12, marginTop: 14 },
  warningText: { color: '#92400E', fontSize: 12 },
});
