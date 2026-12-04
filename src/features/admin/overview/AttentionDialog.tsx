// "Needs attention" as a dialog the attention tile opens (design D has no list on the page): one line per problem (severity dot, title, detail, kind), a link to its subject when that subject is built.
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Dialog } from '../../../ui/overlays/Dialog'
import { AdminButton } from '../ui/AdminButton'
import { BlockEmpty, BlockLoading } from './BlockStates'
import dash from './Dash.module.css'
import styles from './Overview.module.css'
import { useAttentionLines } from './useAttentionLines'

export function AttentionDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { lines, isPending } = useAttentionLines()
  const headingId = useId()
  return (
    <Dialog open={open} onClose={onClose} variant="basic" elevation={1} label={t('web_admin_overview_attention')}>
      <section className={dash.attentionDialog} aria-labelledby={headingId} data-admin-attention-dialog>
      <h2 id={headingId} className={dash.panelTitle}>{t('web_admin_overview_attention')}</h2>
      {isPending && lines.length === 0 ? (
        <BlockLoading />
      ) : lines.length === 0 ? (
        <BlockEmpty text={t('web_admin_overview_attention_empty')} />
      ) : (
        <ul className={styles.list}>
          {lines.map((line) => {
            const content = (
              <>
                <span className={styles.attDot} data-tone={line.tone} role="img" aria-label={t(`web_admin_overview_tone_${line.tone}`)} />
                <span className={styles.attTitle} dir="auto" title={line.title}>
                  {line.title}
                </span>
                <span className={styles.attDetail} dir="auto" title={line.detail ?? undefined}>
                  {line.detail}
                </span>
                <span className={styles.attKind}>{line.kind}</span>
              </>
            )
            return (
              <li key={line.id}>
                {line.href ? (
                  <Link to={line.href} className={styles.attention} data-focusable data-admin-attention={line.id}>
                    {content}
                  </Link>
                ) : (
                  <div className={styles.attention} data-admin-attention={line.id}>
                    {content}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <div className={dash.dialogButtons}>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_overview_attention_close')}
        </AdminButton>
      </div>
      </section>
    </Dialog>
  )
}
