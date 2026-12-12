import { DeviceStats, isStale, renderMetrics } from '../../src/metrics';

const stats: DeviceStats = {
  online: 1,
  solar_pv1: 100,
  solar_pv2: 0,
  solar_pv3: 0,
  solar_pv4: 0,
  solar_total: 257.4,
  bat_soc: 8,
  battery_charge: 120.6,
  battery_discharge: 0,
  to_home: 36,
};

function value(text: string, name: string): string | undefined {
  return text.split('\n').find((l) => l.startsWith(`${name} `))?.split(' ')[1];
}

describe('renderMetrics()', () => {
  it('reports status -1 and no values without data', () => {
    const text = renderMetrics(undefined);
    expect(value(text, 'solar_api_status')).toBe('-1');
    expect(text).not.toContain('solar_now_p');
    expect(text).not.toContain('solar_device_online');
  });

  it('reports status 0 and all values rounded to integers', () => {
    const text = renderMetrics(stats);
    expect(value(text, 'solar_api_status')).toBe('0');
    expect(value(text, 'solar_device_online')).toBe('1');
    expect(value(text, 'solar_now_p')).toBe('257');
    expect(value(text, 'solar_now_bat')).toBe('8');
    expect(value(text, 'solar_now_bat_charge_p')).toBe('121');
    expect(value(text, 'solar_now_bat_discharge_p')).toBe('0');
    expect(value(text, 'solar_now_grid')).toBe('36');
  });

  it('passes offline devices through as solar_device_online 0', () => {
    expect(value(renderMetrics({ ...stats, online: 0 }), 'solar_device_online')).toBe('0');
  });

  it('has a HELP and TYPE line for every metric', () => {
    const text = renderMetrics(stats);
    const names = text
      .split('\n')
      .filter((l) => /^solar_/.test(l))
      .map((l) => l.split(' ')[0]);
    expect(names).toHaveLength(7);
    names.forEach((n) => {
      expect(text).toContain(`# HELP ${n} `);
      expect(text).toContain(`# TYPE ${n} gauge`);
    });
  });

  it('documents solar_now_bat as percent 0-100 and status 0 as normal', () => {
    const text = renderMetrics(stats);
    expect(text).toMatch(/# HELP solar_now_bat .*0-100/);
    expect(text).toMatch(/# HELP solar_api_status .*0 \(data available\)/);
  });
});

describe('isStale()', () => {
  const now = 1_000_000_000;
  it('is stale before the first successful poll', () => {
    expect(isStale(null, now, 120)).toBe(true);
  });
  it('is fresh within three poll intervals', () => {
    expect(isStale(now - 120_000, now, 120)).toBe(false);
    expect(isStale(now - 360_000, now, 120)).toBe(false);
  });
  it('is stale after more than three poll intervals', () => {
    expect(isStale(now - 360_001, now, 120)).toBe(true);
  });
});
