import { Client } from '@xhayper/discord-rpc';
import { StatusPayload } from '../shared/types';

type StatusCb = (s: StatusPayload) => void;

let client: Client | null = null;
let clientId = '';
let statusCb: StatusCb = () => {};
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let currentActivity: Record<string, unknown> | null = null;
/** what the window was told when Discord answered; set only while connected */
let online: StatusPayload | null = null;

let reconnectMs = 5000;
/** Discord's close code for an id it doesn't know */
const INVALID_CLIENT_ID = 4000;
export const NO_ID = 'No Application ID yet';

/** `retryMs` is shortened in tests. */
export function initRpc(cb: StatusCb, retryMs = reconnectMs): void {
  statusCb = cb;
  reconnectMs = retryMs;
}

function clearReconnect(): void {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
}

/** Parts of the library's transport that its types keep to themselves. */
interface Wire {
  socket?: NodeJS.EventEmitter;
  heartbeatTimer?: ReturnType<typeof setInterval>;
  timeoutTimer?: ReturnType<typeof setTimeout>;
}
const wire = (c: Client) => c.transport as unknown as Wire;

/** Lets go of the connection. Its late events no longer count, see `lost`. */
function drop(): void {
  const c = client;
  client = null;
  online = null;
  if (!c) return;
  // When Discord hung up first, the library leaves these running.
  clearInterval(wire(c).heartbeatTimer);
  clearTimeout(wire(c).timeoutTimer);
  void c.destroy().catch(() => {});
}

export function setClientId(id: string): void {
  const next = id.trim();
  if (next === clientId && client) return;
  clientId = next;
  restart();
}

export function restart(): void {
  void connect();
}

/** For quitting, and for tests. */
export function stopRpc(): void {
  clientId = '';
  clearReconnect();
  drop();
}

async function connect(): Promise<void> {
  clearReconnect();
  drop();
  if (!clientId) {
    statusCb({ state: 'disconnected', error: NO_ID });
    return;
  }
  statusCb({ state: 'connecting' });

  const c = new Client({ clientId });
  client = c;

  const lost = (error: string, again = true) => {
    if (client !== c) return;
    drop();
    statusCb({ state: 'disconnected', error });
    if (again) reconnectTimer = setTimeout(() => void connect(), reconnectMs);
  };

  c.transport.on('open', () => {
    // The library stops listening for errors once it is connected, and an unheard one ends the app.
    wire(c).socket?.on('error', () => {});
    // It also says nothing when Discord itself closes the connection.
    wire(c).socket?.on('close', () => lost('Discord disconnected'));
  });
  // Before the library's own listener, which throws the reason away.
  c.transport.prependListener('close', (reason?: unknown) => {
    const unknownId = (reason as { code?: number } | undefined)?.code === INVALID_CLIENT_ID;
    if (unknownId) lost('Unknown Application ID', false);
    else lost('Discord disconnected');
  });

  c.on('ready', () => {
    if (client !== c) return;
    const user = c.user;
    const userTag = user?.username
      ? user.discriminator && user.discriminator !== '0'
        ? `${user.username}#${user.discriminator}`
        : user.username
      : undefined;
    online = { state: 'connected', userTag, appName: c.application?.name };
    statusCb(online);
    if (currentActivity) void send(currentActivity);
  });

  try {
    await c.login();
  } catch (e) {
    lost((e as Error)?.message || 'Discord not running');
  }
}

async function send(activity: Record<string, unknown> | null): Promise<void> {
  const c = client;
  if (!c || !online) return;
  let error: string | undefined;
  try {
    if (activity) await c.user?.setActivity(activity);
    else await c.user?.clearActivity();
  } catch (e) {
    console.error('[rpc] refused', e);
    error = (e as Error)?.message || 'no reason given';
  }
  if (client !== c || !online || online.error === error) return;
  online = { ...online, error };
  statusCb(online);
}

export function setActivity(activity: Record<string, unknown>): Promise<void> {
  currentActivity = activity;
  return send(activity);
}

export function clearActivity(): Promise<void> {
  currentActivity = null;
  return send(null);
}
