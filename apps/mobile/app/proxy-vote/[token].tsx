import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ProxyVoteAccess, ProxyVoteResult } from '@gsk/shared';
import { Button, Card, ErrorText, Muted, Title } from '../../src/components/ui';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage } from '../../src/lib/api';
import { formatDate, formatNumber } from '../../src/lib/format';
import { theme } from '../../src/theme';

interface Answer {
  spotId: string;
  questionId: string;
  optionId: string;
}

export default function ProxyVoteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { data, error, loading, reload } = useApi<ProxyVoteAccess>(
    token ? `/proxy-vote/${token}` : null,
  );
  const [draft, setDraft] = useState<Record<string, { spotId: string; optionId: string }>>({});
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const vote = async (pollId: string) => {
    setBusy(true);
    setErrorText(null);
    setNotice(null);
    try {
      const answers: Answer[] = [];
      for (const poll of data?.polls ?? []) {
        if (poll.id !== pollId) continue;
        for (const question of poll.questions) {
          const choice = draft[question.id];
          if (!choice?.optionId) continue;
          if (poll.voted.some((v) => v.questionId === question.id && v.spotId === choice.spotId))
            continue;
          answers.push({ spotId: choice.spotId, questionId: question.id, optionId: choice.optionId });
        }
      }
      if (answers.length === 0) throw new Error('Выберите варианты ответа');
      const result = await api<ProxyVoteResult>(`/proxy-vote/${token}/polls/${pollId}/vote`, {
        method: 'POST',
        body: { answers },
        token: null,
      });
      setNotice(result.message);
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Голосование по доверенности</Title>
      {data && <Muted>Доверитель: {data.principalName}</Muted>}
      {error && <ErrorText>{error}</ErrorText>}
      {errorText && <ErrorText>{errorText}</ErrorText>}
      {notice && <Text style={styles.notice}>{notice}</Text>}
      {!loading && !data && <Muted>Ссылка недействительна или истекла.</Muted>}

      {data?.polls.map((poll) => (
        <Card key={poll.id}>
          <Title small>{poll.title}</Title>
          <Muted>
            Кворум {poll.quorumPercent}% · до {formatDate(poll.endsAt)}
          </Muted>
          {poll.questions.map((question) => {
            const choice = draft[question.id];
            return (
              <View key={question.id} style={styles.question}>
                <Text style={styles.questionText}>{question.text}</Text>
                <View style={styles.spots}>
                  {data.spots.map((spot) => (
                    <Pressable
                      key={spot.spotId}
                      onPress={() =>
                        setDraft((value) => ({
                          ...value,
                          [question.id]: { spotId: spot.spotId, optionId: choice?.optionId ?? '' },
                        }))
                      }
                      style={[
                        styles.pill,
                        choice?.spotId === spot.spotId && styles.pillActive,
                      ]}
                    >
                      <Text style={styles.pillText}>
                        Место №{spot.number} · {formatNumber(spot.weight)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {question.options.map((option) => (
                  <Pressable
                    key={option.id}
                    onPress={() =>
                      setDraft((value) => ({
                        ...value,
                        [question.id]: {
                          spotId: choice?.spotId ?? data.spots[0]?.spotId ?? '',
                          optionId: option.id,
                        },
                      }))
                    }
                    style={[styles.option, choice?.optionId === option.id && styles.optionSelected]}
                  >
                    <Text style={styles.optionText}>{option.text}</Text>
                  </Pressable>
                ))}
              </View>
            );
          })}
          <Button title="Проголосовать" onPress={() => void vote(poll.id)} loading={busy} />
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  question: { marginVertical: 12 },
  questionText: { fontSize: 14, fontWeight: '700', color: theme.ink, marginBottom: 6 },
  spots: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  pill: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillActive: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  pillText: { fontSize: 11, color: theme.ink },
  option: { borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 10, marginVertical: 3 },
  optionSelected: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  optionText: { fontSize: 13, color: theme.ink },
  notice: { color: theme.success, fontWeight: '600', marginBottom: 10 },
});
