import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import brand from '../brand.json';
import { Button, Muted, Title } from '../src/components/ui';
import { legalOperator, operatorNeedsSetup } from '../src/legal/operator';
import { API_URL } from '../src/lib/api';
import { theme } from '../src/theme';

const publicUrl = API_URL.replace(/\/api$/, '');

/** Отдельный документ-согласие (156-ФЗ с 01.09.2025), краткая версия. */
export default function ConsentDocumentScreen() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Title>Согласие на обработку персональных данных</Title>
      <Muted>
        Отдельный документ · редакция от {legalOperator.revisionDate}
      </Muted>
      {operatorNeedsSetup && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>Демонстрационная редакция: реквизиты оператора не заполнены.</Text>
        </View>
      )}
      <Text style={styles.text}>
        Я, пользователь личного кабинета {brand.appName}, даю согласие оператору —{' '}
        {legalOperator.fullName} (ИНН {legalOperator.inn}, адрес: {legalOperator.address}) — на
        обработку моих персональных данных на условиях этого документа.
      </Text>
      <Text style={styles.text}>
        Согласие привязывается к учётной записи и фиксируется в базе оператора с указанием даты и
        времени; отозвать его можно через администратора ГСК.
      </Text>
      <Text style={styles.text}>
        Настоящий документ самостоятелен: он не заменяет Политику обработки персональных данных
        и не входит в состав иных документов.
      </Text>
      <Button
        title="Открыть полный текст на сайте"
        variant="secondary"
        onPress={() => void Linking.openURL(`${publicUrl}/consent`)}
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
