import { useState } from 'react'
import { Link } from '../../router'
import { api, errorMessage } from '../../api'
import { useAsync, useDocumentTitle } from '../../hooks'
import { useSession } from '../../session'
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  useToast,
  type IconName,
} from '../../ui'
import { formatDateTime, timeAgo } from '../../format'
import type { Notification, NotificationListResponse, NotificationType } from '../../../shared/types'
import { ListSkeleton } from './shared'

type Filter = 'all' | 'unread'

function notificationIcon(type: NotificationType): IconName {
  switch (type) {
    case 'reminder':
      return 'clock'
    case 'subscription':
      return 'card'
    case 'team':
      return 'users'
    case 'proposal':
      return 'file'
    case 'account':
      return 'user'
    default:
      return 'bell'
  }
}

function notificationTone(type: NotificationType): string {
  switch (type) {
    case 'reminder':
      return 'is-reminder'
    case 'subscription':
      return 'is-subscription'
    case 'team':
      return 'is-team'
    case 'proposal':
      return 'is-proposal'
    default:
      return 'is-account'
  }
}

export function NotificationsPage() {
  useDocumentTitle('Notifications')
  const { setUnread } = useSession()
  const toast = useToast()
  const [filter, setFilter] = useState<Filter>('all')
  const [rowBusy, setRowBusy] = useState<string | null>(null)
  const [allBusy, setAllBusy] = useState(false)

  const { data, setData, loading, error, reload } = useAsync<NotificationListResponse>(
    (signal) =>
      api<NotificationListResponse>(`/api/notifications?filter=${filter === 'unread' ? 'unread' : 'all'}&limit=50`, {
        signal,
      }),
    [filter],
  )

  const unread = data?.unread ?? 0

  async function markRead(notification: Notification) {
    if (notification.readAt || rowBusy) return
    setRowBusy(notification.id)
    try {
      const result = await api<{ ok: true; unread: number }>(`/api/notifications/${notification.id}/read`, {
        method: 'POST',
      })
      setUnread(result.unread)
      if (filter === 'unread') {
        setData((current) =>
          current
            ? {
                ...current,
                unread: result.unread,
                notifications: current.notifications.filter((item) => item.id !== notification.id),
              }
            : current,
        )
      } else {
        setData((current) =>
          current
            ? {
                ...current,
                unread: result.unread,
                notifications: current.notifications.map((item) =>
                  item.id === notification.id ? { ...item, readAt: Date.now() } : item,
                ),
              }
            : current,
        )
      }
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setRowBusy(null)
    }
  }

  async function markAllRead() {
    if (allBusy || unread === 0) return
    setAllBusy(true)
    try {
      const result = await api<{ ok: true; unread: number }>('/api/notifications/read-all', {
        method: 'POST',
      })
      setUnread(result.unread)
      if (filter === 'unread') reload()
      else {
        setData((current) =>
          current
            ? {
                ...current,
                unread: 0,
                notifications: current.notifications.map((item) => ({
                  ...item,
                  readAt: item.readAt ?? Date.now(),
                })),
              }
            : current,
        )
      }
      toast.success('All notifications marked as read.')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setAllBusy(false)
    }
  }

  async function remove(notification: Notification) {
    if (rowBusy) return
    setRowBusy(notification.id)
    try {
      const result = await api<{ ok: true; unread: number }>(`/api/notifications/${notification.id}`, {
        method: 'DELETE',
      })
      setUnread(result.unread)
      setData((current) =>
        current
          ? {
              ...current,
              unread: result.unread,
              notifications: current.notifications.filter((item) => item.id !== notification.id),
            }
          : current,
      )
      toast.success('Notification removed.')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setRowBusy(null)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title="Notifications"
        subtitle="In-app updates about reminders, your subscription and your account. QuotePing does not send push or email notifications; email goes out only when you explicitly send a message and email delivery is connected."
      >
        <Button
          variant="secondary"
          icon="check"
          loading={allBusy}
          disabled={unread === 0}
          onClick={() => void markAllRead()}
        >
          Mark all as read
        </Button>
      </PageHeader>

      <div className="status-tabs" role="tablist" aria-label="Filter notifications">
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          className={`status-tab${filter === 'all' ? ' is-active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'unread'}
          className={`status-tab${filter === 'unread' ? ' is-active' : ''}`}
          onClick={() => setFilter('unread')}
        >
          Unread
          <span className="status-tab-count">{unread}</span>
        </button>
      </div>

      {loading && !data ? (
        <div className="card card-pad">
          <ListSkeleton rows={5} />
        </div>
      ) : error && !data ? (
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      ) : data && data.notifications.length === 0 ? (
        <div className="card card-pad">
          {filter === 'unread' ? (
            <EmptyState
              icon="check"
              title="You are all caught up"
              action={
                <Button variant="secondary" size="sm" onClick={() => setFilter('all')}>
                  View all notifications
                </Button>
              }
            >
              There are no unread notifications right now.
            </EmptyState>
          ) : (
            <EmptyState icon="bell" title="No notifications yet">
              When a reminder is due, a proposal follow-up needs attention, or your subscription
              changes, you will see it here.
            </EmptyState>
          )}
        </div>
      ) : data ? (
        <ul className={`notification-list${loading ? ' is-updating' : ''}`} aria-busy={loading}>
          {data.notifications.map((notification) => {
            const isUnread = !notification.readAt
            return (
              <li
                key={notification.id}
                className={`card notification-item${isUnread ? ' is-unread' : ''}`}
              >
                <span
                  className={`notification-icon ${notificationTone(notification.type)}`}
                  aria-hidden="true"
                >
                  <Icon name={notificationIcon(notification.type)} size={17} />
                </span>
                <div className="notification-main">
                  <div className="notification-head">
                    <h2 className="notification-title">
                      {isUnread ? (
                        <span className="unread-dot" aria-label="Unread">
                          <span className="sr-only">Unread: </span>
                        </span>
                      ) : null}
                      {notification.title}
                    </h2>
                    <time className="notification-time" dateTime={new Date(notification.createdAt).toISOString()} title={formatDateTime(notification.createdAt)}>
                      {timeAgo(notification.createdAt)}
                    </time>
                  </div>
                  <p className="notification-body">{notification.body}</p>
                  <div className="notification-actions">
                    {notification.link ? (
                      <Link to={notification.link} className="btn btn-secondary btn-sm">
                        Open
                      </Link>
                    ) : null}
                    {isUnread ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="check"
                        loading={rowBusy === notification.id}
                        onClick={() => void markRead(notification)}
                      >
                        Mark as read
                      </Button>
                    ) : (
                      <span className="notification-read-label">Read</span>
                    )}
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      aria-label={`Delete notification: ${notification.title}`}
                      title="Delete notification"
                      disabled={rowBusy === notification.id}
                      onClick={() => void remove(notification)}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}

      {data && data.notifications.length > 0 && data.notifications.length >= data.limit ? (
        <p className="field-hint">
          Showing the {data.limit} most recent notifications. Older notifications are removed as new
          ones arrive.
        </p>
      ) : null}
    </div>
  )
}
