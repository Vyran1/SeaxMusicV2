/**
 * Persistencia de sesión de YouTube (cookies + localStorage)
 * Guarda/restaura la sesión en userData/yt-session/
 */

import { app, session, BrowserWindow } from 'electron';
import * as fs from 'fs/promises';
import * as path from 'path';

const SESSION_DIR = path.join(app.getPath('userData'), 'yt-session');
const COOKIES_FILE = path.join(SESSION_DIR, 'cookies.json');
const LOCALSTORAGE_FILE = path.join(SESSION_DIR, 'localStorage.json');

export interface YTCookie {
  name: string;
  value: string;
  domain: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expirationDate?: number;
  session?: boolean;
  sameSite?: 'no_restriction' | 'lax' | 'strict';
}

export interface YTStoredSession {
  cookies: YTCookie[];
  localStorage: Record<string, string>;
  savedAt: number;
}

/** Guarda la sesión actual de YouTube (cookies + localStorage) */
export async function saveYTSession(window: BrowserWindow): Promise<void> {
  try {
    await fs.mkdir(SESSION_DIR, { recursive: true });

    // Cookies
    const cookies = await session.defaultSession.cookies.get({ url: 'https://www.youtube.com' });
    const ytCookies: YTCookie[] = cookies
      .filter(c => c.domain && (c.domain.includes('youtube.com') || c.domain.includes('google.com')))
      .map(c => ({
        name: c.name,
        value: c.value,
        domain: c.domain!,
        path: c.path,
        secure: c.secure,
        httpOnly: c.httpOnly,
        expirationDate: c.expirationDate,
        session: c.session
      }));

    // localStorage (ejecutar en el contexto de la ventana)
    let localStorage: Record<string, string> = {};
    try {
      const lsJson = await window.webContents.executeJavaScript('JSON.stringify(localStorage)');
      localStorage = JSON.parse(lsJson);
    } catch {
      // Ignorar si no se puede acceder
    }

    const sessionData: YTStoredSession = {
      cookies: ytCookies,
      localStorage,
      savedAt: Date.now()
    };

    await fs.writeFile(COOKIES_FILE, JSON.stringify(ytCookies, null, 2));
    await fs.writeFile(LOCALSTORAGE_FILE, JSON.stringify(localStorage, null, 2));

    console.log('[YT-SESSION] Saved', ytCookies.length, 'cookies, localStorage keys:', Object.keys(localStorage).length);
  } catch (error) {
    console.error('[YT-SESSION] Save failed:', error);
  }
}

/** Restaura la sesión de YouTube en una ventana */
export async function restoreYTSession(window: BrowserWindow): Promise<void> {
  try {
    // Leer cookies guardadas
    let cookies: YTCookie[] = [];
    try {
      const cookiesJson = await fs.readFile(COOKIES_FILE, 'utf-8');
      cookies = JSON.parse(cookiesJson);
    } catch {
      // No hay cookies guardadas
    }

    // Leer localStorage guardado
    let localStorage: Record<string, string> = {};
    try {
      const lsJson = await fs.readFile(LOCALSTORAGE_FILE, 'utf-8');
      localStorage = JSON.parse(lsJson);
    } catch {
      // No hay localStorage guardado
    }

    if (cookies.length === 0 && Object.keys(localStorage).length === 0) {
      console.log('[YT-SESSION] No saved session to restore');
      return;
    }

    // Restaurar cookies ANTES de cargar la URL
    for (const cookie of cookies) {
      try {
        await session.defaultSession.cookies.set({
          url: `https://${cookie.domain}${cookie.path}`,
          name: cookie.name,
          value: cookie.value,
          domain: cookie.domain,
          path: cookie.path,
          secure: cookie.secure,
          httpOnly: cookie.httpOnly,
          expirationDate: cookie.expirationDate
        });
      } catch (e) {
        console.warn('[YT-SESSION] Failed to set cookie', cookie.name, e);
      }
    }

    // Restaurar localStorage DESPUÉS de que la página cargue
    if (Object.keys(localStorage).length > 0) {
      const lsScript = `
        try {
          const ls = ${JSON.stringify(localStorage)};
          for (const [k, v] of Object.entries(ls)) {
            localStorage.setItem(k, v);
          }
        } catch (e) { console.error('LS restore failed', e); }
      `;
      window.webContents.on('did-finish-load', async () => {
        await window.webContents.executeJavaScript(lsScript);
      });
    }

    console.log('[YT-SESSION] Restored', cookies.length, 'cookies, localStorage keys:', Object.keys(localStorage).length);
  } catch (error) {
    console.error('[YT-SESSION] Restore failed:', error);
  }
}

/** Verifica si la sesión guardada parece válida (no expirada) */
export async function isSessionValid(): Promise<boolean> {
  try {
    const cookiesJson = await fs.readFile(COOKIES_FILE, 'utf-8');
    const cookies: YTCookie[] = JSON.parse(cookiesJson);
    const now = Date.now() / 1000;

    // Al menos una cookie no expirada y no de sesión
    return cookies.some(c => !c.session && (c.expirationDate || 0) > now);
  } catch {
    return false;
  }
}

/** Limpia la sesión guardada (logout) */
export async function clearYTSession(): Promise<void> {
  try {
    await fs.unlink(COOKIES_FILE);
    await fs.unlink(LOCALSTORAGE_FILE);
    // Limpiar cookies en memoria también
    const cookies = await session.defaultSession.cookies.get({ url: 'https://www.youtube.com' });
    for (const cookie of cookies) {
      await session.defaultSession.cookies.remove('https://www.youtube.com', cookie.name);
    }
    console.log('[YT-SESSION] Cleared');
  } catch {
    // Ignorar si no existe
  }
}