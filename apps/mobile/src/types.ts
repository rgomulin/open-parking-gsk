/** Локальные view-типы для экранов, которых нет в @gsk/shared. */

export interface PollOption {
  id: string;
  text: string;
}

export interface PollQuestion {
  id: string;
  text: string;
  order: number;
  options: PollOption[];
}

export interface Poll {
  id: string;
  title: string;
  description: string | null;
  voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY';
  quorumPercent: string;
  status: string;
  startsAt: string;
  endsAt: string;
  questions: PollQuestion[];
  _count: { votes: number };
  hasVoted?: boolean;
}

export interface BoardMeeting {
  id: string;
  title: string;
  agenda: string;
  status: 'SCHEDULING' | 'AGREED' | 'SCHEDULED' | 'HELD' | 'CANCELLED';
  proposedAt: string | null;
  currentCandidateAt: string | null;
  consensusDate: string | null;
  scheduledAt: string | null;
  place: string | null;
  respondedCount: number;
  participantCount: number;
  agreedCount: number;
  createdAt: string;
  createdBy: { fullName: string };
}
