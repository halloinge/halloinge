import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOfficialWarnings, officialWarningFromNina } from '../../src/devices/officialWarnings.service.js';

describe('official warning mapping', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('prefers German detail text, strips markup, and preserves official instructions', () => {
    expect(
      officialWarningFromNina(
        {
          id: 'mow.DE-SN-test-001',
          startDate: '2026-08-31T12:00:00+02:00',
          severity: 'Severe',
          type: 'Alert',
          i18nTitle: { de: 'Warnung' },
        },
        {
          identifier: 'mow.DE-SN-test-001',
          sent: '2026-08-31T12:05:00+02:00',
          msgType: 'Update',
          info: [
            { language: 'en', headline: 'English warning' },
            {
              language: 'de',
              headline: ' Rauchentwicklung ',
              description: 'Fenster schließen.<br/><br/>Bleiben Sie im Gebäude &amp; warten Sie.',
              instruction: '<p>Informieren Sie Ihre Nachbarn.</p><p>Meiden Sie das Gebiet.</p>',
              severity: 'Severe',
              expires: '2026-08-31T18:00:00+02:00',
              area: [{ areaDesc: 'Leipzig-West' }],
              parameter: [{ valueName: 'sender_langname', value: 'Leitstelle Leipzig' }],
            },
          ],
        }
      )
    ).toEqual({
      id: 'mow.DE-SN-test-001',
      headline: 'Rauchentwicklung',
      description: 'Fenster schließen.\nBleiben Sie im Gebäude & warten Sie.',
      instruction: 'Informieren Sie Ihre Nachbarn.\nMeiden Sie das Gebiet.',
      area: 'Leipzig-West',
      sender: 'Leitstelle Leipzig',
      sentAt: '2026-08-31T10:05:00.000Z',
      expiresAt: '2026-08-31T16:00:00.000Z',
      severity: 'Severe',
      messageType: 'Update',
    });
  });

  it('falls back to safe dashboard fields when details are unavailable', () => {
    expect(
      officialWarningFromNina({
        id: 'kat.DE-test-001',
        startDate: '2026-08-31T10:00:00Z',
        severity: 'Minor',
        type: 'Cancel',
        i18nTitle: { de: 'Entwarnung' },
      })
    ).toMatchObject({
      id: 'kat.DE-test-001',
      headline: 'Entwarnung',
      severity: 'Minor',
      messageType: 'Cancel',
    });
  });

  it('requests the district dashboard and applies the configured minimum severity', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname.includes('/dashboard/')) {
        return {
          ok: true,
          json: async () => [
            {
              id: 'mow.DE-test-minor',
              startDate: '2099-08-31T10:00:00Z',
              severity: 'Minor',
              type: 'Alert',
              i18nTitle: { de: 'Kleiner Hinweis' },
            },
            {
              id: 'mow.DE-test-severe',
              sent: '2099-08-31T11:00:00Z',
              payload: {
                type: 'ALERT',
                data: {
                  headline: 'Schwere Warnung',
                  severity: 'Severe',
                  msgType: 'Alert',
                  valid: true,
                },
              },
              i18nTitle: { de: 'Schwere Warnung' },
            },
          ],
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          identifier: 'mow.DE-test-severe',
          sent: '2099-08-31T11:00:00Z',
          msgType: 'Alert',
          info: [{ language: 'de', headline: 'Schwere Warnung', severity: 'Severe' }],
        }),
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await getOfficialWarnings({
      enabled: true,
      districtKey: '99999',
      locationName: 'Testkreis',
      minimumSeverity: 'Moderate',
    });

    expect(result.warnings.map(({ id }) => id)).toEqual(['mow.DE-test-severe']);
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/api31/dashboard/999990000000.json')
      )
    ).toBe(true);
  });
});
