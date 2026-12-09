// A plugin's picture (from its repository) or, without one, a tile with its initials on a colour taken from its id (boards PL-Installed, PL-Catalogue).
import { useState } from 'react'
import { idColorCss } from '../../../ui/lib/idColor'
import styles from './Plugins.module.css'
import { initials } from './pluginsModel'

export function PluginIcon({ id, name, image, size = 48 }: { id: string; name: string; image?: string | null; size?: 28 | 40 | 48 }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className={styles.icon} data-size={size} style={{ ['--plugin-color' as string]: idColorCss(id, 0.85) }} aria-hidden="true">
      {image && !failed ? <img src={image} alt="" loading="lazy" onError={() => setFailed(true)} /> : initials(name)}
    </span>
  )
}
