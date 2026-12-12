import { anonymizeConfig, getConfig } from '../../src/config';

jest.mock('dotenv', () => ({ config: jest.fn() }));

const KEYS = [
  'ANKER_USERNAME',
  'ANKER_PASSWORD',
  'ANKER_COUNTRY',
  'DEVICE_SN',
  'HTTP_PORT',
  'S2M_LOGIN_STORE',
  'S2M_POLL_INTERVAL',
  'LOG_VERBOSE',
];

describe('getConfig()', () => {
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    KEYS.forEach((k) => {
      saved[k] = process.env[k];
      delete process.env[k];
    });
    process.env.ANKER_USERNAME = 'user@example.com';
    process.env.ANKER_PASSWORD = 'secret';
    process.env.ANKER_COUNTRY = 'DE';
    process.env.DEVICE_SN = 'SN123';
  });
  afterEach(() => {
    KEYS.forEach((k) => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    });
    jest.restoreAllMocks();
  });

  it('applies defaults for optional variables', () => {
    expect(getConfig()).toEqual({
      username: 'user@example.com',
      password: 'secret',
      country: 'DE',
      deviceSn: 'SN123',
      httpPort: 3000,
      loginStore: 'auth.data',
      pollInterval: 120,
      verbose: false,
    });
  });

  it('reads overrides', () => {
    process.env.HTTP_PORT = '9400';
    process.env.S2M_LOGIN_STORE = '/data/auth.json';
    process.env.S2M_POLL_INTERVAL = '60';
    process.env.LOG_VERBOSE = 'true';
    expect(getConfig()).toMatchObject({
      httpPort: 9400,
      loginStore: '/data/auth.json',
      pollInterval: 60,
      verbose: true,
    });
  });

  it('treats anything but "true" as verbose=false', () => {
    process.env.LOG_VERBOSE = '1';
    expect(getConfig().verbose).toBe(false);
  });

  it('exits when a required variable is missing', () => {
    delete process.env.DEVICE_SN;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => undefined) as never);
    getConfig();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('yields NaN for a non-numeric port (documents current behaviour)', () => {
    process.env.HTTP_PORT = 'abc';
    expect(Number.isNaN(getConfig().httpPort)).toBe(true);
  });
});

describe('anonymizeConfig()', () => {
  it('hides the password and leaves the rest untouched', () => {
    const config = {
      username: 'u',
      password: 'secret',
      country: 'DE',
      deviceSn: 'SN',
      httpPort: 1,
      loginStore: 'x',
      pollInterval: 1,
      verbose: false,
    };
    const out = anonymizeConfig(config);
    expect(out.password).toBe('***');
    expect(out.username).toBe('u');
    expect(config.password).toBe('secret');
  });
});
