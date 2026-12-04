// The admin panel's scenes: one file per area (admin-<area>.ts) listed here; every scene is adminOnly, so a crawl takes them only with --as admin.
import type { Scene } from '../types.ts'
import { adminLibrariesScenes } from './admin-libraries.ts'
import { adminOverviewScenes } from './admin-overview.ts'
import { adminServerScenes } from './admin-server.ts'
import { adminUsersScenes } from './admin-users.ts'

export const adminScenes: Scene[] = [...adminOverviewScenes, ...adminUsersScenes, ...adminServerScenes, ...adminLibrariesScenes]
