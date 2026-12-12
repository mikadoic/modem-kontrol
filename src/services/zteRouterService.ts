import { CapacitorHttp, HttpResponse } from '@capacitor/core';
import { RebootStage, RouterSettings } from '../types/router';
import { sha256Hex } from '../utils/crypto';
import {
  buildRouterErrorHint,
  encodeFormBody,
  extractCookiesFromHeaders,
  mergeCookies,
  toResponseText,
} from '../utils/httpHelpers';
import { normalizeRouterHost } from '../utils/storage';

export interface RebootProgressCallback {
  (stage: RebootStage, message: string): void;
}

const HTTP_TIMEOUT_MS = 8000;

export function extractFrmLoginToken(payload: string): string | null {
  const xmlMatch = payload.match(/<Frm_Logintoken>\s*([^<\s]+)\s*<\/Frm_Logintoken>/i);
  if (xmlMatch?.[1]) {
    return xmlMatch[1].trim();
  }

  const fallbackPatterns = [
    /getObj\(["']Frm_Logintoken["']\)\.value\s*=\s*["']([^"']+)["']/i,
    /setValue\(["']Frm_Logintoken["']\s*,\s*["']([^"']+)["']\)/i,
    /<input[^>]*name=["']Frm_Logintoken["'][^>]*value=["']([^"']+)["']/i,
    /<input[^>]*value=["']([^"']+)["'][^>]*name=["']Frm_Logintoken["']/i,
    /Frm_Logintoken["']?\s*(?:value\s*=|=|:|,)\s*["']([a-zA-Z0-9_-]+)["']/i,
    /Frm_Logintoken\s*=\s*["']?([a-zA-Z0-9_-]+)["']?/i,
  ];

  for (const pattern of fallbackPatterns) {
    const match = payload.match(pattern);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

export function extractSessionToken(payload: string): string | null {
  const patterns = [
    /<_sessionTOKEN>\s*([^<\s]+)\s*<\/_sessionTOKEN>/i,
    /var\s+_sessionTOKEN\s*=\s*["']([^"']+)["']/i,
    /getObj\(["']_sessionTOKEN["']\)\.value\s*=\s*["']([^"']+)["']/i,
    /<input[^>]*name=["']_sessionTOKEN["'][^>]*value=["']([^"']+)["']/i,
    /<input[^>]*value=["']([^"']+)["'][^>]*name=["']_sessionTOKEN["']/i,
    /_sessionTOKEN["']?\s*(?:value\s*=|=|:|,)\s*["']([a-zA-Z0-9_-]+)["']/i,
    /_sessionTOKEN\s*=\s*["']?([a-zA-Z0-9_-]+)["']?/i,
  ];

  for (const pattern of patterns) {
    const match = payload.match(pattern);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

function extractRebootPostEndpoint(html: string, baseUrl: string, fallbackUrl: string): string {
  const vueDataMatch = html.match(/["']([^"']*\?_type=vueData&_tag=[^"']+)["']/i);
  if (vueDataMatch?.[1]) {
    const path = vueDataMatch[1].startsWith('/') ? vueDataMatch[1] : `/${vueDataMatch[1]}`;
    return `${baseUrl}${path}`;
  }

  if (fallbackUrl.includes('_type=menuView')) {
    return fallbackUrl.replace('_type=menuView', '_type=vueData');
  }

  return fallbackUrl;
}

/**
 * ZTE ZXHN H298A (TTN.27) login & reboot sequence:
 * 1. GET http://<IP>/?_type=loginData&_tag=login_entry -> read <Frm_Logintoken> XML tag (fallback to main HTML)
 * 2. Compute SHA-256(password + token) via Web Crypto API
 * 3. POST login credentials -> store Set-Cookie (SID=...)
 * 4. GET reboot view -> extract _sessionTOKEN
 * 5. POST IF_ACTION=Reboot & _sessionTOKEN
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

  onProgress('fetching_login_token', 'ZTE XML servisinden Frm_Logintoken alınıyor...');

  const loginXmlUrl = `${baseUrl}/?_type=loginData&_tag=login_entry`;
  const loginXmlTokenUrl = `${baseUrl}/?_type=loginData&_tag=login_token`;
  let loginToken: string | null = null;
  let loginPostUrl = loginXmlUrl;

  try {
    const xmlResponse = await CapacitorHttp.get({
      url: loginXmlUrl,
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        Referer: `${baseUrl}/`,
      },
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
    cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(xmlResponse.headers));
    loginToken = extractFrmLoginToken(toResponseText(xmlResponse));
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  if (!loginToken) {
    try {
      const homeResponse = await CapacitorHttp.get({
        url: `${baseUrl}/`,
        headers: cookieJar ? { Cookie: cookieJar } : undefined,
        connectTimeout: HTTP_TIMEOUT_MS,
        readTimeout: HTTP_TIMEOUT_MS,
      });
      cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(homeResponse.headers));
      const homeHtml = toResponseText(homeResponse);
      loginToken = extractFrmLoginToken(homeHtml);

      if (loginToken) {
        loginPostUrl = `${baseUrl}/`;
      } else {
        for (const candidateXmlUrl of [loginXmlUrl, loginXmlTokenUrl]) {
          const retryHeaders: Record<string, string> = {
            'X-Requested-With': 'XMLHttpRequest',
            Referer: `${baseUrl}/`,
          };
          if (cookieJar) {
            retryHeaders.Cookie = cookieJar;
          }
          const retryRes = await CapacitorHttp.get({
            url: candidateXmlUrl,
            headers: retryHeaders,
            connectTimeout: HTTP_TIMEOUT_MS,
            readTimeout: HTTP_TIMEOUT_MS,
          });
          cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(retryRes.headers));
          const retryToken = extractFrmLoginToken(toResponseText(retryRes));
          if (retryToken) {
            loginToken = retryToken;
            loginPostUrl = loginXmlUrl;
            break;
          }
        }
      }
    } catch (err) {
      throw new Error(buildRouterErrorHint(err, baseUrl));
    }
  }

  if (!loginToken) {
    throw new Error(
      'Frm_Logintoken değeri okunamadı. Modem başka bir oturumda açık olabilir veya XML giriş yanıtı boş döndü.'
    );
  }

  onProgress('authenticating', 'SHA-256 özeti oluşturuluyor ve ZTE modeme giriş yapılıyor...');
  const hashedPassword = await sha256Hex(`${settings.password}${loginToken}`);

  const loginHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    'X-Requested-With': 'XMLHttpRequest',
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
  });

  let loginPostResponse: HttpResponse;
  try {
    loginPostResponse = await CapacitorHttp.post({
      url: loginPostUrl,
      headers: loginHeaders,
      data: loginBody,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(loginPostResponse.headers));
  const postText = toResponseText(loginPostResponse);

  const hasSidCookie = /(?:^|;\s*)SID=[^;]+/i.test(cookieJar);
  const hasExplicitLoginError =
    /<login_err(?:_msg)?[^>]*>[^<]*\S|<login_err>\s*1\s*<\/login_err>|login_err_msg|ERR_USER|Password Error|Hatalı|kullanıcı adı veya şifre/i.test(
      postText
    );
  const returnedNewLoginTokenWithoutSid =
    !hasSidCookie &&
    extractFrmLoginToken(postText) !== null &&
    !/<login_need_refresh>\s*1\s*<\/login_need_refresh>|template\.gch|getpage\.gch/i.test(postText);

  if (hasExplicitLoginError || returnedNewLoginTokenWithoutSid) {
    throw new Error(
      'ZTE modem girişi başarısız. Kullanıcı adı veya şifreyi ayarlardan kontrol edin.'
    );
  }

  onProgress('fetching_session_token', 'Yeniden başlatma sayfasından _sessionTOKEN okunuyor...');

  const rebootViewPaths = [
    '/?_type=menuView&_tag=reboot_t.lp',
    '/?_type=menuView&_tag=dev_restart_t.lp',
    '/?_type=menuView&_tag=manager_dev_conf_t.lp',
    '/?_type=menuView&_tag=dev_reboot_t.lp',
    '/?_type=menuView&_tag=reboot_m',
    '/?_type=menuData&_tag=reboot_t.lp',
    '/',
    '/getpage.gch?pid=1002&nextpage=manager_dev_conf_t.gch',
    '/getpage.gch?pid=1002&nextpage=manager_dev_restart_t.gch',
  ];

  let rebootPageUrl = `${baseUrl}${rebootViewPaths[0]}`;
  let rebootPostUrl = `${baseUrl}/?_type=vueData&_tag=reboot_t.lp`;
  let sessionToken: string | null = null;

  for (const path of rebootViewPaths) {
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
      const pageContent = toResponseText(pageResponse);
      const token = extractSessionToken(pageContent);

      if (token) {
        sessionToken = token;
        rebootPageUrl = candidateUrl;
        rebootPostUrl = extractRebootPostEndpoint(pageContent, baseUrl, candidateUrl);
        break;
      }

      const dynamicTagMatch = pageContent.match(
        /(\/\?_type=(?:menuView|menuData)&_tag=[a-zA-Z0-9_.-]*(?:reboot|restart)[a-zA-Z0-9_.-]*)/i
      );
      if (dynamicTagMatch?.[1]) {
        const discoveredUrl = `${baseUrl}${dynamicTagMatch[1]}`;
        const discoveredRes = await CapacitorHttp.get({
          url: discoveredUrl,
          headers: pageHeaders,
          connectTimeout: HTTP_TIMEOUT_MS,
          readTimeout: HTTP_TIMEOUT_MS,
        });
        cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(discoveredRes.headers));
        const discoveredContent = toResponseText(discoveredRes);
        const discoveredToken = extractSessionToken(discoveredContent);
        if (discoveredToken) {
          sessionToken = discoveredToken;
          rebootPageUrl = discoveredUrl;
          rebootPostUrl = extractRebootPostEndpoint(discoveredContent, baseUrl, discoveredUrl);
          break;
        }
      }
    } catch {
      // Try next ZTE V9 reboot view path
    }
  }

  if (!sessionToken) {
    throw new Error(
      'Yeniden başlatma sayfasından _sessionTOKEN alınamadı. Oturum çerezi (SID) veya menü yolu doğrulanamadı.'
    );
  }

  onProgress('sending_reboot', 'ZTE modeme yeniden başlatma komutu (IF_ACTION=Reboot) gönderiliyor...');

  const rebootHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    'X-Requested-With': 'XMLHttpRequest',
    Referer: rebootPageUrl,
    Origin: baseUrl,
  };
  if (cookieJar) {
    rebootHeaders.Cookie = cookieJar;
  }

  const rebootBody = encodeFormBody({
    IF_ACTION: 'Reboot',
    _sessionTOKEN: sessionToken,
  });

  try {
    const rebootRes = await CapacitorHttp.post({
      url: rebootPostUrl,
      headers: rebootHeaders,
      data: rebootBody,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
    const rebootResText = toResponseText(rebootRes);

    if (rebootRes.status >= 400 || /Invalid|_sessionTOKEN error/i.test(rebootResText)) {
      const fallbackPostUrls = [
        `${baseUrl}/?_type=vueData&_tag=reboot_t.lp`,
        `${baseUrl}/?_type=vueData&_tag=dev_restart`,
        `${baseUrl}/?_type=vueData&_tag=reboot`,
        `${baseUrl}/`,
      ].filter((u) => u !== rebootPostUrl);

      for (const fallbackUrl of fallbackPostUrls) {
        try {
          const retryRes = await CapacitorHttp.post({
            url: fallbackUrl,
            headers: rebootHeaders,
            data: rebootBody,
            connectTimeout: HTTP_TIMEOUT_MS,
            readTimeout: HTTP_TIMEOUT_MS,
          });
          if (retryRes.status >= 200 && retryRes.status < 400) {
            break;
          }
        } catch (retryErr) {
          const msg = retryErr instanceof Error ? retryErr.message : String(retryErr ?? '');
          if (/reset|closed|eof|broken pipe/i.test(msg)) {
            break;
          }
        }
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (!/reset|closed|eof|broken pipe/i.test(msg)) {
      throw new Error(buildRouterErrorHint(err, baseUrl));
    }
  }
}
