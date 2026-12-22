export interface HighlightSolve {
  name: string;
  handle: string;
  total_solved: number;
  contests_in_week: number;
}
export interface HighlightDebut {
  name: string;
  handle: string;
  contest_name: string;
  new_rating: number;
}
export interface HighlightGain {
  name: string;
  handle: string;
  net_delta: number;
  latest_rating: number;
  contests_in_week: number;
}
export interface HighlightQuestionSolve {
  person_id?: number;
  name: string;
  handle: string;
  weekly_solved: number;
  lifetime_solved: number;
}
export interface TopQuestionRow {
  id: number;
  name: string;
  weekly_solved: number;
  lifetime_solved: number;
  platforms?: string[];
}
export interface PlatformData {
  label: string;
  most_correct: HighlightSolve[];
  most_questions_weekly?: HighlightQuestionSolve[];
  first_contest: HighlightDebut[];
  max_gain: HighlightGain[];
  contest_count: number;
}
export interface ShameRow {
  id: number;
  name: string;
  weeks_mia: number;
  handles: string;
}
export interface WeekContest {
  person_id?: number;
  name: string;
  platform: string;
  handle: string;
  contest_name: string;
  old_rating?: number | null;
  new_rating: number | null;
  rating_delta: number | null;
  problems_solved: number | null;
  contest_index: number;
}
export interface Person {
  id: number;
  name: string;
  user_id?: string;
  username?: string;
  codeforces: string;
  leetcode: string;
  codechef: string;
  atcoder: string;
  hackerrank: string;
}
export interface DashboardData {
  week_label: string;
  weeks_ago: number;
  platforms: Record<string, PlatformData>;
  top_questions_weekly?: TopQuestionRow[];
  wall_of_shame: ShameRow[];
  week_contests: WeekContest[];
  people: Person[];
}

export interface PersonContest {
  platform: string;
  handle: string;
  contest_name: string;
  contest_ts: number;
  contest_index: number;
  old_rating: number | null;
  new_rating: number | null;
  rating_delta: number | null;
  problems_solved: number | null;
  rank: number | null;
}

export interface PersonPlatformSummary {
  label: string;
  handle: string;
  linked: boolean;
  contests: number;
  latest_rating: number | null;
  peak_rating: number | null;
  net_delta: number;
  total_solved: number;
  weekly_solved?: number;
  lifetime_solved?: number;
}

export interface PersonProfile {
  person: Person & {
    created_at?: string;
    college?: string;
    linkedin?: string;
    bio?: string;
  };
  platform_summary: Record<string, PersonPlatformSummary>;
  totals: {
    contests: number;
    total_solved: number;
    weekly_questions?: number;
    lifetime_questions?: number;
    peak_rating: number;
    net_delta: number;
  };
  contests: PersonContest[];
  api_profile?: Record<string, Record<string, unknown>>;
}
