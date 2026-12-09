// The admin panel's switch: the app's switch with design D's off state (a grey thumb and outline, boards K-Controls and the user page), used everywhere in the admin panel so no off switch looks "on".
import clsx from 'clsx'
import { Switch, type SwitchProps } from '../../../ui/inputs/Switch'
import styles from './AdminSwitch.module.css'

export function AdminSwitch({ className, ...props }: SwitchProps) {
  return <Switch {...props} className={clsx(styles.switch, className)} />
}
