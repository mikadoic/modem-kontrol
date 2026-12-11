import { Capacitor, CapacitorHttp, HttpResponse } from '@capacitor/core';
import { RebootStage, RouterSettings } from '../types/router';
import { sha256Hex } from '../utils/crypto';
import { normalizeRouterHost } from '../utils/storage';

export interface RebootProgressCallback {
  (stage: RebootStage, message: string): void;
}

const HTTP_TIMEOUT_MS = 10000;

function extractCookiesFromHeaders(headers: Record<string, string> | undefined): string {
  if (!headers) return '';
  const cookieValues: string[] = [];

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'set-cookie' && value) {
      const parts = value.split(/,(?=[^;]+=[^;]+)/);
      for (const part of parts) {
        const pair = part.split(';')[0]?.trim();
        if (pair) {
          cookieValues.push(pair);
        }
      }
    }
  }
  return cookieValues.join('; ');
}

function mergeCookies(existing: string, incoming: string): string {
  if (!incoming) return existing;
  if (!existing) return incoming;

  const map = new Map<string, string>();
  for (const entry of [...existing.split(';'), ...incoming.split(';')]) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      map.set(trimmed.slice(0, eqIndex).trim(), trimmed.slice(eqIndex + 1).trim());
    }
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function toResponseText(response: HttpResponse): string {
  if (typeof response.data === 'string') {
    return response.data;
  }
  if (response.data == null) {
    return '';
  }
  try {
    return JSON.stringify(response.data);
  } catch {
    return String(response.data);
  }
}

export function extractFrmLoginToken(html: string): string | null {
  const patterns = [
    /getObj\(["']Frm_Logintoken["']\)\.value\s*=\s*["']([^"']+)["']/i,
    /setValue\(["']Frm_Logintoken["']\s*,\s*["']([^"']+)["']\)/i,
    /<input[^>]*name=["']Frm_Logintoken["'][^>]*value=["']([^"']+)["']/i,
    /<input[^>]*value=["']([^"']+)["'][^>]*name=["']Frm_Logintoken["']/i,
    /Frm_Logintoken["']?\s*(?:value\s*=|=|:|,)\s*["']([a-zA-Z0-9_-]+)["']/i,
    /Frm_Logintoken\s*=\s*["']?([a-zA-Z0-9_-]+)["']?/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

export function extractSessionToken(html: string): string | null {
  const patterns = [
    /var\s+_sessionTOKEN\s*=\s*["']([^"']+)["']/i,
    /getObj\(["']_sessionTOKEN["']\)\.value\s*=\s*["']([^"']+)["']/i,
    /<input[^>]*name=["']_sessionTOKEN["'][^>]*value=["']([^"']+)["']/i,
    /<input[^>]*value=["']([^"']+)["'][^>]*name=["']_sessionTOKEN["']/i,
    /_sessionTOKEN["']?\s*(?:value\s*=|=|:|,)\s*["']([a-zA-Z0-9_-]+)["']/i,
    /_sessionTOKEN\s*=\s*["']?([a-zA-Z0-9_-]+)["']?/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

function encodeFormBody(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

function buildErrorHint(error: unknown, routerBaseUrl: string): string {
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const isBrowser = !Capacitor.isNativePlatform();

  if (isBrowser) {
    return `${routerBaseUrl} adresine tarayıcı önizlemesinden erişilemedi (${rawMessage || 'CORS / yerel ağ engeli'}). Android cihazda CapacitorHttp üzerinden yerel ağa doğrudan bağlanır.`;
  }

  if (/timeout|timed out/i.test(rawMessage)) {
    return `Modeme bağlanırken zaman aşımı oluştu (${routerBaseUrl}). Telefonun modem Wi-Fi ağına bağlı olduğundan emin olun.`;
  }

  if (/cleartext|network|connect|refused|unreachable/i.test(rawMessage)) {
    return `Modem IP adresine (${routerBaseUrl}) ulaşılamıyor. Wi-Fi bağlantısını ve IP ayarını kontrol edin.`;
  }

  return rawMessage || 'Modem ile iletişim sırasında beklenmeyen bir hata oluştu.';
}

/**
 * Executes the full ZTE ZXHN H298A (TTN.27_260410) login & reboot sequence:
 * 1. GET http://<ip>/ -> extract Frm_Logintoken via regex
 * 2. Compute SHA-256(password + Frm_Logintoken) via Web Crypto API
 * 3. POST login credentials to http://<ip>/
 * 4. GET System Management -> Reboot page -> extract _sessionTOKEN
 * 5. POST reboot action with _sessionTOKEN
 */
export async function rebootZteH298ARouter(
  settings: RouterSettings,
  onProgress: RebootProgressCallback
): Promise<void> {
  const host = normalizeRouterHost(settings.ipAddress);
  if (!host) {
    throw new Error('Modem IP adresi geçersiz. Lütfen ayarlardan IP adresini kontrol edin.');
  }

  if (!settings.username.trim()) {
    throw new Error('Kullanıcı adı boş bırakılamaz.');
  }

  const baseUrl = `http://${host}`;
  let cookieJar = '';

  // Step 1: Fetch login page and extract Frm_Logintoken
  onProgress('fetching_login_token', 'Modem giriş sayfasından Frm_Logintoken alınıyor...');

  let loginPageResponse: HttpResponse;
  try {
    loginPageResponse = await CapacitorHttp.get({
      url: `${baseUrl}/`,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildErrorHint(err, baseUrl));
  }

  cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(loginPageResponse.headers));
  const loginHtml = toResponseText(loginPageResponse);
  const loginToken = extractFrmLoginToken(loginHtml);

  if (!loginToken) {
    throw new Error(
      'Frm_Logintoken değeri okunamadı. Modem başka bir oturumda açık olabilir veya farklı bir yazılım sürümü çalışıyor olabilir.'
    );
  }

  // Step 2: Hash password + Frm_Logintoken using Web Crypto API SHA-256
  onProgress('authenticating', 'SHA-256 özeti oluşturuluyor ve modeme giriş yapılıyor...');
  const hashedPassword = await sha256Hex(`${settings.password}${loginToken}`);

  const loginHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Referer: `${baseUrl}/`,
    Origin: baseUrl,
  };
  if (cookieJar) {
    loginHeaders.Cookie = cookieJar;
  }

  const loginBody = encodeFormBody({
    action: 'login',
    Username: settings.username.trim(),
    Password: hashedPassword,
    Frm_Logintoken: loginToken,
    frashnum: '',
  });

  let loginPostResponse: HttpResponse;
  try {
    loginPostResponse = await CapacitorHttp.post({
      url: `${baseUrl}/`,
      headers: loginHeaders,
      data: loginBody,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildErrorHint(err, baseUrl));
  }

  cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(loginPostResponse.headers));
  const postHtml = toResponseText(loginPostResponse);

  const hasLoginFailure =
    /login_err|ERR_USER|Password Error|Hatalı|kullanıcı adı veya şifre/i.test(postHtml) ||
    (extractFrmLoginToken(postHtml) !== null && !/template\.gch|getpage\.gch/i.test(postHtml));

  if (hasLoginFailure) {
    throw new Error(
      'Modem girişi başarısız. Kullanıcı adı veya şifreyi ayarlardan kontrol edin.'
    );
  }

  // Step 3: Navigate to System Management -> Reboot page and read _sessionTOKEN
  onProgress('fetching_session_token', 'System Management > Reboot sayfasından _sessionTOKEN alınıyor...');

  const rebootCandidatePaths = [
    '/getpage.gch?pid=1002&nextpage=manager_dev_conf_t.gch',
    '/getpage.gch?pid=1002&nextpage=manager_dev_restart_t.gch',
    '/getpage.gch?pid=1002&nextpage=dev_reboot_t.gch',
    '/getpage.gch?pid=1002&nextpage=system_management_reboot_t.gch',
  ];

  let rebootPageUrl = `${baseUrl}${rebootCandidatePaths[0]}`;
  let sessionToken: string | null = null;

  for (const path of rebootCandidatePaths) {
    const candidateUrl = `${baseUrl}${path}`;
    const pageHeaders: Record<string, string> = {
      Referer: `${baseUrl}/`,
    };
    if (cookieJar) {
      pageHeaders.Cookie = cookieJar;
    }

    try {
      const pageResponse = await CapacitorHttp.get({
        url: candidateUrl,
        headers: pageHeaders,
        connectTimeout: HTTP_TIMEOUT_MS,
        readTimeout: HTTP_TIMEOUT_MS,
      });
      cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(pageResponse.headers));
      const pageHtml = toResponseText(pageResponse);
      const token = extractSessionToken(pageHtml);

      if (token) {
        sessionToken = token;
        rebootPageUrl = candidateUrl;
        break;
      }
    } catch {
      // Try next known ZTE H298A reboot path
    }
  }

  // Fallback: inspect template.gch for dynamic reboot page reference
  if (!sessionToken) {
    try {
      const templateHeaders: Record<string, string> = {
        Referer: `${baseUrl}/`,
      };
      if (cookieJar) {
        templateHeaders.Cookie = cookieJar;
      }
      const templateRes = await CapacitorHttp.get({
        url: `${baseUrl}/template.gch`,
        headers: templateHeaders,
        connectTimeout: HTTP_TIMEOUT_MS,
        readTimeout: HTTP_TIMEOUT_MS,
      });
      cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(templateRes.headers));
      const templateHtml = toResponseText(templateRes);
      const nextPageMatch = templateHtml.match(
        /nextpage=([a-zA-Z0-9_]*(?:reboot|restart|dev_conf)[a-zA-Z0-9_]*\.gch)/i
      );

      if (nextPageMatch?.[1]) {
        const discoveredUrl = `${baseUrl}/getpage.gch?pid=1002&nextpage=${nextPageMatch[1]}`;
        const rebootRes = await CapacitorHttp.get({
          url: discoveredUrl,
          headers: templateHeaders,
          connectTimeout: HTTP_TIMEOUT_MS,
          readTimeout: HTTP_TIMEOUT_MS,
        });
        cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(rebootRes.headers));
        const discoveredToken = extractSessionToken(toResponseText(rebootRes));
        if (discoveredToken) {
          sessionToken = discoveredToken;
          rebootPageUrl = discoveredUrl;
        }
      }
    } catch {
      // Handled by check below
    }
  }

  if (!sessionToken) {
    throw new Error(
      'Yeniden başlatma sayfasından _sessionTOKEN alınamadı. Oturum açma yetkisi veya menü yolu doğrulanamadı.'
    );
  }

  // Step 4: Trigger ZTE H298A reboot POST request
  onProgress('sending_reboot', 'Modeme yeniden başlatma komutu gönderiliyor...');

  const rebootHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Referer: rebootPageUrl,
    Origin: baseUrl,
  };
  if (cookieJar) {
    rebootHeaders.Cookie = cookieJar;
  }

  const rebootBody = encodeFormBody({
    IF_ACTION: 'devrestart',
    IF_ERRORSTR: 'SUCC',
    IF_ERRORPARAM: 'SUCC',
    IF_ERRORTYPE: '-1',
    flag: '1',
    _sessionTOKEN: sessionToken,
  });

  try {
    await CapacitorHttp.post({
      url: rebootPageUrl,
      headers: rebootHeaders,
      data: rebootBody,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    // Some modems drop the socket immediately as they begin rebooting; only fail if connection wasn't established
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (!/reset|closed|eof|broken pipe/i.test(msg)) {
      throw new Error(buildErrorHint(err, baseUrl));
    }
  }
}
