export const HOME_ASSISTANT_ACTIONS: readonly [
  "turn_on",
  "turn_off",
  "activate",
  "open",
  "close",
  "acknowledge",
];

export type HomeAssistantAction = (typeof HOME_ASSISTANT_ACTIONS)[number];
export type HomeAssistantDomain =
  | "light"
  | "scene"
  | "cover"
  | "sensor"
  | "binary_sensor"
  | "alert";

export type HomeAssistantEntity = {
  id: string;
  domain: HomeAssistantDomain;
  name: string;
  state: string;
  stateLabel: string;
  detail: string | null;
  available: boolean;
  actions: HomeAssistantAction[];
};

export type HomeAssistantSnapshot = {
  configured: boolean;
  connected: boolean;
  entities: HomeAssistantEntity[];
  updatedAt: string | null;
};

export type HomeAssistantConfig = {
  apiUrl: string;
  accessToken: string;
  entityIds: readonly string[];
};


export function normalizeHomeAssistantEntityIds(values: readonly string[]): string[];
export function createHomeAssistantClient(config: HomeAssistantConfig, request?: typeof fetch,
  ErrorType?: new (message: string, status?: number, code?: string) => Error): {
  configured: boolean;
  entityIds: string[];
  snapshot(): Promise<HomeAssistantSnapshot>;
  execute(entityId: string, action: HomeAssistantAction): Promise<{ok: true; entityId: string; action: HomeAssistantAction}>;
};
