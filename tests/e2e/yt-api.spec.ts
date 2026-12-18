/**
 * E2E test para YouTube Internal API integration
 * Verifica que nextVideoInfo llega vía API y no es variante del título actual
 */

import { test, expect } from '@playwright/test';
import { SearchFilters } from '../../src/renderer/js/utils/searchFilters';

// Helper para esperar a que la app cargue
async function waitForAppReady(page) {
  await page.waitForSelector('#trackName', { timeout: 30000 });
  await page.waitForFunction(() => window.appState?.currentTrack?.videoId, { timeout: 30000 });
}

// Helper para buscar y reproducir
async function searchAndPlay(page, query: string) {
  // Ir a búsqueda
  await page.click('nav a[data-page="search"]');
  await page.waitForSelector('#searchInput');
  await page.fill('#searchInput', query);
  await page.press('#searchInput', 'Enter');
  await page.waitForSelector('.search-result-card', { timeout: 15000 });

  // Click en primer resultado
  await page.click('.search-result-card:first-child');
  await page.waitForFunction(() => window.appState?.currentTrack?.videoId, { timeout: 15000 });
}

test.describe('YouTube Internal API - nextVideoInfo', () => {
  test.beforeEach(async ({ page }) => {
    // Navegar a la app (asumiendo que está corriendo en puerto 5173 o similar)
    const baseUrl = process.env.E2E_BASE_URL || 'http://localhost:5173';
    await page.goto(baseUrl);
    await waitForAppReady(page);
  });

  test('fetchNext via youtubei/v1/next devuelve nextVideoInfo válido', async ({ page }) => {
    await searchAndPlay(page, 'hello');

    // Esperar a que nextVideoInfo se actualice via API
    await page.waitForFunction(() => {
      const state = window.appState;
      return state?.nextVideoInfo?.videoId && state.nextVideoInfo.videoId !== state.currentTrack?.videoId;
    }, { timeout: 10000 });

    const nextInfo = await page.evaluate(() => window.appState.nextVideoInfo);
    expect(nextInfo).toBeTruthy();
    expect(nextInfo.videoId).toMatch(/^[a-zA-Z0-9_-]{11}$/);
    expect(nextInfo.title).toBeTruthy();
    expect(nextInfo.channel).toBeTruthy();
  });

  test('nextVideoInfo no es variante del título actual (isSameSongTitle)', async ({ page }) => {
    await searchAndPlay(page, 'die with a smile');

    // Esperar nextVideoInfo
    await page.waitForFunction(() => {
      const state = window.appState;
      return state?.nextVideoInfo?.videoId && state.nextVideoInfo.videoId !== state.currentTrack?.videoId;
    }, { timeout: 10000 });

    const result = await page.evaluate(() => {
      const state = window.appState;
      const current = state.currentTrack;
      const next = state.nextVideoInfo;
      return {
        currentTitle: current?.title,
        nextTitle: next?.title,
        isSame: SearchFilters.isSameSongTitle(current, next),
        nextVideoId: next?.videoId
      };
    });

    expect(result.isSame).toBe(false);
    expect(result.nextVideoId).not.toBe(result.currentTitle); // sanity
    console.log('Current:', result.currentTitle);
    console.log('Next:', result.nextTitle);
    console.log('isSameSongTitle:', result.isSame);
  });

  test('API funciona para búsquedas de artista (queen)', async ({ page }) => {
    await searchAndPlay(page, 'queen');

    await page.waitForFunction(() => {
      const state = window.appState;
      return state?.nextVideoInfo?.videoId;
    }, { timeout: 10000 });

    const result = await page.evaluate(() => {
      const state = window.appState;
      return {
        currentTitle: state.currentTrack?.title,
        nextTitle: state.nextVideoInfo?.title,
        isSame: SearchFilters.isSameSongTitle(state.currentTrack, state.nextVideoInfo)
      };
    });

    // Para búsquedas de artista, el siguiente puede ser del mismo artista pero título diferente
    expect(result.isSame).toBe(false);
    console.log('Queen test - Current:', result.currentTitle, 'Next:', result.nextTitle);
  });
});

test.describe('YouTube Worker health', () => {
  test('worker health check responde', async ({ page }) => {
    const baseUrl = process.env.E2E_BASE_URL || 'http://localhost:5173';
    await page.goto(baseUrl);
    await waitForAppReady(page);

    const health = await page.evaluate(async () => {
      const response = await window.electronAPI.getYTNextVideo('dQw4w9WgXcQ');
      return response;
    });

    // La API puede devolver null si no hay worker, pero no debe lanzar error
    expect(health).toBeDefined();
  });
});