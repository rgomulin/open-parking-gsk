import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BallotPreview, BallotSpot, CastVoteDto, MemberEvidencePackage } from '@gsk/shared';
import { Button, Card, Chip, ErrorText, Muted, Title } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage } from '../../src/lib/api';
import { mockBallotSignature } from '../../src/lib/base64';
import { formatDate, formatNumber } from '../../src/lib/format';
import { theme } from '../../src/theme';
import type { Poll } from '../../src/types';

export default function PollsScreen() {
  const { data, error, loading, reload } = useApi<Poll[]>('/portal/polls');

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Голосования</Title>
      <Muted>Общие собрания по 338-ФЗ. Голос учитывается площадью или количеством мест.</Muted>
      <View style={styles.notice}>
        <Muted>
          Демонстрация подписания: создаётся мок-подпись с хешем бюллетеня. Для юридически
          значимого голосования нужна УКЭП.
        </Muted>
      </View>
      {error && <ErrorText>{error}</ErrorText>}
      {!loading && data?.length === 0 && <Muted>Активных голосований нет.</Muted>}

      {data?.map((poll) => (
        <PollCard key={poll.id} poll={poll} reload={reload} />
      ))}

      <Link href="/(tabs)/proxies" style={styles.link}>
        Выдать доверенность →
      </Link>
      <Button title="Обновить" variant="secondary" onPress={reload} />
    </ScrollView>
  );
}

function PollCard({ poll, reload }: { poll: Poll; reload: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [evidence, setEvidence] = useState<MemberEvidencePackage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: spots } = useApi<BallotSpot[]>(
    open ? `/portal/polls/${poll.id}/ballot-spots` : null,
  );

  const showEvidence = async () => {
    setBusy(true);
    setError(null);
    try {
      setEvidence(await api<MemberEvidencePackage>(`/portal/polls/${poll.id}/my-evidence`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const vote = async () => {
    setBusy(true);
    setError(null);
    try {
      const votes: CastVoteDto[] = [];
      for (const question of poll.questions) {
        const optionId = selected[question.id];
        if (!optionId) continue;
        for (const spot of (spots ?? []).filter(
          (item) => !item.votedQuestionIds.includes(question.id),
        )) {
          const ballot = await api<BallotPreview>(
            `/portal/polls/${poll.id}/ballot?spotId=${spot.spotId}&questionId=${question.id}&optionId=${optionId}`,
          );
          const signature = mockBallotSignature(ballot.hash, user?.fullName);
          votes.push({
            spotId: spot.spotId,
            questionId: question.id,
            optionId,
            ballotHash: ballot.hash,
            signature: signature.signature,
            certificate: signature.certificate,
            signerName: user?.fullName ?? null,
            signerSnils: null,
          });
        }
      }
      if (votes.length === 0) throw new Error('Выберите варианты ответа');
      await api(`/portal/polls/${poll.id}/votes/batch`, {
        method: 'POST',
        body: { votes: votes.slice(0, 20) },
      });
      setOpen(false);
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Pressable onPress={() => setOpen(!open)}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Title small>{poll.title}</Title>
            <Muted>
              {poll.voterScope === 'MEMBERS_ONLY' ? 'Только члены ГСК' : 'Все собственники'} ·
              кворум {poll.quorumPercent}%
            </Muted>
            <Muted>До {formatDate(poll.endsAt)}</Muted>
          </View>
          {poll.hasVoted ? <Chip tone="good">Вы голосовали</Chip> : <Chip tone="warn">Открыто</Chip>}
        </View>
      </Pressable>

      {open && (
        <View style={styles.body}>
          {poll.description && <Muted>{poll.description}</Muted>}
          {poll.questions.map((question) => (
            <View key={question.id} style={styles.question}>
              <Text style={styles.questionText}>{question.text}</Text>
              {question.options.map((option) => (
                <Pressable
                  key={option.id}
                  onPress={() => setSelected((s) => ({ ...s, [question.id]: option.id }))}
                  style={[
                    styles.option,
                    selected[question.id] === option.id && styles.optionSelected,
                  ]}
                >
                  <Text style={styles.optionText}>{option.text}</Text>
                </Pressable>
              ))}
            </View>
          ))}
          {spots?.length === 0 && <Muted>Нет мест, доступных для голосования.</Muted>}
          {error && <ErrorText>{error}</ErrorText>}
          <Button title="Отправить голос" onPress={() => void vote()} loading={busy} />
          <Button title="Моя история голосования" variant="secondary" onPress={() => void showEvidence()} />

          {evidence && (
            <View style={styles.evidence}>
              <Muted>
                Кворум: {formatNumber(evidence.quorum.votedWeight)} /{' '}
                {formatNumber(evidence.quorum.totalWeight)} ·{' '}
                {evidence.quorum.reached ? 'достигнут' : 'не достигнут'}
              </Muted>
              {evidence.myBallots.map((ballot) => (
                <Muted key={ballot.voteId}>{formatDate(ballot.votedAt)} — ваш бюллетень</Muted>
              ))}
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  notice: { backgroundColor: '#FFFBEB', borderRadius: 12, padding: 12, marginVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  body: { marginTop: 12, gap: 8 },
  question: { marginVertical: 8 },
  questionText: { fontSize: 14, fontWeight: '700', color: theme.ink, marginBottom: 6 },
  option: { borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 10, marginVertical: 3 },
  optionSelected: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  optionText: { fontSize: 13, color: theme.ink },
  evidence: { backgroundColor: '#F8FAFC', borderRadius: 12, padding: 10, gap: 4 },
  link: { color: theme.primary, fontSize: 14, fontWeight: '600', paddingVertical: 10 },
});
