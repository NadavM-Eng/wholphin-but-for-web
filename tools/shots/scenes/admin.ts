// The admin panel's scenes: one file per area (admin-<area>.ts) listed here; every scene is adminOnly, so a crawl takes them only with --as admin.
import type { Scene } from '../types.ts'
import { adminAuditScenes } from './admin-audit.ts'
import { adminDevicesScenes } from './admin-devices.ts'
import { adminPlaybackScenes } from './admin-playback.ts'
import { adminLibrariesScenes } from './admin-libraries.ts'
import { adminMotionScenes } from './admin-motion.ts'
import { adminOverviewScenes } from './admin-overview.ts'
import { adminScrolledScenes } from './admin-scrolled.ts'
import { adminServerScenes } from './admin-server.ts'
import { adminUsersScenes } from './admin-users.ts'

export const adminScenes: Scene[] = [...adminOverviewScenes, ...adminUsersScenes, ...adminServerScenes, ...adminLibrariesScenes, ...adminDevicesScenes, ...adminPlaybackScenes, ...adminAuditScenes, ...adminMotionScenes, ...adminScrolledScenes]
