/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, global-require */
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

jest.mock('dotenv', () => ({ config: jest.fn() }));

const mockLogin = jest.fn();
const mockLoggedIn = {
  siteHomepage: jest.fn(),
  getSiteList: jest.fn(),
  scenInfo: jest.fn(),
  energyAnalysis: jest.fn(),
  getRelateAndBindDevices: jest.fn(),
};
const mockWithLogin = jest.fn(() => mockLoggedIn);

jest.mock('@t21n/solix-api', () => ({
  ...jest.requireActual('@t21n/solix-api'),
  SolixApi: jest.fn().mockImplementation(() => ({
    login: mockLogin,
    withLogin: mockWithLogin,
  })),
}));

const NOW_S = Math.floor(Date.now() / 1000);
const LOGIN = { auth_token: 'tok', token_expires_at: NOW_S + 3600, user_id: 'u' };

function scenInfo(overrides: { status?: string; isDisplay?: boolean; list?: unknown[] } = {}) {
  const sb = {
    device_sn: 'SN1',
    status: overrides.status ?? '1',
    is_display: overrides.isDisplay ?? true,
    photovoltaic_power: '257',
    battery_power: '8',
    charging_power: '120',
  };
  return {
    data: {
      solarbank_info: {
        is_display_data: true,
        solarbank_list: overrides.list ?? [sb],
        solar_power_1: '100',
        solar_power_2: '0',
        solar_power_3: '0',
        solar_power_4: '0',
        battery_discharge_power: '0',
        total_output_power: '36',
      },
    },
  };
}

describe('fetchAndPublish()', () => {
  let dir: string;
  let authFile: string;
  let fetchAndPublish: typeof import('../../src/fetch').fetchAndPublish;
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;

  beforeEach(async () => {
    jest.resetModules();
    Object.values(mockLoggedIn).forEach((m) => m.mockReset());
    mockLogin.mockReset();
    mockWithLogin.mockClear();
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'solix-fetch-'));
    authFile = path.join(dir, 'auth.data');
    Object.assign(process.env, {
      ANKER_USERNAME: 'u@example.com',
      ANKER_PASSWORD: 'pw',
      ANKER_COUNTRY: 'DE',
      DEVICE_SN: 'SN1',
      S2M_LOGIN_STORE: authFile,
      LOG_VERBOSE: 'true',
    });
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    ({ fetchAndPublish } = require('../../src/fetch'));
    mockLoggedIn.siteHomepage.mockResolvedValue({
      data: { site_list: [{ site_id: 'site1' }] },
    });
    mockLoggedIn.scenInfo.mockResolvedValue(scenInfo());
    mockLogin.mockResolvedValue({ code: 0, msg: 'ok', data: LOGIN });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('logs in, stores the token and maps the values', async () => {
    const devices = await fetchAndPublish();
    expect(mockLogin).toHaveBeenCalledTimes(1);
    expect(JSON.parse(await fs.readFile(authFile, 'utf8'))).toEqual(LOGIN);
    expect(devices.get('SN1')).toEqual({
      online: 1,
      solar_pv1: 100,
      solar_pv2: 0,
      solar_pv3: 0,
      solar_pv4: 0,
      solar_total: 257,
      bat_soc: 8,
      battery_charge: 120,
      battery_discharge: 0,
      to_home: 36,
    });
  });

  it('reuses a valid cached token without logging in', async () => {
    await fs.writeFile(authFile, JSON.stringify(LOGIN), 'utf8');
    await fetchAndPublish();
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockWithLogin).toHaveBeenCalledWith(LOGIN);
  });

  it('logs in again when the cached token has expired', async () => {
    await fs.writeFile(
      authFile,
      JSON.stringify({ ...LOGIN, token_expires_at: NOW_S - 10 }),
      'utf8',
    );
    await fetchAndPublish();
    expect(mockLogin).toHaveBeenCalledTimes(1);
  });

  it('logs in again when the cached token file is corrupt', async () => {
    await fs.writeFile(authFile, '{"auth_tok', 'utf8');
    await fetchAndPublish();
    expect(mockLogin).toHaveBeenCalledTimes(1);
  });

  it('throws when the login is rate limited (data: null)', async () => {
    mockLogin.mockResolvedValue({ code: 0, msg: 'rate limit', data: null });
    await expect(fetchAndPublish()).rejects.toThrow('Could not log in');
    await expect(fs.stat(authFile)).rejects.toThrow();
  });

  it('throws when siteHomepage returns no data', async () => {
    mockLoggedIn.siteHomepage.mockResolvedValue({ data: null });
    await expect(fetchAndPublish()).rejects.toThrow('Unknown error');
  });

  it('falls back to getSiteList for shared accounts', async () => {
    mockLoggedIn.siteHomepage.mockResolvedValue({ data: { site_list: [] } });
    mockLoggedIn.getSiteList.mockResolvedValue({
      data: { site_list: [{ site_id: 'shared1' }] },
    });
    await fetchAndPublish();
    expect(mockLoggedIn.scenInfo).toHaveBeenCalledWith('shared1');
  });

  it('reports an offline device as online 0 (status "0")', async () => {
    mockLoggedIn.scenInfo.mockResolvedValue(scenInfo({ status: '0' }));
    const devices = await fetchAndPublish();
    expect((devices.get('SN1') as { online: number }).online).toBe(0);
  });

  it('skips a site without a Solarbank instead of crashing', async () => {
    mockLoggedIn.scenInfo.mockResolvedValue(scenInfo({ list: [] }));
    const devices = await fetchAndPublish();
    expect(devices.size).toBe(0);
    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('has no Solarbank'),
    );
  });

  it('does not make API calls whose result is unused', async () => {
    await fetchAndPublish();
    expect(mockLoggedIn.energyAnalysis).not.toHaveBeenCalled();
    expect(mockLoggedIn.getRelateAndBindDevices).not.toHaveBeenCalled();
  });

  it('logs the first state quietly and warns on a state change', async () => {
    await fetchAndPublish();
    expect(log).toHaveBeenCalledWith(expect.any(String), 'Device SN1 is online');
    expect(warn).not.toHaveBeenCalled();

    mockLoggedIn.scenInfo.mockResolvedValue(scenInfo({ status: '0' }));
    await fetchAndPublish();
    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      'Device SN1 changed from online to offline',
    );
  });

  it('does not warn again while the state stays the same', async () => {
    await fetchAndPublish();
    await fetchAndPublish();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('isLoginValid()', () => {
  const { isLoginValid } = require('../../src/fetch');
  const now = new Date('2026-12-12T12:00:00Z');
  const login = (offsetSeconds: number) =>
    ({ token_expires_at: now.getTime() / 1000 + offsetSeconds } as never);

  it('is valid before expiry', () => {
    expect(isLoginValid(login(60), now)).toBe(true);
  });
  it('is invalid at and after expiry', () => {
    expect(isLoginValid(login(0), now)).toBe(false);
    expect(isLoginValid(login(-60), now)).toBe(false);
  });
});
