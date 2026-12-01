// Notifications for Giggi: turns engine events into a few human messages ("Frontend terminó en DEV-4950", "Research te pide
// aprobar…"), keeps the last 100 in the store (kv flag) and emits a `notification` event. The app shows it as a Windows
// notification + the bell; when no app window is connected, the engine shows a Windows toast itself.
import { spawn } from 'node:child_process';
import { WORK_INTENT } from './work.mjs';

const FLAG = 'notifications';
const MAX = 100;

const plain = (s) => String(s || '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
const firstLine = (s, n = 160) => { const l = plain(String(s || '').split('\n').find((x) => x.trim()) || ''); return l.length > n ? l.slice(0, n - 1) + '…' : l; };
const keyOf = (ref) => String(ref || '').replace(/^ticket:/, '');

export function listNotifications(store) { return store.getFlag(FLAG) || []; }

export function markRead(store, id) {
  const all = listNotifications(store).map((n) => (!id || n.id === id ? { ...n, read: true } : n));
  store.setFlag(FLAG, all);
  return { unread: all.filter((n) => !n.read).length };
}

export function pushNotification(store, n) {
  const item = { id: `n_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString(), read: false, ...n };
  store.setFlag(FLAG, [item, ...listNotifications(store)].slice(0, MAX));
  store.emit('notification', { agentId: n.agentId || null, payload: item });
  return item;
}

/** One engine event → a notification for Giggi, or null. Only things she has to look at or act on. */
export function notificationFor(core, e) {
  const name = (id) => core.agent(id)?.name || id;
  if (e.type === 'task.updated' && ['done', 'blocked', 'failed'].includes(e.payload?.status)) {
    const t = core.store.getTask(e.taskId);
    if (!t || t.createdBy === 'system' && t.intent !== WORK_INTENT) return null;
    if (t.intent === WORK_INTENT) {
      const ref = t.input?.ref;
      // While agents keep passing the thread along, wait: notify once when the chain stops.
      const busy = core.store.listTasks({ status: ['queued', 'running'], limit: 100 }).some((x) => x.intent === WORK_INTENT && x.input?.ref === ref);
      if (busy) return null;
      const verb = t.status === 'done' ? 'terminó' : t.status === 'blocked' ? 'necesita algo de vos' : 'tuvo un problema';
      return { kind: t.status === 'failed' ? 'error' : 'work', title: `${name(t.agentId)} ${verb} · ${keyOf(ref)}`, body: firstLine(t.output?.summary || t.error), ref, agentId: t.agentId };
    }
    if (t.intent === 'user_message' && t.status !== 'failed') return { kind: 'chat', title: `${name(t.agentId)} te respondió`, body: firstLine(t.output?.summary), agentId: t.agentId };
    return null;
  }
  if (e.type === 'decision.created') {
    if (e.payload?.actionClass === 'github.reply_review') return null; // CodeRabbit replies are batched in the PRs tab
    const t = e.taskId ? core.store.getTask(e.taskId) : null;
    return { kind: 'approval', title: `${name(e.agentId)} te pide aprobar`, body: firstLine(e.payload?.title), ref: t?.input?.ref || null, decisionId: e.payload?.id, agentId: e.agentId };
  }
  if (e.type === 'system.paused') return { kind: 'error', title: 'Se frenaron los agentes', body: firstLine(e.payload?.reason) };
  if (e.type === 'budget.exceeded') return { kind: 'error', title: `${name(e.agentId)} quedó frenado`, body: firstLine(e.payload?.reason), agentId: e.agentId };
  return null;
}

const xml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Native Windows toast without any module (WinRT via PowerShell). Used when the app window is closed. */
export function windowsToast(title, body) {
  if (process.platform !== 'win32') return;
  const doc = `<toast><visual><binding template="ToastGeneric"><text>${xml(title)}</text><text>${xml(body)}</text><text placement="attribution">Agent HQ</text></binding></visual></toast>`;
  const ps = [
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null',
    '$x = New-Object Windows.Data.Xml.Dom.XmlDocument',
    `$x.LoadXml([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(doc, 'utf8').toString('base64')}')))`,
    "$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
    '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($x))',
  ].join('; ');
  try { spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, stdio: 'ignore' }).unref(); } catch { /* never break the engine */ }
}
