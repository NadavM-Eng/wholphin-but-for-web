// The "On this page" list beside an admin page (chips under the header on narrow windows); follows the card in view.
import clsx from 'clsx'
import { useEffect, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import styles from './TocList.module.css'

export type TocEntry = { id: string; label: string }

export type TocListProps = {
  entries: readonly TocEntry[]
}

export function TocList({ entries }: TocListProps) {
  const { t } = useTranslation()
  const [current, setCurrent] = useState<string | null>(entries[0]?.id ?? null)

  // The current entry is the first card whose top has passed the top fifth of the window.
  useEffect(() => {
    const els = entries.map((e) => document.getElementById(e.id)).filter((el): el is HTMLElement => el !== null)
    if (els.length === 0 || typeof IntersectionObserver === 'undefined') return
    const visible = new Set<string>()
    const io = new IntersectionObserver(
      (list) => {
        for (const item of list) {
          if (item.isIntersecting) visible.add(item.target.id)
          else visible.delete(item.target.id)
        }
        const first = entries.find((e) => visible.has(e.id))
        if (first) setCurrent(first.id)
      },
      { rootMargin: '0px 0px -60% 0px' },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [entries])

  const go = (e: MouseEvent, id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    e.preventDefault()
    setCurrent(id)
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  }

  return (
    <nav className={styles.toc} aria-label={t('web_admin_shell_on_this_page')}>
      <span className={styles.heading}>{t('web_admin_shell_on_this_page')}</span>
      {entries.map((e) => (
        <a
          key={e.id}
          href={`#${e.id}`}
          className={clsx(styles.link, current === e.id && styles.current)}
          aria-current={current === e.id ? 'location' : undefined}
          data-focusable
          onClick={(ev) => go(ev, e.id)}
        >
          {e.label}
        </a>
      ))}
    </nav>
  )
}
