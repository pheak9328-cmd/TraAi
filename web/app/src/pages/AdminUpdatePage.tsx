import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CheckCircle2,
  Eye,
  KeyRound,
  Link2,
  LogOut,
  MessageSquareText,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PageHeader } from '@/components/PageHeader';
import {
  deleteAdminUpdate,
  fetchAdminUpdates,
  publishAdminUpdate,
  verifyAdminPassword,
} from '@/updates/api';
import { UpdateModal } from '@/updates/UpdateModal';
import { APP_UPDATE_QUERY_KEY } from '@/updates/useAppUpdate';
import type { AppUpdate, UpdatePlatform } from '@/updates/types';

const SESSION_KEY = 'traspotify:admin:pass';

const PLATFORM_LABELS: Record<UpdatePlatform, string> = {
  all: 'ទាំងអស់ (Web + Android)',
  android: 'Android App តែប៉ុណ្ណោះ',
  web: 'Web App តែប៉ុណ្ណោះ',
};

function formatTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function AdminUpdatePage() {
  const queryClient = useQueryClient();

  const [password, setPassword] = useState<string>(() => sessionStorage.getItem(SESSION_KEY) || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [authed, setAuthed] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');

  const [active, setActive] = useState<AppUpdate | null>(null);
  const [items, setItems] = useState<AppUpdate[]>([]);
  const [loadingList, setLoadingList] = useState<boolean>(false);

  const [title, setTitle] = useState('មានកំណែថ្មី (New Update)');
  const [version, setVersion] = useState('');
  const [link, setLink] = useState('');
  const [message, setMessage] = useState('');
  const [platform, setPlatform] = useState<UpdatePlatform>('all');

  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [previewUpdate, setPreviewUpdate] = useState<AppUpdate | null>(null);

  const loadData = useCallback(
    async (pass: string) => {
      setLoadingList(true);
      try {
        const res = await fetchAdminUpdates(pass);
        setAuthed(true);
        setActive(res.active);
        setItems(res.items);
        setAuthError('');
      } catch (err) {
        sessionStorage.removeItem(SESSION_KEY);
        setPassword('');
        setAuthed(false);
        setAuthError(err instanceof Error ? err.message : 'Authentication failed');
      } finally {
        setLoadingList(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (password) {
      void loadData(password);
    }
  }, [password, loadData]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = passwordInput.trim();
    if (!trimmed) {
      setAuthError('សូមបញ្ចូលលេខសម្ងាត់ Admin');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      await verifyAdminPassword(trimmed);
      sessionStorage.setItem(SESSION_KEY, trimmed);
      setPassword(trimmed);
      setPasswordInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'លេខសម្ងាត់មិនត្រឹមត្រូវទេ');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setPassword('');
    setAuthed(false);
    setActive(null);
    setItems([]);
    setStatusMsg(null);
  };

  const handlePublish = async (event: FormEvent) => {
    event.preventDefault();
    setStatusMsg(null);
    if (!link.trim() || !message.trim()) {
      setStatusMsg({ kind: 'err', text: 'សូមបញ្ចូល Link និង Message ជាមុនសិន។' });
      return;
    }
    setSubmitting(true);
    try {
      const created = await publishAdminUpdate(password, {
        title: title.trim() || 'មានកំណែថ្មី (New Update)',
        version: version.trim(),
        link: link.trim(),
        message: message.trim(),
        platform,
      });
      setStatusMsg({ kind: 'ok', text: 'បានបង្ហោះ Update ជោគជ័យ! អ្នកប្រើនឹងឃើញប៊ូតុង Update ពេលចុចមើល។' });
      setActive(created);
      await loadData(password);
      void queryClient.invalidateQueries({ queryKey: APP_UPDATE_QUERY_KEY });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'បង្ហោះមិនបានសម្រេច' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id?: string) => {
    const label = id ? 'លុប Update នេះចោលជាអចិន្ត្រៃយ៍?' : 'លុប Update ដែលកំពុងសកម្មចោល? (អ្នកប្រើនឹងលែងឃើញ Update ទៀត)';
    if (!window.confirm(label)) return;
    setDeletingId(id || 'active');
    setStatusMsg(null);
    try {
      await deleteAdminUpdate(password, id);
      setStatusMsg({ kind: 'ok', text: 'បានលុប Update រួចរាល់! App អ្នកប្រើនឹងលែងបង្ហាញ Update ទៀតទេ។' });
      await loadData(password);
      void queryClient.invalidateQueries({ queryKey: APP_UPDATE_QUERY_KEY });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'លុបមិនបានសម្រេច' });
    } finally {
      setDeletingId(null);
    }
  };

  const reuseItem = (item: AppUpdate) => {
    setTitle(item.title || 'មានកំណែថ្មី (New Update)');
    setVersion(item.version || '');
    setLink(item.link || '');
    setMessage(item.message || '');
    setPlatform(item.platform || 'all');
    setStatusMsg({ kind: 'ok', text: 'បានទាញទិន្នន័យចូលក្នុងទម្រង់ — អ្នកអាចកែហើយចុច បង្ហោះ Update។' });
  };

  if (!authed) {
    return (
      <div className="mx-auto max-w-md px-5 pt-10">
        <div className="rounded-2xl border border-white/12 bg-[#111111] p-6 shadow-xl">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-key/20 text-key">
              <ShieldCheck size={22} />
            </span>
            <div>
              <h1 className="type-title-2-emphasized text-primary">Admin Update Dashboard</h1>
              <p className="type-callout text-secondary">គ្រប់គ្រង Link និងសារ Update សម្រាប់ Traspotify</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-6 flex flex-col gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className="type-callout-emphasized text-secondary">លេខសម្ងាត់ Admin (Password)</span>
              <div className="relative flex items-center">
                <KeyRound size={16} className="pointer-events-none absolute left-3.5 text-secondary" />
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.currentTarget.value)}
                  placeholder="បញ្ចូលលេខសម្ងាត់ Admin..."
                  autoComplete="current-password"
                  className="h-11 w-full rounded-xl border border-white/12 bg-black/70 pr-3.5 pl-10 text-sm text-white outline-none focus:border-key"
                />
              </div>
            </label>

            {authError && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="mt-1 h-11 rounded-pill bg-key px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {authLoading ? 'កំពុងផ្ទៀងផ្ទាត់...' : 'ចូលគ្រប់គ្រង (Sign In)'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-(--body-gutter) max-w-3xl pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader title="Admin Update Dashboard" />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData(password)}
            disabled={loadingList}
            className="inline-flex h-9 items-center gap-1.5 rounded-pill border border-white/12 bg-white/5 px-3.5 text-xs font-medium text-white/85 hover:bg-white/10"
          >
            <RefreshCw size={14} className={loadingList ? 'animate-spin' : ''} />
            <span>ផ្ទុកឡើងវិញ</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-9 items-center gap-1.5 rounded-pill border border-white/12 bg-white/5 px-3.5 text-xs font-medium text-white/85 hover:bg-white/10"
          >
            <LogOut size={14} />
            <span>ចាកចេញ</span>
          </button>
        </div>
      </div>

      <p className="mt-1 text-sm text-secondary">
        Update នឹងមិនលោតមកខ្លួនឯងទេ — អ្នកប្រើនឹងឃើញប៊ូតុង Update លុះត្រាតែ Admin បង្ហោះនៅទីនេះ ហើយពេល Admin លុបវា នឹងបាត់ភ្លាម។
      </p>

      {statusMsg && (
        <div
          className={`mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            statusMsg.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/30 bg-red-500/10 text-red-200'
          }`}
        >
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Active Update Card */}
      <section className="mt-6 rounded-2xl border border-white/12 bg-[#111111] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="type-title-3-emphasized text-white">Update ដែលកំពុងបង្ហាញ (Active Update)</h2>
          {active ? (
            <span className="rounded-pill bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
              កំពុងសកម្ម · {PLATFORM_LABELS[active.platform]}
            </span>
          ) : (
            <span className="rounded-pill bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white/60">
              គ្មាន Update សកម្មទេ
            </span>
          )}
        </div>

        {active ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-semibold text-white">{active.title}</span>
              {active.version && (
                <span className="rounded-pill bg-key/20 px-2 py-0.5 text-xs font-semibold text-key">
                  {active.version}
                </span>
              )}
              <span className="text-xs text-white/50">{formatTime(active.created_at)}</span>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/50 p-3.5 text-sm whitespace-pre-wrap text-white/90">
              {active.message}
            </div>

            <a
              href={active.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-key hover:underline break-all"
            >
              <Link2 size={14} className="shrink-0" />
              <span>{active.link}</span>
              <ArrowUpRight size={13} className="shrink-0" />
            </a>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPreviewUpdate(active)}
                className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/15"
              >
                <Eye size={14} />
                <span>មើលគំរូពេលអ្នកប្រើចុច (Preview)</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(active.id)}
                disabled={deletingId === active.id}
                className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-red-600/90 px-4 text-xs font-semibold text-white hover:bg-red-600 disabled:opacity-50"
              >
                <Trash2 size={14} />
                <span>{deletingId === active.id ? 'កំពុងលុប...' : 'លុប Update នេះចោល (Delete)'}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-sm text-white/55">
            បច្ចុប្បន្នមិនមាន Update ណាបង្ហាញដល់អ្នកប្រើទេ។ បំពេញទម្រង់ខាងក្រោមដើម្បីដាក់ Link និង Message។
          </p>
        )}
      </section>

      {/* Publish New Update Form */}
      <section className="mt-6 rounded-2xl border border-white/12 bg-[#111111] p-5">
        <h2 className="type-title-3-emphasized text-white">ដាក់ Update ថ្មី (Publish Update)</h2>
        <form onSubmit={handlePublish} className="mt-4 grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-white/70">ចំណងជើង (Title)</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.currentTarget.value)}
                placeholder="មានកំណែថ្មី (New Update)"
                className="h-10 rounded-xl border border-white/12 bg-black/70 px-3.5 text-sm text-white outline-none focus:border-key"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-white/70">កំណែ (Version — មិនបង្ខំ)</span>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.currentTarget.value)}
                placeholder="ឧ. v2.1"
                className="h-10 rounded-xl border border-white/12 bg-black/70 px-3.5 text-sm text-white outline-none focus:border-key"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-white/70">បង្ហាញលើ Platform</span>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.currentTarget.value as UpdatePlatform)}
              className="h-10 rounded-xl border border-white/12 bg-black/70 px-3.5 text-sm text-white outline-none focus:border-key"
            >
              <option value="all">{PLATFORM_LABELS.all}</option>
              <option value="android">{PLATFORM_LABELS.android}</option>
              <option value="web">{PLATFORM_LABELS.web}</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white/70">
              <Link2 size={13} />
              <span>Link សម្រាប់ចុច Update (URL)</span>
            </span>
            <input
              type="url"
              required
              value={link}
              onChange={(e) => setLink(e.currentTarget.value)}
              placeholder="https://github.com/... ឬ https://t.me/... ឬ Link APK"
              className="h-10 rounded-xl border border-white/12 bg-black/70 px-3.5 text-sm text-white outline-none focus:border-key"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white/70">
              <MessageSquareText size={13} />
              <span>សារជូនដំណឹង (Message)</span>
            </span>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.currentTarget.value)}
              placeholder="សរសេរព័ត៌មានអំពីកំណែថ្មី ឬអ្វីដែលបានកែលម្អ..."
              className="rounded-xl border border-white/12 bg-black/70 p-3.5 text-sm text-white outline-none focus:border-key"
            />
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            {link.trim() && message.trim() && (
              <button
                type="button"
                onClick={() =>
                  setPreviewUpdate({
                    id: 'preview',
                    title: title.trim() || 'មានកំណែថ្មី (New Update)',
                    version: version.trim(),
                    link: link.trim(),
                    message: message.trim(),
                    platform,
                    created_at: new Date().toISOString(),
                  })
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-pill bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/15"
              >
                <Eye size={15} />
                <span>មើលគំរូ</span>
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center gap-1.5 rounded-pill bg-key px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Send size={15} />
              <span>{submitting ? 'កំពុងបង្ហោះ...' : 'បង្ហោះ Update'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* History */}
      {items.length > 0 && (
        <section className="mt-6 rounded-2xl border border-white/12 bg-[#111111] p-5">
          <h2 className="type-title-3-emphasized text-white">ប្រវត្តិ Update ({items.length})</h2>
          <ul className="mt-3 divide-y divide-white/8">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{item.title}</span>
                    {item.version && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-white/80">
                        {item.version}
                      </span>
                    )}
                    {item.is_active && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-medium text-emerald-300">
                        Active
                      </span>
                    )}
                    <span className="text-[11px] text-white/45">{formatTime(item.created_at)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-white/70">{item.message}</p>
                  <p className="mt-0.5 truncate text-[11px] text-key/90">{item.link}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => reuseItem(item)}
                    className="h-8 rounded-pill bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/15"
                  >
                    ប្រើឡើងវិញ
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    disabled={deletingId === item.id}
                    className="grid size-8 place-items-center rounded-full text-red-400 hover:bg-red-500/15 disabled:opacity-50"
                    aria-label="Delete update"
                    title="លុបចោល"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {previewUpdate && <UpdateModal update={previewUpdate} onClose={() => setPreviewUpdate(null)} />}
    </div>
  );
}
