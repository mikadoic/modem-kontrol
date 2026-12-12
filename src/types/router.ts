export type RouterModel = 'zte_h298a' | 'tplink_w8961n';

export interface RouterModelOption {
  id: RouterModel;
  shortLabel: string;
  label: string;
  firmwareLabel: string;
}

export const ROUTER_MODEL_OPTIONS: RouterModelOption[] = [
  {
    id: 'zte_h298a',
    shortLabel: 'ZTE H298A',
    label: 'ZTE ZXHN H298A (TTN.27)',
    firmwareLabel: 'TTN.27 XML',
  },
  {
    id: 'tplink_w8961n',
    shortLabel: 'TP-Link TD-W8961N',
    label: 'TP-Link (TD-W8961N - rpSys)',
    firmwareLabel: 'rpSys / Login_Form',
  },
];

export function getRouterModelOption(model: RouterModel): RouterModelOption {
  return ROUTER_MODEL_OPTIONS.find((item) => item.id === model) ?? ROUTER_MODEL_OPTIONS[0];
}

export interface RouterSettings {
  model: RouterModel;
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

export type LiveStepNumber = 1 | 2 | 3 | 4;

export interface LiveAutomationState {
  isOpen: boolean;
  currentStep: 0 | LiveStepNumber;
  currentUrl: string;
  statusLine: string;
  errorMessage: string | null;
  isCompleted: boolean;
  isNativeWebView: boolean;
}
