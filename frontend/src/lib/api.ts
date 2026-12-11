import { useAuth } from '@clerk/expo';
import Constants from 'expo-constants';
import { useCallback } from 'react';

const ENV_URL = process.env.EXPO_PUBLIC_API_URL;

// in dev the phone loads the app from metro on the laptop, so the laptop's current LAN ip is known.
// if the .env points at a local ip that's gone stale (switched wifi / hotspot), use metro's instead.
// a tunnel or deployed url in .env is left alone
const isLanHost = (host: string) => /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host);

function pickApiUrl() {
  const metroHost = __DEV__ ? Constants.expoConfig?.hostUri?.split(':')[0] : undefined;
  const fromMetro = metroHost && isLanHost(metroHost) ? `http://${metroHost}:8000` : undefined;
  if (!ENV_URL) return fromMetro ?? 'http://localhost:8000';
  const envHost = ENV_URL.replace(/^https?:\/\//, '').split(/[:/]/)[0];
  if (fromMetro && isLanHost(envHost) && envHost !== metroHost) return fromMetro;
  return ENV_URL;
}

const API_URL = pickApiUrl();
// give up instead of spinning forever when the server or tunnel doesn't answer
const TIMEOUT_MS = 20_000;

// the last few request logs, kept in the app so they can be shown on screen when dev tools aren't open
const recent: string[] = [];
export const recentLogs = () => [...recent];

// request logs: metro terminal in dev builds, and the in-app list above
function log(message: string, error?: unknown) {
  const detail = error === undefined ? '' : ` | ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
  recent.push(`${new Date().toLocaleTimeString()} ${message}${detail}`);
  if (recent.length > 40) recent.shift();
  if (!__DEV__) return;
  if (error === undefined) console.log(`[api] ${message}`);
  else console.warn(`[api] ${message}${detail}`);
}

log(API_URL === ENV_URL ? `server is ${API_URL}` : `server is ${API_URL} (from metro's address, .env has ${ENV_URL ?? 'nothing'})`);

// thrown when the request never got an answer, so useRequest can say why
class NetworkError extends Error {
  constructor(readonly timedOut: boolean, cause: unknown) {
    super(timedOut ? 'timed out' : 'network error', { cause });
  }
}

/**
 * Returns a fetch function that calls the FastAPI backend with the signed-in user's Clerk token.
 * Usage: const api = useApi(); const res = await api('/me');
 */
export function useApi() {
  const { getToken } = useAuth();

  return useCallback(
    async (path: string, init: RequestInit = {}) => {
      const label = `${init.method ?? 'GET'} ${path}`;
      const started = Date.now();
      const elapsed = () => `${Date.now() - started}ms`;

      // clerk refreshes the token over the network, so this can fail on its own after a long session
      let token: string | null;
      try {
        token = await getToken();
      } catch (e) {
        log(`${label}: couldn't get a sign-in token from Clerk after ${elapsed()}`, e);
        throw new ApiError('Couldn’t refresh your sign-in. Check your connection, or sign out and back in.');
      }
      if (!token) log(`${label}: no sign-in token, sending without one`);

      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetch(`${API_URL}${path}`, { ...init, headers, signal: init.signal ?? controller.signal });
        log(`${label} -> ${res.status} in ${elapsed()}`);
        return res;
      } catch (e) {
        const timedOut = controller.signal.aborted;
        log(`${label} to ${API_URL} failed after ${elapsed()} (${timedOut ? 'no answer, timed out' : 'network error'})`, e);
        throw new NetworkError(timedOut, e);
      } finally {
        clearTimeout(timer);
      }
    },
    [getToken],
  );
}

// shapes shared by the backend models (backend/models.py)
export type DayOfWeek = 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
export type ApiLocation = { address: string; latitude?: number | null; longitude?: number | null; placeId?: string | null };
export type ApiWindow = { dayOfWeek: DayOfWeek; startTime: string; endTime: string };

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

async function readError(res: Response) {
  if (res.status === 401) return 'The server couldn’t verify your sign-in. Try signing out and back in.';
  try {
    const body = await res.json();
    if (typeof body?.detail === 'string') return body.detail;
  } catch {
    // not json, fall back to the messages below
  }
  if (res.status === 422) return 'Some of the details aren’t valid. Check them and try again.';
  return `Something went wrong on the server (error ${res.status}).`;
}

export const jsonHeaders = { 'Content-Type': 'application/json' };

function unreachable(e: NetworkError) {
  return new ApiError(e.timedOut
    ? 'The Schedoro server took too long to answer. Check that it’s running and try again.'
    : 'Can’t reach the Schedoro server. Check your connection and try again.');
}

/**
 * Like useApi, but throws an ApiError with a message the app can show if the request fails.
 * Usage: const request = useRequest(); const res = await request('/teams');
 */
export function useRequest() {
  const api = useApi();

  return useCallback(
    async (path: string, init?: RequestInit) => {
      let res: Response;
      try {
        res = await api(path, init);
      } catch (e) {
        if (!(e instanceof NetworkError)) throw e;
        // a plain read is safe to try once more, the first request after waking up sometimes drops
        if (!e.timedOut && (init?.method ?? 'GET') === 'GET') {
          log(`retrying GET ${path} once`);
          await new Promise((resolve) => setTimeout(resolve, 1500));
          try {
            res = await api(path, init);
          } catch (retry) {
            if (!(retry instanceof NetworkError)) throw retry;
            throw unreachable(retry);
          }
        } else {
          throw unreachable(e);
        }
      }
      if (!res.ok) throw new ApiError(await readError(res), res.status);
      return res;
    },
    [api],
  );
}

/**
 * useRequest for routes under /teams/{teamId}/{resource}.
 * Usage: const request = useTeamApi(teamId, 'jobs'); await request('/123');
 */
export function useTeamApi(teamId: string | undefined, resource: 'jobs' | 'members') {
  const request = useRequest();

  return useCallback(
    async (path = '', init?: RequestInit) => {
      if (!teamId) throw new ApiError('Pick a team first.');
      return request(`/teams/${encodeURIComponent(teamId)}/${resource}${path}`, init);
    },
    [request, teamId, resource],
  );
}
