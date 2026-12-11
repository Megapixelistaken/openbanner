/** Shapes returned by the API. */
export interface Channel {
  id: string;
  youtubeChannelId: string;
  title: string;
  thumbnail: string | null;
  /** Rounded by YouTube to three significant figures. Null if unavailable. */
  subscriberCount: number | null;
  statsFetchedAt: number | null;
  canPublish: boolean;
}

export interface OverlayRecord {
  id: string;
  name: string;
  sourceId: string | null;
  token: string;
  url: string;
  enabled: boolean;
  goalId: string;
  width: number;
  height: number;
}

export interface GoalRecord {
  id: string;
  name: string;
  current: number;
  target: number;
  mode: 'manual' | 'youtube';
  channelId: string | null;
  updatedAt: number;
}

export interface Automation {
  id: string;
  channelId: string;
  designId: string;
  intervalMinutes: number;
  enabled: boolean;
  status: string;
  lastAttempt: number | null;
  lastSuccess: number | null;
  nextRun: number | null;
  error: string | null;
}

export interface UpdateEntry {
  id: number;
  channelId: string;
  status: 'success' | 'failed';
  source: 'manual' | 'auto';
  message: string | null;
  createdAt: number;
}
