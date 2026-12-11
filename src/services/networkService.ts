import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { ConnectionStatusInfo } from '../types/router';

const PRIMARY_CHECK_URL = 'https://1.1.1';
const FALLBACK_CHECK_URL = 'https://1.1.1.1/cdn-cgi/trace';
const REQUEST_TIMEOUT_MS = 5000;

export async function checkInternetConnection(): Promise<ConnectionStatusInfo> {
  const startedAt = performance.now();
  const timestamp = new Date().toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  if (Capacitor.isNativePlatform()) {
    try {
      const response = await CapacitorHttp.get({
        url: PRIMARY_CHECK_URL,
        connectTimeout: REQUEST_TIMEOUT_MS,
        readTimeout: REQUEST_TIMEOUT_MS,
      });

      if (response.status >= 200 && response.status < 500) {
        return {
          state: 'online',
          checkedAt: timestamp,
          latencyMs: Math.round(performance.now() - startedAt),
          targetUrl: PRIMARY_CHECK_URL,
          errorDetail: null,
        };
      }
    } catch {
      // Try 1.1.1.1 if strict Android HttpURLConnection rejects shorthand 1.1.1
      try {
        const fallbackResponse = await CapacitorHttp.get({
          url: FALLBACK_CHECK_URL,
          connectTimeout: REQUEST_TIMEOUT_MS,
          readTimeout: REQUEST_TIMEOUT_MS,
        });

        if (fallbackResponse.status >= 200 && fallbackResponse.status < 500) {
          return {
            state: 'online',
            checkedAt: timestamp,
            latencyMs: Math.round(performance.now() - startedAt),
            targetUrl: 'https://1.1.1.1',
            errorDetail: null,
          };
        }
      } catch (err) {
        return {
          state: 'offline',
          checkedAt: timestamp,
          latencyMs: null,
          targetUrl: PRIMARY_CHECK_URL,
          errorDetail: err instanceof Error ? err.message : 'Dış ağa erişilemedi',
        };
      }
    }
  }

  // Web environment fallback: probe https://1.1.1 (with CORS-safe no-cors probe if CapacitorHttp hits browser CORS)
  try {
    const res = await CapacitorHttp.get({
      url: PRIMARY_CHECK_URL,
      connectTimeout: REQUEST_TIMEOUT_MS,
      readTimeout: REQUEST_TIMEOUT_MS,
    });
    if (res.status >= 200 && res.status < 500) {
      return {
        state: 'online',
        checkedAt: timestamp,
        latencyMs: Math.round(performance.now() - startedAt),
        targetUrl: PRIMARY_CHECK_URL,
        errorDetail: null,
      };
    }
  } catch {
    // Expected in browser due to CORS on 1.1.1; probe reachability via no-cors fetch
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    await fetch(PRIMARY_CHECK_URL, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);

    return {
      state: 'online',
      checkedAt: timestamp,
      latencyMs: Math.round(performance.now() - startedAt),
      targetUrl: PRIMARY_CHECK_URL,
      errorDetail: null,
    };
  } catch {
    window.clearTimeout(timeoutId);

    try {
      const fallbackController = new AbortController();
      const fallbackTimer = window.setTimeout(
        () => fallbackController.abort(),
        REQUEST_TIMEOUT_MS
      );
      await fetch(FALLBACK_CHECK_URL, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: fallbackController.signal,
      });
      window.clearTimeout(fallbackTimer);

      return {
        state: 'online',
        checkedAt: timestamp,
        latencyMs: Math.round(performance.now() - startedAt),
        targetUrl: 'https://1.1.1.1',
        errorDetail: null,
      };
    } catch {
      return {
        state: 'offline',
        checkedAt: timestamp,
        latencyMs: null,
        targetUrl: PRIMARY_CHECK_URL,
        errorDetail: 'Dış ağ yanıt vermiyor',
      };
    }
  }
}
