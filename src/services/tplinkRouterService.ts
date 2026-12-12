import { CapacitorHttp, HttpResponse } from '@capacitor/core';
import { RouterSettings } from '../types/router';
import {
  buildRouterErrorHint,
  encodeFormBody,
  extractCookiesFromHeaders,
  extractHiddenInputs,
  mergeCookies,
  parseHtmlInputs,
  toResponseText,
} from '../utils/httpHelpers';
import { normalizeRouterHost } from '../utils/storage';
import { RebootProgressCallback } from './zteRouterService';

const HTTP_TIMEOUT_MS = 8000;
const TP_LINK_MASKED_LOGIN_PWD = 'Ha2S+eOKqmzA6nrlmTeh7w==';

interface TpLinkCookies {
  c0: string;
  c1: string;
  rawJar: string;
}

/**
 * Pure TypeScript RFC 1321 MD5 implementation returning a 32-character lowercase hex digest.
 * Supports UTF-8 strings via TextEncoder.
 */
export function md5(str: string): string {
  const bytes = new TextEncoder().encode(str);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];

  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const m = new Uint32Array(16);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      m[i] = view.getUint32(offset + i * 4, true);
    }

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i++) {
      let f = 0;
      let g = 0;

      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }

      const temp = d;
      d = c;
      c = b;
      const sum = (a + f + k[i] + m[g]) >>> 0;
      const rotated = ((sum << s[i]) | (sum >>> (32 - s[i]))) >>> 0;
      b = (b + rotated) >>> 0;
      a = temp;
    }

    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const toHexLE = (word: number): string => {
    let hex = '';
    for (let i = 0; i < 4; i++) {
      hex += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    }
    return hex;
  };

  return `${toHexLE(a0)}${toHexLE(b0)}${toHexLE(c0)}${toHexLE(d0)}`;
}

function parseCookieMap(cookieHeader: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) return map;

  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      const name = trimmed.slice(0, eqIndex).trim();
      const value = trimmed.slice(eqIndex + 1).trim();
      map.set(name, value);
    }
  }
  return map;
}

function syncBrowserCookieStore(c0: string, c1: string): void {
  if (typeof document === 'undefined') return;
  try {
    if (c0) document.cookie = `C0=${c0}; path=/`;
    if (c1) document.cookie = `C1=${c1}; path=/`;
  } catch {
    // Ignore cookie write failures on restricted contexts
  }
}

function updateTpLinkCookies(
  current: TpLinkCookies,
  headers: Record<string, string> | undefined,
  overwriteWithHeaderCookies = false
): TpLinkCookies {
  const incomingFromHeaders = extractCookiesFromHeaders(headers);
  const browserCookies =
    typeof document !== 'undefined' && document.cookie ? document.cookie : '';

  const combinedIncoming = incomingFromHeaders
    ? incomingFromHeaders
    : overwriteWithHeaderCookies
      ? browserCookies
      : '';

  if (!combinedIncoming) return current;

  const incomingMap = parseCookieMap(combinedIncoming);
  const mergedJar = mergeCookies(current.rawJar, combinedIncoming);
  const mergedMap = parseCookieMap(mergedJar);

  // Explicitly overwrite old N00 C0/C1 values whenever new C0/C1 arrive
  const nextC0 = incomingMap.get('C0') ?? mergedMap.get('C0') ?? current.c0;
  const nextC1 = incomingMap.get('C1') ?? mergedMap.get('C1') ?? current.c1;

  if (nextC0 !== current.c0 || nextC1 !== current.c1) {
    syncBrowserCookieStore(nextC0, nextC1);
  }

  return {
    c0: nextC0,
    c1: nextC1,
    rawJar: mergeCookies(mergedJar, `${nextC0 ? `C0=${nextC0}; ` : ''}${nextC1 ? `C1=${nextC1}` : ''}`),
  };
}

function buildCookieHeader(cookies: TpLinkCookies): string {
  const pairs: string[] = [];
  if (cookies.c0) pairs.push(`C0=${cookies.c0}`);
  if (cookies.c1) pairs.push(`C1=${cookies.c1}`);

  const map = parseCookieMap(cookies.rawJar);
  for (const [k, v] of map.entries()) {
    if (k !== 'C0' && k !== 'C1') {
      pairs.push(`${k}=${v}`);
    }
  }
  return pairs.join('; ');
}

function getHeaderCaseInsensitive(
  headers: Record<string, string> | undefined,
  targetName: string
): string {
  if (!headers) return '';
  const lowerTarget = targetName.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lowerTarget && v) {
      return String(v);
    }
  }
  return '';
}

interface ToolsSystemFormInfo {
  actionUrl: string;
  formPayload: Record<string, string>;
}

function inspectToolsSystemForm(
  html: string,
  pageUrl: string,
  defaultActionUrl: string
): ToolsSystemFormInfo {
  const allForms = Array.from(html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi));
  const rebootForm =
    allForms.find(([, attrs, body]) =>
      /tools_system/i.test(attrs) || /\brestoreFlag\b/i.test(body)
    ) ?? allForms[0];

  const formAttrs = rebootForm?.[1] ?? '';
  const formBodyHtml = rebootForm?.[2] ?? html;

  const actionMatch = formAttrs.match(/\baction\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const rawAction = (actionMatch?.[1] ?? actionMatch?.[2] ?? actionMatch?.[3] ?? '').trim();

  let actionUrl = defaultActionUrl;
  if (rawAction) {
    try {
      actionUrl = new URL(rawAction, pageUrl).toString();
    } catch {
      actionUrl = defaultActionUrl;
    }
  }

  const hiddenFields = extractHiddenInputs(formBodyHtml);
  const inputs = parseHtmlInputs(formBodyHtml);
  const hasRestoreFlag = inputs.some((input) => input.name === 'restoreFlag');

  const formPayload: Record<string, string> = {
    ...hiddenFields,
    restoreFlag: hasRestoreFlag ? '0' : '0',
  };

  return {
    actionUrl,
    formPayload,
  };
}

/**
 * TP-Link TD-W8961N (login_security.html / rpSys.html) authentic HTML login & reboot flow:
 * 1. GET http://<IP>/login_security.html -> extract initial C0 & C1 Set-Cookie values
 * 2. Compute 32-char lowercase hex MD5 digests for username and password
 * 3. POST http://<IP>/Forms/login_security_1 with disableRedirects: true, overwrite N00 C0/C1
 *    with authenticated Set-Cookie values, and verify session via GET http://<IP>/rpSys.html
 * 4. GET http://<IP>/maintenance/tools_system.htm with updated C0/C1 -> inspect <form> action & inputs
 *    -> POST http://<IP>/Forms/tools_system_1 with restoreFlag=0 (and any form hidden fields)
 */
export async function rebootTpLinkW8961NRouter(
  settings: RouterSettings,
  onProgress: RebootProgressCallback
): Promise<void> {
  const host = normalizeRouterHost(settings.ipAddress);
  if (!host) {
    throw new Error('Modem IP adresi geçersiz. Lütfen ayarlardan IP adresini kontrol edin.');
  }

  const trimmedUsername = settings.username.trim();
  if (!trimmedUsername) {
    throw new Error('Kullanıcı adı boş bırakılamaz.');
  }

  const baseUrl = `http://${host}`;
  const loginPageUrl = `${baseUrl}/login_security.html`;
  const loginPostUrl = `${baseUrl}/Forms/login_security_1`;
  const rpSysUrl = `${baseUrl}/rpSys.html`;
  const toolsSystemUrl = `${baseUrl}/maintenance/tools_system.htm`;
  const defaultToolsPostUrl = `${baseUrl}/Forms/tools_system_1`;

  let cookies: TpLinkCookies = {
    c0: '',
    c1: '',
    rawJar: '',
  };

  // Step 1: GET /login_security.html -> extract initial C0 & C1 cookies
  onProgress(
    'fetching_login_token',
    'TP-Link login_security.html sayfasından C0 ve C1 çerezleri alınıyor...'
  );

  let loginPageResponse: HttpResponse;
  try {
    loginPageResponse = await CapacitorHttp.get({
      url: loginPageUrl,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  cookies = updateTpLinkCookies(cookies, loginPageResponse.headers, true);

  // Step 2: Compute MD5 digests for username and password
  onProgress('authenticating', 'MD5 özeti hesaplanıyor ve TP-Link modeme giriş yapılıyor...');

  const md5Username = md5(trimmedUsername);
  const md5Password = md5(settings.password);

  // Step 3: POST /Forms/login_security_1 with disableRedirects: true to capture authenticated C0/C1
  const loginCookieHeader = buildCookieHeader(cookies);
  const loginHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Referer: loginPageUrl,
    Origin: baseUrl,
  };
  if (loginCookieHeader) {
    loginHeaders.Cookie = loginCookieHeader;
  }

  const loginBody = encodeFormBody({
    tipsFlag: '0',
    timevalue: '0',
    Login_Name: trimmedUsername,
    Login_Pwd: TP_LINK_MASKED_LOGIN_PWD,
    uiWebLoginhiddenUsername: md5Username,
    uiWebLoginhiddenPassword: md5Password,
  });

  let loginPostResponse: HttpResponse;
  try {
    loginPostResponse = await CapacitorHttp.post({
      url: loginPostUrl,
      headers: loginHeaders,
      data: loginBody,
      disableRedirects: true,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  // Overwrite initial N00 cookies with authenticated C0/C1 from POST Set-Cookie
  cookies = updateTpLinkCookies(cookies, loginPostResponse.headers, true);

  // Verify session via GET /rpSys.html and merge any Set-Cookie updates
  const rpCookieHeader = buildCookieHeader(cookies);
  let rpResponse: HttpResponse;
  try {
    rpResponse = await CapacitorHttp.get({
      url: rpSysUrl,
      headers: {
        ...(rpCookieHeader ? { Cookie: rpCookieHeader } : {}),
        Referer: loginPageUrl,
      },
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  cookies = updateTpLinkCookies(cookies, rpResponse.headers, true);
  const rpHtml = toResponseText(rpResponse);
  const rpLocation = getHeaderCaseInsensitive(rpResponse.headers, 'location');

  if (
    /login_security\.html/i.test(rpHtml) ||
    /login_security\.html/i.test(rpLocation) ||
    /name=["']Login_Form["']/i.test(rpHtml)
  ) {
    throw new Error(
      'TP-Link modem girişi başarısız (rpSys.html yerine login_security.html döndü). Kullanıcı adı veya şifreyi kontrol edin.'
    );
  }

  // Step 4: GET /maintenance/tools_system.htm with updated C0/C1 -> inspect <form> action & inputs
  onProgress(
    'fetching_session_token',
    'TP-Link maintenance/tools_system.htm sayfası ve form verileri okunuyor...'
  );

  const toolsCookieHeader = buildCookieHeader(cookies);
  let toolsResponse: HttpResponse;
  try {
    toolsResponse = await CapacitorHttp.get({
      url: toolsSystemUrl,
      headers: {
        ...(toolsCookieHeader ? { Cookie: toolsCookieHeader } : {}),
        Referer: rpSysUrl,
      },
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  cookies = updateTpLinkCookies(cookies, toolsResponse.headers, true);
  const toolsHtml = toResponseText(toolsResponse);

  if (/login_security\.html/i.test(toolsHtml) || /name=["']Login_Form["']/i.test(toolsHtml)) {
    throw new Error(
      'TP-Link oturumu geçersiz (tools_system.htm erişilemedi). Lütfen giriş bilgilerinizi kontrol edin.'
    );
  }

  const toolsForm = inspectToolsSystemForm(toolsHtml, toolsSystemUrl, defaultToolsPostUrl);

  onProgress(
    'sending_reboot',
    'TP-Link modeme yeniden başlatma komutu (restoreFlag=0) gönderiliyor...'
  );

  const rebootCookieHeader = buildCookieHeader(cookies);
  const rebootHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Referer: toolsSystemUrl,
    Origin: baseUrl,
  };
  if (rebootCookieHeader) {
    rebootHeaders.Cookie = rebootCookieHeader;
  }

  const rebootBody = encodeFormBody(toolsForm.formPayload);

  try {
    const rebootRes = await CapacitorHttp.post({
      url: toolsForm.actionUrl,
      headers: rebootHeaders,
      data: rebootBody,
      disableRedirects: true,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });

    const rebootText = toResponseText(rebootRes);
    const rebootLocation = getHeaderCaseInsensitive(rebootRes.headers, 'location');
    const isSuccessStatus =
      rebootRes.status === 200 ||
      rebootRes.status === 303 ||
      /progress\.htm/i.test(rebootLocation) ||
      /progress\.htm/i.test(rebootText);

    if (!isSuccessStatus) {
      throw new Error(`TP-Link yeniden başlatma isteği reddedildi (HTTP ${rebootRes.status}).`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (!/reset|closed|eof|broken pipe/i.test(msg)) {
      if (err instanceof Error && err.message.includes('yeniden başlatma isteği reddedildi')) {
        throw err;
      }
      throw new Error(buildRouterErrorHint(err, baseUrl));
    }
  }
}
