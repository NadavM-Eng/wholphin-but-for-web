// The throwaway test Jellyfin instances (default on 8097, admin on 8098) and how a script picks one (--instance / TESTSRV_INSTANCE).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** Shared media and avatars: written by the generators for the default instance, mounted read-only into the others. */
const SHARED = path.join(REPO, 'dev/testserver/data');

/**
 * Each instance has its own container, compose project, config and cache, and its own URL / API key keys in
 * .env.local; users and passwords are the same everywhere. Live TV files (M3U, guide) sit under /media on the default
 * instance and under /config on the others, whose /media is read-only.
 */
export const INSTANCES = {
  default: {
    name: 'default',
    port: 8097,
    container: 'wholphin-web-test-jellyfin',
    compose: path.join(REPO, 'dev/testserver/docker-compose.yml'),
    data: SHARED,
    envUrl: 'TESTSRV_URL',
    envApiKey: 'TESTSRV_API_KEY',
    mediaReadOnly: false,
    liveTvDir: '/media/LiveTV',
  },
  admin: {
    name: 'admin',
    port: 8098,
    container: 'wholphin-web-test-jellyfin-admin',
    compose: path.join(REPO, 'dev/testserver/docker-compose.admin.yml'),
    data: path.join(SHARED, 'admin'),
    envUrl: 'TESTSRV_ADMIN_INSTANCE_URL',
    envApiKey: 'TESTSRV_ADMIN_INSTANCE_API_KEY',
    mediaReadOnly: true,
    liveTvDir: '/config/livetv',
  },
};

for (const i of Object.values(INSTANCES)) {
  i.url = `http://localhost:${i.port}`;
  i.media = path.join(SHARED, 'media');
  i.avatars = path.join(SHARED, 'avatars');
  i.m3u = `${i.liveTvDir}/channels.m3u`;
  i.guide = `${i.liveTvDir}/guide.xml`;
  /** host path of a container path under /config or /media */
  i.hostPath = (p) => (p.startsWith('/media/') ? path.join(i.media, p.slice(7)) : path.join(i.data, p.slice(1)));
}

/**
 * Picks the instance from `--instance <name>` / `--instance=<name>` in argv, else TESTSRV_INSTANCE, else default.
 * Returns the instance and argv without the flag. An unknown name stops the script.
 */
export function selectInstance(argv = process.argv.slice(2), env = process.env) {
  const rest = [];
  let name = env.TESTSRV_INSTANCE || 'default';
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === '--instance') name = argv[++k] ?? '';
    else if (a.startsWith('--instance=')) name = a.slice('--instance='.length);
    else rest.push(a);
  }
  const inst = INSTANCES[name];
  if (!inst) {
    console.error(`unknown test server instance "${name}" (known: ${Object.keys(INSTANCES).join(', ')})`);
    process.exit(2);
  }
  return { instance: inst, args: rest };
}
