import { useEffect, useState } from 'react'
import { fetchAddress } from '../api/address'
import { QrCode } from '../chat/QrCode'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'

/** The addresses of the box on the home network, as `http://` text; the IP line is absent when the box found no address. */
function homeUrls({ mdns_name, port, lan_ips }: { mdns_name: string; port: number; lan_ips: string[] }): { main: string; ip: string | null } {
  return { main: `http://${mdns_name}:${port}`, ip: lan_ips[0] ? `http://${lan_ips[0]}:${port}` : null }
}

/** "At home, open this address": shared by both refused Administration pages. Renders nothing while loading or when the box cannot tell its address. */
export function HomeAddressCard() {
  const { t } = useI18n()
  const toast = useToast()
  const [urls, setUrls] = useState<ReturnType<typeof homeUrls> | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchAddress(controller.signal).then(
      (address) => setUrls(homeUrls(address)),
      () => undefined, // without an address the page still has Setup Help
    )
    return () => controller.abort()
  }, [])

  if (!urls) return null

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast({ text: t('ad.copied') }),
      () => toast({ text: t('error.UNKNOWN') }),
    )

  const line = (label: string, url: string, main: boolean) => (
    <div className={main ? 'au-addr lead' : 'au-addr'}>
      <span className="k">{label}</span>
      <div className="v">
        <code>
          <span>{url.slice(0, url.lastIndexOf(':'))}</span>
          <wbr />
          <span>{url.slice(url.lastIndexOf(':'))}</span>
        </code>
        <button type="button" className="btn text" onClick={() => copy(url)}>
          {t('ad.copy')}
        </button>
      </div>
    </div>
  )

  return (
    <section className="au-home" aria-labelledby="au-home-t">
      <div className="au-home-tx">
        <h3 id="au-home-t">{t('ho.title')}</h3>
        {line(t('ho.main'), urls.main, true)}
        {urls.ip && line(t('ho.ip'), urls.ip, false)}
        <p className="au-fine">{t('ho.why')}</p>
      </div>
      <div className="au-qr">
        <QrCode text={urls.main} label={t('ho.qr')} />
      </div>
    </section>
  )
}
