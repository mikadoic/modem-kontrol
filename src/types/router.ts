export interface RouterSettings {
  ipAddress: string;
  username: string;
  password: string;
}

export type ThemeMode = 'light' | 'dark';

export type ConnectionState = 'checking' | 'online' | 'offline';

export interface ConnectionStatusInfo {
  state: ConnectionState;
  checkedAt: string | null;
  latencyMs: number | null;
  targetUrl: string;
  errorDetail: string | null;
}

export type RebootStage =
  | 'idle'
  | 'fetching_login_token'
  | 'authenticating'
  | 'fetching_session_token'
  | 'sending_reboot'
  | 'countdown'
  | 'completed'
  | 'error';

export interface RebootProcessState {
  stage: RebootStage;
  stageMessage: string;
  errorMessage: string | null;
  secondsRemaining: number;
}
