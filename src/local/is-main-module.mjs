import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * True when the module is the script Node was started with, also when it was started through a symlink such as the
 * server's /opt/tsa-platform/current: Node loads the main module from its real path, so compare real paths.
 */
export function isMainModule(importMetaUrl) {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === importMetaUrl;
  } catch {
    return false;
  }
}
