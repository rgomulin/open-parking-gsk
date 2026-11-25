import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type {
  BoardMeetingEvidencePackage,
  EvidencePackage,
  MemberEvidencePackage,
} from '@gsk/shared';

/** pdfmake с шрифтами грузится только при генерации PDF, не в стартовом бандле. */
async function loadPdfMake() {
  const [pdfMake, fontsModule] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  const fonts = (fontsModule as { default?: unknown }).default ?? fontsModule;
  Object.assign(pdfMake, { vfs: fonts });
  return pdfMake;
}

const styles = {
  title: { fontSize: 18, bold: true, margin: [0, 0, 0, 4] as [number, number, number, number] },
  subtitle: { fontSize: 10, color: '#666666', margin: [0, 0, 0, 10] as [number, number, number, number] },
  h2: { fontSize: 13, bold: true, margin: [0, 12, 0, 5] as [number, number, number, number] },
  warn: {
    fontSize: 9,
    color: '#8a5a00',
    fillColor: '#fff7e6',
    margin: [0, 0, 0, 8] as [number, number, number, number],
    padding: [6, 6, 6, 6] as [number, number, number, number],
  },
  small: { fontSize: 9, color: '#444444' },
  cell: { fontSize: 8 },
};

function short(value: string | null | undefined, max = 28): string {
  if (!value) return '—';
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function date(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function table(header: string[], rows: string[][]): Content {
  return {
    table: {
      headerRows: 1,
      widths: Array.from({ length: header.length }, () => '*'),
      body: [header, ...rows],
    },
    style: 'cell',
  };
}

function footer(text: string) {
  return (currentPage: number, pageCount: number): Content => ({
    text: `${text} · стр. ${currentPage} из ${pageCount}`,
    alignment: 'center',
    fontSize: 8,
    color: '#888888',
  });
}

function baseDoc(
  title: string,
  subtitle: string,
  disclaimer: string,
  body: Content[],
  footerText: string,
): TDocumentDefinitions {
  return {
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 36],
    info: { title },
    content: [
      { text: title, style: 'title' },
      { text: subtitle, style: 'subtitle' },
      { text: disclaimer, style: 'warn' },
      ...body,
    ],
    footer: footer(footerText),
    styles,
  };
}

function quorumRows(quorum: {
  totalWeight: number;
  votedWeight: number;
  quorumPercent: number;
  reached: boolean;
}): string[][] {
  return [
    ['Общий вес голосов', String(quorum.totalWeight)],
    ['Приняло участие', String(quorum.votedWeight)],
    ['Порог кворума', `${quorum.quorumPercent}%`],
    ['Кворум', quorum.reached ? 'достигнут' : 'не достигнут'],
  ];
}

export function memberEvidencePdf(pkg: MemberEvidencePackage): TDocumentDefinitions {
  const body: Content[] = [
    { text: 'Сведения о голосовании', style: 'h2' },
    table(
      ['Поле', 'Значение'],
      [
        ['Наименование', pkg.poll.title],
        ['Форма', 'заочная, с электронными техническими средствами'],
        ['Круг голосующих', pkg.poll.voterScope === 'MEMBERS_ONLY' ? 'только члены ГСК' : 'все собственники'],
        ['Период', `${date(pkg.poll.startsAt)} — ${date(pkg.poll.endsAt)}`],
        ['Сформирован', date(pkg.generatedAt)],
      ],
    ),
    { text: 'Итоги голосования', style: 'h2' },
    ...pkg.questions.map(
      (question): Content => ({
        stack: [
          { text: question.text, style: 'small', margin: [0, 4, 0, 2] as [number, number, number, number] },
          table(
            ['Вариант', 'Голосов', 'Вес'],
            question.options.map((option) => [
              option.text,
              String(option.voteCount),
              String(option.weight),
            ]),
          ),
        ],
      }),
    ),
    { text: 'Кворум', style: 'h2' },
    table(['Показатель', 'Значение'], quorumRows(pkg.quorum)),
    { text: 'Мои бюллетени', style: 'h2' },
    pkg.myBallots.length
      ? table(
          ['Вопрос', 'Вариант', 'Место', 'Вес', 'Дата', 'Хеш', 'Проверка'],
          pkg.myBallots.map((ballot) => [
            short(ballot.questionText, 34),
            ballot.optionText,
            ballot.spotNumber,
            String(ballot.weight),
            date(ballot.votedAt),
            short(ballot.ballotHash, 16),
            ballot.verificationMode,
          ]),
        )
      : { text: 'Вы не принимали участие в этом голосовании.', style: 'small' },
    { text: 'Проект протокола', style: 'h2' },
    { text: pkg.protocolText, style: 'small' },
  ];

  return baseDoc(
    'Пакет доказательств пайщика',
    `${pkg.poll.title} · ${date(pkg.generatedAt)}`,
    pkg.disclaimer,
    body,
    'Личный кабинет ГСК — пакет пайщика',
  );
}

export function fullEvidencePdf(pkg: EvidencePackage): TDocumentDefinitions {
  const body: Content[] = [
    { text: 'Сведения о голосовании', style: 'h2' },
    table(
      ['Поле', 'Значение'],
      [
        ['Наименование', pkg.poll.title],
        ['Статус', pkg.poll.status],
        ['Круг голосующих', pkg.poll.voterScope === 'MEMBERS_ONLY' ? 'только члены ГСК' : 'все собственники'],
        ['Период', `${date(pkg.poll.startsAt)} — ${date(pkg.poll.endsAt)}`],
        ['Сформирован', date(pkg.generatedAt)],
      ],
    ),
    { text: 'Кворум', style: 'h2' },
    table(['Показатель', 'Значение'], quorumRows(pkg.quorum)),
    { text: 'Бюллетени с подписями', style: 'h2' },
    pkg.ballots.length
      ? table(
          ['Место', 'Владелец', 'Голосующий', 'Вариант', 'Вес', 'Хеш', 'Подпись', 'Режим'],
          pkg.ballots.map((ballot) => [
            ballot.spotNumber,
            ballot.ownerName,
            ballot.voterName,
            ballot.optionText,
            String(ballot.weight),
            short(ballot.ballotHash, 14),
            ballot.isVerified ? 'проверена' : 'нет',
            ballot.verificationMode,
          ]),
        )
      : { text: 'Бюллетеней пока нет.', style: 'small' },
    { text: 'Журнал аудита', style: 'h2' },
    table(
      ['Время', 'Событие', 'Детали', 'Хеш'],
      pkg.audit.map((log) => [
        date(log.createdAt),
        log.action,
        short(log.detail, 40),
        short(log.ballotHash, 14),
      ]),
    ),
    { text: 'Проект протокола', style: 'h2' },
    { text: pkg.protocolText, style: 'small' },
  ];

  return baseDoc(
    'Полный пакет доказательств',
    `${pkg.poll.title} · ${date(pkg.generatedAt)}`,
    pkg.disclaimer,
    body,
    'Личный кабинет ГСК — полный пакет (правление/администратор)',
  );
}

export function boardMeetingEvidencePdf(pkg: BoardMeetingEvidencePackage): TDocumentDefinitions {
  const rows = pkg.participants.map((participant) => [
    participant.fullName,
    participant.role,
    participant.isMember ? 'член ГСК' : 'не член',
    participant.response
      ? participant.response.type === 'CONFIRM'
        ? 'подтвердил'
        : `предложил ${date(participant.response.proposedAt ?? pkg.generatedAt)}`
      : 'нет ответа',
  ]);
  const body: Content[] = [
    { text: 'Сведения о заседании', style: 'h2' },
    table(
      ['Поле', 'Значение'],
      [
        ['Тема', pkg.meeting.title],
        ['Повестка', pkg.meeting.agenda],
        ['Инициатор', pkg.meeting.createdBy],
        ['Предложенная дата', pkg.meeting.proposedAt ? date(pkg.meeting.proposedAt) : '—'],
        ['Дата, достигнутая согласием', pkg.meeting.consensusDate ? date(pkg.meeting.consensusDate) : '—'],
        ['Согласованное время', pkg.meeting.scheduledAt ? date(pkg.meeting.scheduledAt) : '—'],
        ['Место', pkg.meeting.place ?? '—'],
        ['Секретарь', pkg.meeting.secretary ?? 'не назначен'],
        ['Статус', pkg.meeting.status],
        ['Сформирован', date(pkg.generatedAt)],
      ],
    ),
    { text: 'Участники и ответы', style: 'h2' },
    table(['ФИО', 'Роль', 'Членство', 'Ответ'], rows),
    { text: 'Документы заседания', style: 'h2' },
    pkg.documents.length
      ? table(
          ['Документ', 'Загрузил', 'Ссылка', 'Дата'],
          pkg.documents.map((document) => [
            document.title,
            document.uploadedBy,
            short(document.fileUrl, 40),
            date(document.createdAt),
          ]),
        )
      : { text: 'Документы ещё не загружены.', style: 'small' },
    { text: 'Проект протокола', style: 'h2' },
    { text: pkg.protocolText, style: 'small' },
  ];

  return baseDoc(
    'Пакет доказательств заседания правления',
    `${pkg.meeting.title} · ${date(pkg.generatedAt)}`,
    pkg.disclaimer,
    body,
    'Личный кабинет ГСК — заседание правления',
  );
}

export async function openPdf(doc: TDocumentDefinitions): Promise<void> {
  const pdfMake = await loadPdfMake();
  pdfMake.createPdf(doc).open();
}

export async function downloadPdf(doc: TDocumentDefinitions, filename: string): Promise<void> {
  const pdfMake = await loadPdfMake();
  pdfMake.createPdf(doc).download(filename);
}

export async function pdfBlob(doc: TDocumentDefinitions): Promise<Blob> {
  const pdfMake = await loadPdfMake();
  return new Promise((resolve) => {
    pdfMake.createPdf(doc).getBlob(resolve);
  });
}
