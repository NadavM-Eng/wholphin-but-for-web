// The breadcrumb above an admin page title: Admin, then the parents; chevrons flip in right-to-left languages.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import { MaterialIcon } from '../../../ui'
import styles from './Breadcrumb.module.css'

export type Crumb = {
  label: string
  /** Missing on the last crumb, which is the page itself. */
  to?: string
}

export type BreadcrumbProps = {
  /** The trail after "Admin". */
  crumbs: readonly Crumb[]
}

export function Breadcrumb({ crumbs }: BreadcrumbProps) {
  const { t, i18n } = useTranslation()
  const trail: Crumb[] = [{ label: t('web_admin_shell_title'), to: nav.admin.overview() }, ...crumbs]
  return (
    <nav aria-label={t('web_admin_shell_breadcrumb')}>
      <ol className={styles.crumb}>
        {trail.map((c, i) => (
          <li key={`${i}-${c.label}`} className={styles.item}>
            {i > 0 && <MaterialIcon name="chevron_right" size={16} mirror={i18n.dir() === 'rtl'} />}
            {c.to && i < trail.length - 1 ? (
              <Link to={c.to} className={styles.link} data-focusable>
                {c.label}
              </Link>
            ) : (
              <span aria-current={i === trail.length - 1 ? 'page' : undefined}>{c.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
