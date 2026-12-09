// The app's one client of our server's settings routes, sending the signed-in session's Jellyfin authorization.
import { getSession } from '../session'
import { createSettingsApi } from './client'

export const settingsApi = createSettingsApi({ authorization: () => getSession()?.api.authorizationHeader ?? null })
