import { CapacitorHttp, HttpResponse } from '@capacitor/core';
import { RouterSettings } from '../types/router';
import {
  buildRouterErrorHint,
  encodeFormBody,
  extractCookiesFromHeaders,
  mergeCookies,
  toResponseText,
} from '../utils/httpHelpers';
import { normalizeRouterHost } from '../utils/storage';
import { RebootProgressCallback } from './zteRouterService';

const HTTP_TIMEOUT_MS = 8000;

interface TpLinkCookies {
  c0: string;
  c1: string;
  rawJar: string;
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

function updateTpLinkCookies(
  current: TpLinkCookies,
  headers: Record<string, string> | undefined
): TpLinkCookies {
  const incoming = extractCookiesFromHeaders(headers);
  if (!incoming) return current;

  const mergedJar = mergeCookies(current.rawJar, incoming);
  const map = parseCookieMap(mergedJar);

  return {
    c0: map.get('C0') ?? current.c0,
    c1: map.get('C1') ?? current.c1,
    rawJar: mergedJar,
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

function encodeWithCustomAlphabet(input: string, alphabet: string): string {
  const bytes = new TextEncoder().encode(input);
  let output = '';
  let i = 0;

  while (i < bytes.length) {
    const b1 = bytes[i++] ?? 0;
    const hasB2 = i < bytes.length;
    const b2 = hasB2 ? bytes[i++] : 0;
    const hasB3 = i < bytes.length;
    const b3 = hasB3 ? bytes[i++] : 0;

    const c1 = b1 >> 2;
    const c2 = ((b1 & 0x03) << 4) | (b2 >> 4);
    const c3 = ((b2 & 0x0f) << 2) | (b3 >> 6);
    const c4 = b3 & 0x3f;

    output += alphabet.charAt(c1);
    output += alphabet.charAt(c2);
    output += hasB2 ? alphabet.charAt(c3) : '=';
    output += hasB3 ? alphabet.charAt(c4) : '=';
  }

  return output;
}

function encodeStandardBase64(input: string): string {
  try {
    return btoa(input);
  } catch {
    const bytes = new TextEncoder().encode(input);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
}

function generateRandomChars(length: number, charset: string): string {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return result;
}

/**
 * Parses password transformation logic from <script> blocks in login_security.html:
 * - Custom Base64 alphabet if defined
 * - Fixed prefix/suffix concatenated before or after Base64 (e.g., "Hu25" + btoa(password) + "==")
 * - Random 4-char prefix + Base64 + "==" if script uses Math.random() around Login_Pwd encoding
 * - Falls back to btoa(password) when no custom wrapper is found.
 */
export function encodeTpLinkPasswordFromScript(html: string, password: string): string {
  const scriptMatches = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
  const scriptBody = scriptMatches.map((m) => m[1]).join('\n');

  if (!scriptBody.trim()) {
    return encodeStandardBase64(password);
  }

  // 1. Check for custom 64-character Base64 alphabet
  const alphabetMatch = scriptBody.match(
    /(?:keyStr|base64EncodeChars|b64\w*|encodeChars)\s*=\s*["']([A-Za-z0-9+/=_-]{64})["']/i
  );
  const customAlphabet = alphabetMatch?.[1] ?? null;

  // 2. Check for literal prefix/suffix concatenated INSIDE the Base64 input
  const innerConcatMatch = scriptBody.match(
    /(?:base64\w*|encode\w*|btoa)\s*\(\s*(?:(["'][^"']+["'])\s*\+\s*)?(?:pwd|pass|password|Login_Pwd(?:\.value)?)(?:\s*\+\s*(["'][^"']+["']))?\s*\)/i
  );
  const innerPrefix = innerConcatMatch?.[1]?.slice(1, -1) ?? '';
  const innerSuffix = innerConcatMatch?.[2]?.slice(1, -1) ?? '';

  const base64Input = `${innerPrefix}${password}${innerSuffix}`;
  const base64Value = customAlphabet
    ? encodeWithCustomAlphabet(base64Input, customAlphabet)
    : encodeStandardBase64(base64Input);

  // 3. Check for literal prefix/suffix concatenated AROUND the Base64 result in Login_Pwd assignment
  const outerAssignMatch = scriptBody.match(
    /Login_Pwd(?:\.value)?\s*=\s*(?:(["'][^"']+["'])\s*\+\s*)?[a-zA-Z_$][a-zA-Z0-9_$.]*(?:\s*\([^)]*\))?(?:\s*\+\s*(["'][^"']+["']))?/i
  );
  const outerPrefix = outerAssignMatch?.[1]?.slice(1, -1) ?? '';
  const outerSuffix = outerAssignMatch?.[2]?.slice(1, -1) ?? '';

  if (outerPrefix || outerSuffix) {
    return `${outerPrefix}${base64Value}${outerSuffix}`;
  }

  // 4. Check for dynamic random prefix + Base64 + optional "==" suffix in Login_Pwd script
  if (/Math\.random\s*\(/i.test(scriptBody) && /Login_Pwd/i.test(scriptBody)) {
    const charsetMatch = scriptBody.match(
      /["']([A-Za-z0-9]{16,64})["'][\s\S]{0,160}Math\.random/i
    ) ?? scriptBody.match(
      /Math\.random[\s\S]{0,160}["']([A-Za-z0-9]{16,64})["']/i
    );
    const charset =
      charsetMatch?.[1] ?? 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const randomPrefix = generateRandomChars(4, charset);
    const appendsEquals = /\+\s*["']==["']/i.test(scriptBody);
    return `${randomPrefix}${base64Value}${appendsEquals ? '==' : ''}`;
  }

  // 5. Check for helper function return wrapping Base64 with fixed prefix/suffix
  const helperReturnMatch = scriptBody.match(
    /return\s+(?:(["'][^"']+["'])\s*\+\s*)?(?:out|res|result|encoded|str)(?:\s*\+\s*(["'][^"']+["']))?\s*;/i
  );
  const returnPrefix = helperReturnMatch?.[1]?.slice(1, -1) ?? '';
  const returnSuffix = helperReturnMatch?.[2]?.slice(1, -1) ?? '';

  if (returnPrefix || returnSuffix) {
    return `${returnPrefix}${base64Value}${returnSuffix}`;
  }

  return base64Value;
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

/**
 * TP-Link TD-W8961N (V3 - rpSys.html / login_security.html) flow:
 * 1. GET http://<IP>/login_security.html -> extract C0 & C1 Set-Cookie values and parse JS password encoding
 * 2. POST http://<IP>/Forms/login_security_1 with exact Login_Form body, update C0/C1,
 *    and verify login via GET http://<IP>/rpSys.html
 * 3. GET http://<IP>/maintenance/tools_system.htm -> POST http://<IP>/Forms/tools_system_1 with restoreFlag=0
 *    (HTTP 200 or 303 progress.htm counts as success)
 */
export async function rebootTpLinkW8961NRouter(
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
  const loginPageUrl = `${baseUrl}/login_security.html`;
  const loginPostUrl = `${baseUrl}/Forms/login_security_1`;
  const rpSysUrl = `${baseUrl}/rpSys.html`;
  const toolsSystemUrl = `${baseUrl}/maintenance/tools_system.htm`;
  const toolsPostUrl = `${baseUrl}/Forms/tools_system_1`;

  let cookies: TpLinkCookies = {
    c0: '',
    c1: '',
    rawJar: '',
  };

  // Step 1: GET /login_security.html -> extract C0 & C1 cookies + password encoding logic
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

  cookies = updateTpLinkCookies(cookies, loginPageResponse.headers);
  const loginHtml = toResponseText(loginPageResponse);
  const encodedPassword = encodeTpLinkPasswordFromScript(loginHtml, settings.password);

  // Step 2: POST /Forms/login_security_1 -> capture updated C0/C1 -> verify via GET /rpSys.html
  onProgress('authenticating', 'TP-Link modem arayüzüne giriş yapılıyor...');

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
    timeValue: '0',
    Login_Name: settings.username.trim(),
    Login_Pwd: encodedPassword,
    uiWebLoginHiddenUsername: cookies.c0,
    uiWebLoginHiddenPassword: cookies.c1,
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

  cookies = updateTpLinkCookies(cookies, loginPostResponse.headers);

  // Verify authentication via GET /rpSys.html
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

  cookies = updateTpLinkCookies(cookies, rpResponse.headers);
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

  // Step 3: Visit GET /maintenance/tools_system.htm then POST /Forms/tools_system_1 with restoreFlag=0
  onProgress(
    'fetching_session_token',
    'TP-Link maintenance/tools_system.htm sayfası ziyaret ediliyor...'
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

  cookies = updateTpLinkCookies(cookies, toolsResponse.headers);
  const toolsHtml = toResponseText(toolsResponse);

  if (/login_security\.html/i.test(toolsHtml) || /name=["']Login_Form["']/i.test(toolsHtml)) {
    throw new Error(
      'TP-Link oturumu geçersiz (tools_system.htm erişilemedi). Lütfen giriş bilgilerinizi kontrol edin.'
    );
  }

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

  const rebootBody = encodeFormBody({
    restoreFlag: '0',
  });

  try {
    const rebootRes = await CapacitorHttp.post({
      url: toolsPostUrl,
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
