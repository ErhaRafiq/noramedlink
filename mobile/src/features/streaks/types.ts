export type Level = { level: number; floor: number; next: number | null; to_next: number | null; progress: number };
export type Day = { date: string; label: string; kept: boolean; today: boolean };
export type BadgeInfo = { id: string; name: string; earned: boolean; earned_at: string | null };

export type Award = {
  points_awarded: number;
  events: { type: string; points: number }[];
  score: number;
  level: Level;
  level_up: boolean;
  new_badges: string[];
  streak?: { current: number; best: number; freezes: number };
  milestone?: boolean;
  reward?: { kind: "points" | "freeze"; points: number };
  morning?: boolean;
  on_time?: boolean;
  full_day?: boolean;
};

export type NextVisit = {
  id: number;
  doctor_id: number | null;
  doctor_name: string;
  date: string;
  mode: string;
  reason: string | null;
  checked_in: boolean;
  can_check_in: boolean;
  check_in_opens: string;
  check_in_closes: string;
  points: number;
  morning: boolean;
  seconds_until: number;
};

export type PatientStreaks =
  | { available: false }
  | {
      available: true;
      score: number;
      level: Level;
      streak: { current: number; best: number; freezes: number };
      week: Day[];
      next_visit: NextVisit | null;
      badges: BadgeInfo[];
    };

export type QueueItem = {
  id: number;
  date: string;
  patient_id: number;
  patient_first_name: string;
  reason: string | null;
  mode: string;
  state: "waiting" | "in_progress" | "done" | "no_show";
  started_at: string | null;
  can_start: boolean;
  start_points: number;
};

export type DoctorStreaks =
  | { available: false }
  | {
      available: true;
      score: number;
      level: Level & { name: string };
      next_level_name: string | null;
      level_names: string[];
      clinic_streak: { current: number; best: number };
      patients_seen: number;
      day: { total: number; seen: number; to_go: number };
      queue: QueueItem[];
      week: Day[];
      badges: BadgeInfo[];
      leaderboard: {
        opted_in: boolean;
        rows: { rank: number; name: string; streak: number; points: number; is_me: boolean }[];
      };
    };
