import { useCallback, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { listReceived, markSeen } from '../api/shares'
import { ListSkeleton, LoadError, StateView } from '../components/StateView'
import { useRemote } from '../data/useRemote'
import { useI18n } from '../i18n/useI18n'
import { SharedFolderView } from '../shares/SharedFolderView'
import { receivedSource } from '../shares/sources'
import { usePageTitle } from '../shell/usePageTitle'
import { useStreamEvent } from '../sse/useEventStream'

const LIST = '/shared?tab=with'

/** The owner stopped sharing. */
function Ended() {
  const { t } = useI18n()
  usePageTitle(t('sf.ended.title'))
  return (
    <div className="lpage">
      <div className="lbody">
        <StateView heading icon="users" tone="gray" title={t('sf.ended.title')} text={t('sf.ended.text')}>
          <Link className="btn primary" to={LIST}>
            {t('shared.tab.with')}
          </Link>
        </StateView>
      </div>
    </div>
  )
}

/** `/shared/with/:shareId/:folderId?`: a folder someone shared with the signed-in user, inside the app. */
export function ReceivedFolderPage() {
  const { t } = useI18n()
  const { shareId = '', folderId = null } = useParams()
  const received = useRemote(listReceived)
  const source = useMemo(() => receivedSource(shareId), [shareId])
  const pathTo = useCallback((id: string | null) => `/shared/with/${encodeURIComponent(shareId)}${id ? `/${encodeURIComponent(id)}` : ''}`, [shareId])
  const [revision, setRevision] = useState(0)
  useStreamEvent('share.revoked', () => setRevision((n) => n + 1))

  const share = received.state.status === 'ready' ? received.state.data.find((item) => item.id === shareId) : undefined
  if (received.state.status === 'loading') return <ListSkeleton />
  if (received.state.status === 'error') return <LoadError error={received.state.error} onRetry={received.reload} />
  if (!share) return <Ended />
  return (
    <SharedFolderView
      source={source}
      folderId={folderId}
      pathTo={pathTo}
      who={t('sf.from', { name: share.owner.display_name })}
      home={{ to: LIST, label: t('shared.tab.with') }}
      gone={<Ended />}
      revision={revision}
      onOpened={() => {
        if (share.seen_at === null) void markSeen(share.id).catch(() => undefined)
      }}
    />
  )
}
