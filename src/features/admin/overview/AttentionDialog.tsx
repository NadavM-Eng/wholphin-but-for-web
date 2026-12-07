// "Needs attention" as a dialog the attention tile opens (board S-Overview-Users): one line per problem (severity dot, what, the detail under it, where it is fixed with a chevron), each line a link to that place when it is built; Close.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import styles from './AttentionDialog.module.css'
import { BlockEmpty, BlockLoading } from './BlockStates'
import { useAttentionLines } from './useAttentionLines'

export function AttentionDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { lines, isPending } = useAttentionLines()
  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      title={t('web_admin_overview_attention')}
      icon="attention"
      size="form"
      marker="admin-attention-dialog"
      buttons={
        <AdminButton kind="primary" onClick={onClose}>
          {t('web_admin_overview_attention_close')}
        </AdminButton>
      }
    >
      {isPending && lines.length === 0 ? (
        <BlockLoading />
      ) : lines.length === 0 ? (
        <BlockEmpty text={t('web_admin_overview_attention_empty')} />
      ) : (
        <ul className={styles.list}>
          {lines.map((line) => {
            const content = (
              <>
                <span className={styles.dot} data-tone={line.tone} role="img" aria-label={t(`web_admin_overview_tone_${line.tone}`)} />
                <span className={styles.text}>
                  <span className={styles.title} dir="auto" data-tip={line.title} data-tip-when="overflow">
                    {line.title}
                  </span>
                  {line.detail && (
                    <span className={styles.detail} dir="auto" data-tip={line.detail} data-tip-when="overflow">
                      {line.detail}
                    </span>
                  )}
                </span>
                <span className={styles.kind}>{line.kind}</span>
                {line.href && (
                  <svg className={styles.chevron} viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M10 6l6 6-6 6" />
                  </svg>
                )}
              </>
            )
            return (
              <li key={line.id} data-admin-row>
                {line.href ? (
                  <Link to={line.href} className={styles.line} onClick={onClose} data-focusable data-admin-attention={line.id}>
                    {content}
                  </Link>
                ) : (
                  <div className={styles.line} data-admin-attention={line.id}>
                    {content}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </AdminDialog>
  )
}
