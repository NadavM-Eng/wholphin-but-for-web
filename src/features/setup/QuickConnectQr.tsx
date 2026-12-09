// The QR code beside a Quick Connect code: a phone already signed in scans it; at home it signs this device in with one tap, elsewhere the person types this code (owner; option E, security reviews 7 and 8).
import clsx from 'clsx'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { encode } from 'uqr'
import { getAppConfig } from '../../api/config'
import { qcDeviceLabel } from '../settings/qcPopupText'
import { quickConnectAwayUrl, quickConnectPageUrl, quickConnectTapUrl } from '../settings/quickConnectLink'
import styles from './QuickConnectQr.module.css'
import { useQrNonce } from './useQrNonce'

/** Dark modules as one SVG path, a run of modules per stroke (a 4-module quiet zone around them). */
function qrPath(data: boolean[][], quiet: number): string {
  let d = ''
  data.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!row[x]) {
        x++
        continue
      }
      let end = x
      while (end < row.length && row[end]) end++
      d += `M${x + quiet} ${y + quiet}h${end - x}v1h${x - end}z`
      x = end
    }
  })
  return d
}

export type QuickConnectQrProps = {
  /** The code on screen; null once it ran out (no number is asked for then). */
  code: string | null
  /**
   * `box`: the caption under it says what to do and, at home, how this device shows on the phone (Forgot password's
   * box). `dialog`: the Quick Connect dialog's "Scan" part, whose header already names the device (designer, QC-*).
   */
  layout?: 'box' | 'dialog'
  /** The code ran out: the QR fades (designer, QC-States 3). */
  dim?: boolean
  /** In the dialog, said in place of the home or away line ("This code ran out."). */
  note?: string
}

/**
 * The QR always draws dark on white, whatever the theme: phone cameras read that best. It points at the Quick Connect
 * page of the site's public address (/config.json `publicUrl`, else this page's own origin). At home, with one-tap
 * sign-in on, it also carries our server's number (new every 30 s) and the code, so the phone can ask once with one tap
 * (option E); a screen not at home says only that; otherwise only the page, where the code is typed (Q11).
 */
export function QuickConnectQr({ code, layout = 'box', dim = false, note }: QuickConnectQrProps) {
  const { t, i18n } = useTranslation()
  const qr = useQrNonce(code)
  const tap = qr && 'nonce' in qr ? qr : null
  const url = useMemo(() => {
    const base = getAppConfig().publicUrl ?? window.location.origin
    if (!qr || !code) return quickConnectPageUrl(base)
    return 'nonce' in qr ? quickConnectTapUrl(base, qr.nonce, code) : quickConnectAwayUrl(base)
  }, [qr, code])
  const matrix = useMemo(() => encode(url, { ecc: 'M', border: 0 }), [url])
  const quiet = 4
  const side = matrix.size + quiet * 2
  const dialog = layout === 'dialog'
  return (
    <figure className={clsx(styles.qr, dialog && styles.inDialog, dim && styles.dim)} data-quick-connect-qr={url}>
      <svg className={styles.code} viewBox={`0 0 ${side} ${side}`} role="img" aria-label={t('web_qc_qr_label')} shapeRendering="crispEdges">
        <rect width={side} height={side} fill="#fff" />
        <path d={qrPath(matrix.data, quiet)} fill="#000" />
      </svg>
      {dialog ? (
        <figcaption className={styles.dialogCaption} data-quick-connect-qr-caption={note ? 'note' : tap ? 'home' : 'away'}>
          <span className={styles.scanLine}>{t('web_qc_scan_caption')}</span>
          <span className={styles.sideLine}>{note ?? (tap ? t('web_qc_scan_home') : t('web_qc_scan_away'))}</span>
        </figcaption>
      ) : (
        <figcaption className={styles.caption}>
          {tap ? t('web_qc_scan_tap') : t('web_qc_scan')}
          {tap && (
            <span className={styles.device} data-quick-connect-qr-device>
              {t('web_qc_scan_device')}{' '}
              {/* the label is page-language text from our server's closed list: isolated in the page's direction */}
              <bdi dir={i18n.dir(i18n.language)}>{t('web_qc_popup_quoted', { text: qcDeviceLabel(t, tap.device) })}</bdi>
            </span>
          )}
        </figcaption>
      )}
    </figure>
  )
}
