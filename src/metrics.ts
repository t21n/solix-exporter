export interface DeviceStats {
  online: number;
  solar_pv1: number;
  solar_pv2: number;
  solar_pv3: number;
  solar_pv4: number;
  solar_total: number;
  bat_soc: number;
  battery_charge: number;
  battery_discharge: number;
  to_home: number;
}

/**
 * True when the last successful poll is older than three poll intervals (or there
 * has been none). The exporter then reports `solar_api_status -1` instead of
 * serving frozen values as if they were fresh.
 */
export function isStale(
  lastSuccess: number | null,
  now: number,
  pollIntervalSeconds: number,
): boolean {
  if (lastSuccess == null) {
    return true;
  }
  return now - lastSuccess > pollIntervalSeconds * 3 * 1000;
}

export function renderMetrics(info: DeviceStats | undefined): string {
  if (!info) {
    return `# HELP solar_api_status Status of the Solix API, 0 (data available), -1 (no or stale data)
# TYPE solar_api_status gauge
solar_api_status -1
`;
  }
  return `# HELP solar_api_status Status of the Solix API, 0 (data available), -1 (no or stale data)
# TYPE solar_api_status gauge
solar_api_status 0
# HELP solar_device_online Whether the Solarbank is connected to the Anker cloud, 1 (online), 0 (offline, other values are stale)
# TYPE solar_device_online gauge
solar_device_online ${Math.round(info.online)}
# HELP solar_now_p current watt of solar
# TYPE solar_now_p gauge
solar_now_p ${Math.round(info.solar_total)}
# HELP solar_now_bat battery state of charge in percent (0-100)
# TYPE solar_now_bat gauge
solar_now_bat ${Math.round(info.bat_soc)}
# HELP solar_now_bat_charge_p current power for charging in watt
# TYPE solar_now_bat_charge_p gauge
solar_now_bat_charge_p ${Math.round(info.battery_charge)}
# HELP solar_now_bat_discharge_p current power for discharging in watt
# TYPE solar_now_bat_discharge_p gauge
solar_now_bat_discharge_p ${Math.round(info.battery_discharge)}
# HELP solar_now_grid current watt to grid
# TYPE solar_now_grid gauge
solar_now_grid ${Math.round(info.to_home)}
`;
}
