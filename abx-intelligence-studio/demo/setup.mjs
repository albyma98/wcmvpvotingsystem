import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const demo = dirname(fileURLToPath(import.meta.url));
const mcp = resolve(demo, '../../abx-mcp');

function execute(label, command, args, settings = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', timeout: 240_000, windowsHide: true, ...settings });
  if (result.error || result.status !== 0) {
    throw new Error(`${label} failed (${result.error?.code ?? result.signal ?? `exit ${result.status}`})`);
  }
}

export async function makeFixture() {
  const temp = await mkdtemp(join(tmpdir(), 'abx-studio-fixture-'));
  const close = () => rm(temp, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  try {
    const source = join(temp, 'fixture.go');
    const overlay = join(temp, 'overlay.json');
    const schema = join(temp, 'schema.sql');
    const databaseWork = join(temp, 'generated');
    const extension = process.platform === 'win32' ? '.exe' : '';
    const server = join(temp, `abx-mcp${extension}`);
    const init = join(temp, `abx-fixture${extension}`);
    await mkdir(databaseWork, { mode: 0o700 });
    await copyFile(join(demo, 'fixture.go.txt'), source);
    await writeFile(overlay, JSON.stringify({ Replace: { [join(mcp, 'cmd', 'abx-mobile-pilot', 'main.go')]: source } }));
    const pilot = await readFile(join(mcp, 'internal', 'mobilepilot', 'fixture.sql'), 'utf8');
    const ddl = pilot.split(/^INSERT INTO organizations/m)[0];
    if (!ddl.startsWith('CREATE TABLE organizations') || ddl.length === pilot.length) throw new Error('Pilot fixture schema changed');
    await writeFile(schema, ddl);
    const go = process.env.ABX_STUDIO_GO ?? 'go';
    const settings = { cwd: mcp, env: { ...process.env, CGO_ENABLED: '0', GOMAXPROCS: process.env.GOMAXPROCS ?? '4' } };
    execute('Build of the MCP reader', go, ['build', '-p=4', '-mod=readonly', '-trimpath', '-o', server, './cmd/abx-mcp'], settings);
    execute('Build of the synthetic fixture producer', go, ['build', '-p=4', '-mod=readonly', '-trimpath', '-overlay', overlay, '-o', init, './cmd/abx-mobile-pilot'], settings);
    execute('Synthetic snapshot generation', init, ['-schema', schema, '-work', databaseWork]);
    const args = ['-snapshot', join(databaseWork, 'snapshot'), '-config', join(databaseWork, 'scope.json')];
    const connection = join(temp, 'connection.json');
    await writeFile(connection, JSON.stringify({ transport: 'stdio', command: server, args, timeoutMs: 20000 }), { mode: 0o600 });
    return { connection, command: server, args, close };
  } catch (error) {
    await close();
    throw error;
  }
}
