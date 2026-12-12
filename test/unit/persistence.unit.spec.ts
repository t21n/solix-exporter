import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { FilePersistence } from '../../src/persistence';

describe('FilePersistence', () => {
  let dir: string;
  let file: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'solix-persist-'));
    file = path.join(dir, 'auth.data');
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('stores and retrieves data', async () => {
    const p = new FilePersistence<{ a: number }>(file);
    await p.store({ a: 1 });
    expect(await p.retrieve()).toEqual({ a: 1 });
  });

  it('returns null when the file does not exist', async () => {
    expect(await new FilePersistence(file).retrieve()).toBeNull();
  });

  it('returns null for a corrupt file instead of failing every poll', async () => {
    await fs.writeFile(file, '{"auth_token": "abc', 'utf8');
    expect(await new FilePersistence(file).retrieve()).toBeNull();
  });

  it('returns null for an empty file', async () => {
    await fs.writeFile(file, '', 'utf8');
    expect(await new FilePersistence(file).retrieve()).toBeNull();
  });

  it('rethrows other errors (e.g. path is a directory)', async () => {
    await expect(new FilePersistence(dir).retrieve()).rejects.toThrow();
  });

  it('overwrites previously stored data', async () => {
    const p = new FilePersistence<{ a: number }>(file);
    await p.store({ a: 1 });
    await p.store({ a: 2 });
    expect(await p.retrieve()).toEqual({ a: 2 });
  });
});
