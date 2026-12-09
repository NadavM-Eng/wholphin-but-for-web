// The Add / Edit guide provider dialog (sheet S-LiveTv): XMLTV (a file or an address, optional categories) or Schedules Direct (sign in, then country, postcode and lineup), for all tuners or chosen ones.
import type { ListingsProviderInfo, TunerHostInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminSwitch } from '../ui/AdminSwitch'
import { useDefaultProvider, useFileFetchers, useRemoveProvider, useSaveProvider, useSdCountries, useSdLineups } from '../api/livetv'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { CheckList } from '../ui/CheckList'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import dialog from '../users/UserDialogs.module.css'
import { FilePicker } from './FilePicker'
import styles from './LiveTv.module.css'
import { joinCategories, PROVIDER_SD, PROVIDER_XMLTV, sameType, sdCountries, splitCategories } from './liveTvModel'

/** The provider being edited, or `'new'`; null when closed. */
export type ProviderDialogTarget = ListingsProviderInfo | 'new' | null

export function ProviderDialog({ target, tuners, onClose }: { target: ProviderDialogTarget; tuners: readonly TunerHostInfo[]; onClose: () => void }) {
  const { t } = useTranslation()
  const save = useSaveProvider()
  return (
    <AdminDialog open={target != null} onClose={onClose} label={t(target === 'new' ? 'web_admin_livetv_add_provider_title' : 'web_admin_livetv_edit_provider_title')} size="form" busy={save.isPending} marker="admin-livetv-provider">
      {target != null && <ProviderForm target={target} tuners={tuners} save={save} onClose={onClose} />}
    </AdminDialog>
  )
}

type Cats = { movies: string; kids: string; news: string; sports: string }
const catsOf = (p: ListingsProviderInfo): Cats => ({
  movies: joinCategories(p.MovieCategories),
  kids: joinCategories(p.KidsCategories),
  news: joinCategories(p.NewsCategories),
  sports: joinCategories(p.SportsCategories),
})

function ProviderForm({ target, tuners, save, onClose }: { target: ListingsProviderInfo | 'new'; tuners: readonly TunerHostInfo[]; save: ReturnType<typeof useSaveProvider>; onClose: () => void }) {
  const { t } = useTranslation()
  const editing = target !== 'new'
  const base: ListingsProviderInfo = editing ? target : { Type: PROVIDER_XMLTV, EnableAllTuners: true }
  const [type, setType] = useState(base.Type ?? PROVIDER_XMLTV)
  const sd = sameType(type, PROVIDER_SD)
  const [path, setPath] = useState(base.Path ?? '')
  // a new provider starts from the server's default categories until one is typed
  const [typedCats, setCats] = useState<Cats | null>(editing ? catsOf(base) : null)
  const defaults = useDefaultProvider(!editing)
  const cats: Cats = typedCats ?? (defaults.data ? catsOf(defaults.data) : { movies: '', kids: '', news: '', sports: '' })
  const [allTuners, setAllTuners] = useState(base.EnableAllTuners !== false)
  const [chosen, setChosen] = useState<string[]>(base.EnabledTuners ?? [])
  const [user, setUser] = useState(base.Username ?? '')
  const [password, setPassword] = useState('')
  // the provider the sign-in saved (Schedules Direct needs one for its lineups); an edited one is signed in already
  const [providerId, setProviderId] = useState<string | null>(editing && sd ? (base.Id ?? null) : null)
  // the user name and password the sign-in was made with: changing either asks for a new sign-in
  const [signedWith, setSignedWith] = useState<string | null>(editing && sd ? JSON.stringify([base.Username ?? '', '']) : null)
  const [country, setCountry] = useState(base.Country ?? '')
  const [postcode, setPostcode] = useState(base.ZipCode ?? '')
  const [lineup, setLineup] = useState(base.ListingsId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [browsing, setBrowsing] = useState(false)
  const files = useFileFetchers()
  const countries = useSdCountries(sd && providerId != null)
  const lineups = useSdLineups(sd ? providerId : null, country, postcode)
  const remove = useRemoveProvider()

  // a Schedules Direct sign-in saves a provider; leaving without adding it takes that half-made provider away again
  const created = useRef<string | null>(null)
  const done = useRef(false)
  const removeRef = useRef(remove.mutate)
  useEffect(() => {
    removeRef.current = remove.mutate
  }, [remove.mutate])
  useEffect(
    () => () => {
      if (created.current && !done.current) removeRef.current(created.current)
    },
    [],
  )

  const tunerScope = { EnableAllTuners: allTuners, EnabledTuners: allTuners ? [] : chosen }
  const finish = () => {
    done.current = true
    notice(t(editing ? 'web_admin_livetv_provider_saved' : 'web_admin_livetv_provider_added'))
    onClose()
  }

  const signIn = () => {
    setError(null)
    save.mutate(
      { info: { ...(editing ? base : {}), Id: providerId ?? base.Id, Type: PROVIDER_SD, Username: user.trim(), Password: password || base.Password, ...tunerScope }, validateLogin: true },
      {
        onSuccess: (info) => {
          if (!editing && !providerId) created.current = info.Id ?? null
          setProviderId(info.Id ?? null)
          setSignedWith(JSON.stringify([user.trim(), password]))
        },
        onError: () => setError(t('web_admin_livetv_sign_in_failed')),
      },
    )
  }

  const submit = () => {
    setError(null)
    if (sd) {
      if (!providerId || !lineup) return
      save.mutate(
        {
          info: { ...(editing ? base : {}), Id: providerId, Type: PROVIDER_SD, Username: user.trim(), Password: password || base.Password, Country: country, ZipCode: postcode.trim(), ListingsId: lineup, ...tunerScope },
          validateListings: true,
        },
        { onSuccess: finish, onError: () => setError(t('web_admin_livetv_sd_failed')) },
      )
      return
    }
    if (path.trim() === '') return
    save.mutate(
      {
        info: {
          ...base,
          Type: PROVIDER_XMLTV,
          Path: path.trim(),
          MovieCategories: splitCategories(cats.movies),
          KidsCategories: splitCategories(cats.kids),
          NewsCategories: splitCategories(cats.news),
          SportsCategories: splitCategories(cats.sports),
          ...tunerScope,
        },
        validateListings: true,
      },
      { onSuccess: finish, onError: () => setError(t('web_admin_livetv_xmltv_failed')) },
    )
  }

  if (browsing) {
    return (
      <div className={dialog.dialog} data-admin-livetv-browse>
        <h2 className={dialog.title}>{t('web_admin_livetv_choose_file')}</h2>
        <FilePicker
          fetchEntries={files.fetchEntries}
          fetchDrives={files.fetchDrives}
          initialPath={path}
          onCancel={() => setBrowsing(false)}
          onPick={(p) => {
            setPath(p)
            setError(null)
            setBrowsing(false)
          }}
        />
      </div>
    )
  }

  const errorLine = error && (
    <span className={dialog.error} role="alert" data-admin-field-error>
      <LineIcon name="error" size={18} />
      {error}
    </span>
  )
  const countryList = sdCountries(countries.data)
  const signedIn = providerId != null && signedWith === JSON.stringify([user.trim(), password])
  const canAdd = sd ? signedIn && lineup !== '' : path.trim() !== ''
  const cat = (k: keyof Cats, labelKey: string) => (
    <label className={dialog.field}>
      <span className={dialog.label}>{t(labelKey)}</span>
      <TextInput value={cats[k]} onChange={(v) => setCats({ ...cats, [k]: v })} label={t(labelKey)} width="full" name={`cat-${k}`} />
    </label>
  )

  return (
    <form
      className={dialog.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      data-admin-livetv-provider-form
    >
      <h2 className={dialog.title}>{t(editing ? 'web_admin_livetv_edit_provider_title' : 'web_admin_livetv_add_provider_title')}</h2>
      <div className={dialog.field}>
        <span className={dialog.label}>{t('web_admin_livetv_provider')}</span>
        <Select
          value={sd ? PROVIDER_SD : PROVIDER_XMLTV}
          onChange={(v) => {
            setType(v)
            setError(null)
          }}
          options={[
            { value: PROVIDER_XMLTV, label: t('web_admin_livetv_kind_xmltv') },
            { value: PROVIDER_SD, label: t('web_admin_livetv_kind_sd') },
          ]}
          label={t('web_admin_livetv_provider')}
          width={512}
          disabled={editing || signedIn}
          name="provider-type"
        />
      </div>

      {sd ? (
        <>
          <div className={styles.pair}>
            <label className={dialog.field}>
              <span className={dialog.label}>{t('web_admin_livetv_sd_user')}</span>
              <TextInput value={user} onChange={setUser} label={t('web_admin_livetv_sd_user')} width="full" autoComplete="username" name="sd-user" />
            </label>
            <label className={dialog.field}>
              <span className={dialog.label}>{t('web_admin_livetv_sd_password')}</span>
              <TextInput value={password} onChange={setPassword} label={t('web_admin_livetv_sd_password')} width="full" type="password" autoComplete="current-password" placeholder={editing && base.Password ? '••••••••' : undefined} name="sd-password" />
            </label>
          </div>
          {signedIn ? (
            <span className={styles.okLine} role="status" data-admin-livetv-signed-in>
              <LineIcon name="ok" size={18} />
              {t('web_admin_livetv_signed_in')}
            </span>
          ) : (
            <span>
              <AdminButton kind="outline" onClick={signIn} disabled={user.trim() === '' || (password === '' && !base.Password)} loading={save.isPending} data-admin-livetv-sign-in>
                {t('web_admin_livetv_sign_in')}
              </AdminButton>
            </span>
          )}
          {!signedIn && errorLine}
          {signedIn && (
            <>
              <div className={styles.pair}>
                <div className={dialog.field}>
                  <span className={dialog.label}>{t('web_admin_livetv_country')}</span>
                  <Select
                    value={country}
                    onChange={(v) => {
                      setCountry(v)
                      setLineup('')
                    }}
                    options={[{ value: '', label: t('web_admin_livetv_country_choose'), disabled: true }, ...countryList.map((c) => ({ value: c.value, label: c.label }))]}
                    label={t('web_admin_livetv_country')}
                    width={200}
                    name="sd-country"
                  />
                </div>
                <label className={dialog.field}>
                  <span className={dialog.label}>{t('web_admin_livetv_postcode')}</span>
                  <TextInput
                    value={postcode}
                    onChange={(v) => {
                      setPostcode(v)
                      setLineup('')
                    }}
                    label={t('web_admin_livetv_postcode')}
                    width={140}
                    placeholder={countryList.find((c) => c.value === country)?.example || undefined}
                    name="sd-postcode"
                  />
                </label>
              </div>
              <div className={dialog.field}>
                <span className={dialog.label}>{t('web_admin_livetv_lineup')}</span>
                <Select
                  value={lineup}
                  onChange={setLineup}
                  options={[{ value: '', label: t('web_admin_livetv_lineup_choose'), disabled: true }, ...(lineups.data ?? []).filter((l) => l.Id).map((l) => ({ value: l.Id as string, label: l.Name ?? (l.Id as string) }))]}
                  label={t('web_admin_livetv_lineup')}
                  width={512}
                  disabled={!lineups.data?.length}
                  name="sd-lineup"
                />
                {lineups.isFetching ? (
                  <span className={dialog.help}>{t('web_admin_livetv_lineups_loading')}</span>
                ) : lineups.isError ? (
                  <span className={dialog.error}>{t('web_admin_livetv_lineups_failed')}</span>
                ) : lineups.data && lineups.data.length === 0 ? (
                  <span className={dialog.help}>{t('web_admin_livetv_lineups_none')}</span>
                ) : null}
              </div>
              {errorLine}
            </>
          )}
        </>
      ) : (
        <>
          <div className={dialog.field}>
            <span className={dialog.label}>{t('web_admin_livetv_file_or_address')}</span>
            <span className={styles.withButton}>
              <TextInput
                value={path}
                onChange={(v) => {
                  setPath(v)
                  setError(null)
                }}
                label={t('web_admin_livetv_file_or_address')}
                width="full"
                mono
                invalid={!!error}
                className={styles.grow}
                name="xmltv-path"
              />
              <AdminButton kind="outline" onClick={() => setBrowsing(true)} data-admin-livetv-browse-file>
                {t('web_admin_livetv_browse')}
              </AdminButton>
            </span>
            {errorLine}
          </div>
          <details className={styles.details} open={editing ? Object.values(cats).some(Boolean) : true}>
            <summary className={styles.summary}>{t('web_admin_livetv_categories')}</summary>
            <p className={dialog.help}>{t('web_admin_livetv_categories_help')}</p>
            <div className={styles.catGrid}>
              {cat('movies', 'web_admin_livetv_cat_movies')}
              {cat('kids', 'web_admin_livetv_cat_kids')}
              {cat('news', 'web_admin_livetv_cat_news')}
              {cat('sports', 'web_admin_livetv_cat_sports')}
            </div>
          </details>
        </>
      )}

      {(!sd || signedIn) && (
        <>
          <div className={dialog.switchRow}>
            <span>{t('web_admin_livetv_for_all_tuners')}</span>
            <AdminSwitch checked={allTuners} onChange={setAllTuners} label={t('web_admin_livetv_for_all_tuners')} />
          </div>
          {!allTuners && (
            <CheckList items={tuners.filter((x) => x.Id).map((x) => ({ value: x.Id as string, label: x.FriendlyName || x.Url || (x.Id as string) }))} value={chosen} onChange={setChosen} label={t('web_admin_livetv_tuners')} column />
          )}
        </>
      )}
      {sd && <p className={dialog.help}>{t('web_admin_livetv_sd_account')}</p>}

      <div className={dialog.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose} disabled={save.isPending}>
          {t('web_admin_livetv_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={!canAdd || (!sd && !!error)} loading={save.isPending && (!sd || signedIn)} data-admin-livetv-provider-save>
          {t(editing ? 'web_admin_livetv_save' : 'web_admin_livetv_add_provider_button')}
        </AdminButton>
      </div>
    </form>
  )
}
