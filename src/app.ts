 
import express, { Express } from 'express';
import { fetchDeviceStats } from './fetch';
import { anonymizeConfig, getConfig } from './config';
import { consoleLogger } from './logger';
import { DeviceStats, isStale, renderMetrics } from './metrics';
import sleep from './utils';

const app: Express = express();

const config = getConfig();
const logger = consoleLogger(config.verbose);
const port = config.httpPort;
const device = config.deviceSn;

let devices: Map<string, DeviceStats> = new Map<string, DeviceStats>();
let lastSuccess: number | null = null;

function restService() {
  app.get('/', (req, res) => {
    const stale = isStale(lastSuccess, Date.now(), config.pollInterval);
    const deviceInfo = stale ? undefined : devices.get(device);
    if (!deviceInfo) {
      // eslint-disable-next-line no-console
      console.log('No data available');
    }
    res.type('txt');
    res.send(renderMetrics(deviceInfo));
  });

  app.listen(port, () => {
    // eslint-disable-next-line no-console
    console.log(`Exporter listening on port ${port}`);
  });
}
async function run(): Promise<void> {
  logger.log(JSON.stringify(anonymizeConfig(config)));

  for (;;) {
    const start = new Date().getTime();
    try {
      // eslint-disable-next-line no-await-in-loop
      devices = await fetchDeviceStats();
      lastSuccess = Date.now();
    } catch (e) {
      logger.warn('Failed fetching or publishing printer data', e);
    }
    const end = new Date().getTime() - start;
    const sleepInterval = config.pollInterval * 1000 - end;
    logger.log(`Sleeping for ${sleepInterval}ms...`);
    // eslint-disable-next-line no-await-in-loop
    await sleep(sleepInterval);
  }
}

run()
  .then(() => {
    logger.log('Done');
  })
  .catch((err) => {
    logger.error(err);
    process.exit(1);
  });

restService();
