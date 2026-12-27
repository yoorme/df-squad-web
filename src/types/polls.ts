export type PollSlot = { date: string; time: string | null };
export type PollSummaryOption = PollSlot & { votes: number };

export type PollSummary = {
  id: string;
  title: string;
  createdAt: string;
  closedAt: string | null;
  isArchived: boolean;
  creator: string;
  participantCount: number;
  optionCount: number;
  voted: boolean;
  options: PollSummaryOption[];
};

export type PollOption = PollSlot & {
  id: string;
  selected: boolean;
  voters: { id: string; nickname: string }[];
};
export type PollDetail = Omit<PollSummary, "options"> & { options: PollOption[] };
