import {
  syncDueReminders,
  unreadNotificationCount,
  type App,
} from '../core'
import { HttpError, readJsonBody } from '../errors'
import { parsePositiveInt } from '../validate'
import type { Notification, NotificationListResponse, NotificationType } from '../../shared/types'

type NotificationRow = {
  id: string
  type: NotificationType
  title: string
  body: string
  link: string | null
  read_at: number | null
  created_at: number
}

function mapNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.read_at,
    createdAt: row.created_at,
  }
}

export function registerNotificationRoutes(app: App): void {
  app.get('/api/notifications', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    const workspace = c.get('workspace')
    await syncDueReminders(db, workspace.id)
    const filter = c.req.query('filter') === 'unread' ? 'unread' : 'all'
    const limit = parsePositiveInt(c.req.query('limit'), 30, 1, 100)
    const offset = parsePositiveInt(c.req.query('offset'), 0, 0, 100_000)
    const where = filter === 'unread' ? 'user_id = ? AND read_at IS NULL' : 'user_id = ?'
    const [rows, unread] = await Promise.all([
      db
        .prepare(
          `SELECT id, type, title, body, link, read_at, created_at FROM notifications
           WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
        )
        .bind(account.id, limit, offset)
        .all<NotificationRow>(),
      unreadNotificationCount(db, account.id),
    ])
    const response: NotificationListResponse = {
      notifications: rows.results.map(mapNotification),
      unread,
      limit,
      offset,
    }
    return c.json(response)
  })

  app.post('/api/notifications/read-all', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    await db
      .prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
      .bind(Date.now(), account.id)
      .run()
    return c.json({ ok: true, unread: 0 })
  })

  app.post('/api/notifications/:id/read', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    const row = await db
      .prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ? RETURNING id')
      .bind(Date.now(), c.req.param('id'), account.id)
      .first<{ id: string }>()
    if (!row) throw new HttpError(404, 'Notification not found.')
    return c.json({ ok: true, unread: await unreadNotificationCount(db, account.id) })
  })

  app.delete('/api/notifications/:id', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    const row = await db
      .prepare('DELETE FROM notifications WHERE id = ? AND user_id = ? RETURNING id')
      .bind(c.req.param('id'), account.id)
      .first<{ id: string }>()
    if (!row) throw new HttpError(404, 'Notification not found.')
    return c.json({ ok: true, unread: await unreadNotificationCount(db, account.id) })
  })

  // Mark-as-read also accepts an empty JSON body without failing.
  app.post('/api/notifications/read', async (c) => {
    await readJsonBody(c).catch(() => ({}))
    throw new HttpError(400, 'Use /api/notifications/:id/read or /api/notifications/read-all.')
  })
}
