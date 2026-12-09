// The item editor page (/item/:itemId/edit), administrators only: tabs for Details, Images, Identify and Manage (refresh, delete) of one title.
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { clearBackdrop } from '../../app/backdrop'
import { itemDestination, nav } from '../../app/nav'
import { Button, ErrorMessage, LoadingPage, MaterialIcon, TabRow } from '../../ui'
import { IdentifyTab } from './IdentifyTab'
import { ImagesTab } from './ImagesTab'
import styles from './ItemEdit.module.css'
import { itemTitleOf } from './itemTitle'
import { ManageTab } from './ManageTab'
import { MetadataTab } from './MetadataTab'
import { isEditableType } from './metadataModel'
import { useEditItem, useEditorInfo, useIsAdmin } from './useItemEdit'

const TABS = ['details', 'images', 'identify', 'manage'] as const
type Tab = (typeof TABS)[number]

export default function ItemEditPage() {
  const { t } = useTranslation()
  const { itemId = '' } = useParams()
  // The editor shows no picture of its own: clear the one the title page left.
  useEffect(() => clearBackdrop(), [itemId])
  const go = useNavigate()
  const isAdmin = useIsAdmin()
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  const tab: Tab = TABS.find((x) => x === asked) ?? 'details'
  const item = useEditItem(isAdmin ? itemId : '')
  const info = useEditorInfo(isAdmin ? itemId : '')

  if (!isAdmin) return <ErrorMessage title={t('web_item_edit_admins_only')} message={t('web_item_edit_admins_only_help')} />
  if (item.isPending) return <LoadingPage />
  if (item.isError || !item.data) return <ErrorMessage title={t('web_item_edit_load_failed')} action={<Button onClick={() => void item.refetch()}>{t('web_item_edit_retry')}</Button>} />
  const data = item.data
  if (!isEditableType(data.Type)) return <ErrorMessage title={t('web_item_edit_not_editable')} />

  const back = () => void go(data.Id ? itemDestination(data) : nav.home())
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <Button variant="icon" label={t('web_item_edit_back')} onClick={back}>
          <MaterialIcon name="arrow_back" size={24} />
        </Button>
        <h1 className={styles.headTitle} dir="auto">
          {t('web_item_edit_title', { p1: itemTitleOf(data) })}
        </h1>
      </div>
      <TabRow
        label={t('web_item_edit_tabs')}
        selectedKey={tab}
        tabs={TABS.map((key) => ({ key, label: t(`web_item_edit_tab_${key}`) }))}
        onSelect={(key) => setParams(key === 'details' ? {} : { tab: key }, { replace: true })}
      />
      {tab === 'details' && <MetadataTab key={data.Id} item={data} info={info.data} />}
      {tab === 'images' && <ImagesTab key={data.Id} item={data} />}
      {tab === 'identify' && <IdentifyTab key={data.Id} item={data} />}
      {tab === 'manage' && <ManageTab key={data.Id} item={data} />}
    </div>
  )
}
