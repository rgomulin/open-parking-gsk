import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BOARD_MEETING_CONVENER_ROLES } from '@gsk/shared';
import { Button, Card, Chip, ErrorText, Field, Muted, Title } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useApi } from '../../src/hooks/useApi';
import { api, errorMessage } from '../../src/lib/api';
import { formatDate } from '../../src/lib/format';
import { theme } from '../../src/theme';
import type { BoardMeeting } from '../../src/types';

export default function MeetingsScreen() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<BoardMeeting[]>('/board-meetings');
  const canConvene = !!user && BOARD_MEETING_CONVENER_ROLES.includes(user.role);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Title>Заседания правления</Title>
      <Muted>Согласование даты, фиксация места и проведение заседания.</Muted>
      {error && <ErrorText>{error}</ErrorText>}

      {!loading && data?.length === 0 && <Muted>Заседаний пока нет.</Muted>}
      {data?.map((meeting) => (
        <MeetingCard key={meeting.id} meeting={meeting} canConvene={canConvene} reload={reload} />
      ))}
    </ScrollView>
  );
}

function MeetingCard({
  meeting,
  canConvene,
  reload,
}: {
  meeting: BoardMeeting;
  canConvene: boolean;
  reload: () => void;
}) {
  const [proposedAt, setProposedAt] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const perform = async (path: string, body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: 'POST', body });
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Title small>{meeting.title}</Title>
          <Muted>{meeting.agenda}</Muted>
          <Muted>
            Ответили {meeting.respondedCount}/{meeting.participantCount} · согласились{' '}
            {meeting.agreedCount}
          </Muted>
          {meeting.consensusDate && <Muted>Согласовано: {formatDate(meeting.consensusDate)}</Muted>}
          {meeting.scheduledAt && <Muted>Заседание: {formatDate(meeting.scheduledAt)}</Muted>}
          {meeting.place && <Muted>Место: {meeting.place}</Muted>}
        </View>
        <Chip>{meeting.status}</Chip>
      </View>
      {error && <ErrorText>{error}</ErrorText>}

      {meeting.status === 'SCHEDULING' && canConvene && (
        <View style={styles.actions}>
          <Button
            title="Согласен с датой"
            variant="secondary"
            loading={busy}
            onPress={() =>
              void perform(`/board-meetings/${meeting.id}/responses`, {
                type: 'CONFIRM',
                agreedToAt: meeting.currentCandidateAt
                  ? new Date(meeting.currentCandidateAt).toISOString()
                  : null,
                proposedAt: null,
                comment: null,
              })
            }
          />
          <Field
            label="Предложить другую дату (ГГГГ-ММ-ДДTЧЧ:ММ)"
            value={proposedAt}
            onChangeText={setProposedAt}
          />
          <Button
            title="Предложить дату"
            variant="secondary"
            loading={busy}
            onPress={() =>
              void perform(`/board-meetings/${meeting.id}/responses`, {
                type: 'PROPOSE_DATE',
                agreedToAt: null,
                proposedAt: proposedAt ? new Date(proposedAt).toISOString() : null,
                comment: null,
              })
            }
          />
        </View>
      )}

      {meeting.status === 'AGREED' && canConvene && (
        <View style={styles.actions}>
          <Field
            label="Дата и время (ГГГГ-ММ-ДДTЧЧ:ММ)"
            value={scheduledAt}
            onChangeText={setScheduledAt}
          />
          <Field label="Место" value={place} onChangeText={setPlace} />
          <Button
            title="Назначить заседание"
            loading={busy}
            onPress={() =>
              void perform(`/board-meetings/${meeting.id}/schedule`, {
                scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
                place,
              })
            }
          />
        </View>
      )}

      {meeting.status === 'SCHEDULED' && canConvene && (
        <Button
          title="Отметить состоявшимся"
          loading={busy}
          onPress={() => void perform(`/board-meetings/${meeting.id}/hold`, {})}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingTop: 28, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  actions: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.line },
});
