import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { GskDocumentView } from '@gsk/shared';
import { Button, Card, ErrorText, Muted, Title } from '../../src/components/ui';
import { useApi } from '../../src/hooks/useApi';
import { formatDate } from '../../src/lib/format';
import { theme } from '../../src/theme';

const CATEGORY_LABELS: Record<string, string> = {
  CHARTER: 'Устав',
  BUDGET: 'Сметы',
  PROTOCOL: 'Протоколы',
  OTHER: 'Прочее',
};

export default function DocumentsScreen() {
  const { data, error, loading, reload } = useApi<GskDocumentView[]>('/portal/documents');
  const [category, setCategory] = useState('ALL');

  const items = (data ?? []).filter(
    (doc) => category === 'ALL' || doc.category === category,
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Документы ГСК</Title>
      <Muted>Устав, сметы, протоколы собраний и другие документы кооператива.</Muted>
      {error && <ErrorText>{error}</ErrorText>}

      <View style={styles.filters}>
        {['ALL', 'CHARTER', 'BUDGET', 'PROTOCOL', 'OTHER'].map((value) => (
          <Pressable
            key={value}
            onPress={() => setCategory(value)}
            style={[styles.filter, category === value && styles.filterActive]}
          >
            <Text style={styles.filterText}>
              {value === 'ALL' ? 'Все' : CATEGORY_LABELS[value]}
            </Text>
          </Pressable>
        ))}
      </View>

      {!loading && items.length === 0 && <Muted>Документов в этой категории нет.</Muted>}
      {items.map((doc) => (
        <Card key={doc.id}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Title small>{doc.title}</Title>
              <Muted>{doc.fileName}</Muted>
              <Muted>{formatDate(doc.publishedAt)}</Muted>
            </View>
          </View>
          <Button
            title="Открыть документ"
            variant="secondary"
            onPress={() => doc.url && void Linking.openURL(doc.url)}
          />
        </Card>
      ))}
      <Button title="Обновить" variant="secondary" onPress={reload} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 12 },
  filter: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  filterActive: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  filterText: { fontSize: 12, color: theme.ink },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
});
