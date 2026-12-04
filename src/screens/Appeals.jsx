import { useCallback, useEffect, useState } from 'react'
import { supabase, uploadPhoto, errorText } from '../lib/supabase'
import { compress } from '../lib/image'
import { fmtTime, sameWeek } from '../lib/time'
import { TAB_LABEL, TABS, targetName } from '../lib/data'
import {
  Alert,
  Area,
  Badge,
  Button,
  Empty,
  Field,
  Input,
  PhotoView,
  SectionTitle,
  Sheet,
  Spinner,
  Tabs,
  WeekFilter,
} from '../components/ui'

const appealTone = { open: 'warn', accepted: 'ok', rejected: 'brand' }
const appealLabel = { open: 'Đang mở', accepted: 'Chấp nhận', rejected: 'Từ chối' }

export function Appeals({ profile, onChanged }) {
  const isStudent = profile.role === 'student'
  const canResolve = profile.role === 'admin' || profile.role === 'teacher' || profile.is_red_flag

  const [filter, setFilter] = useState('class')
  const [feed, setFeed] = useState([])
  const [appeals, setAppeals] = useState([])
  const [target, setTarget] = useState(null)
  const [reason, setReason] = useState('')
  const [file, setFile] = useState(null)
  const [resolving, setResolving] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [photo, setPhoto] = useState('')
  const [feedDate, setFeedDate] = useState('')
  const [appealDate, setAppealDate] = useState('')
  const [seen, setSeen] = useState(null)

  const load = useCallback(async () => {
    const [feedRes, appealsRes] = await Promise.all([
      isStudent
        ? supabase
            .from('evaluations')
            .select(
              'id,tab,score,max_score,note,created_at,criterion_name,scorer_name,class_id,room_id,area_id,classes(name),rooms(name,class_id),areas(name,class_id)',
            )
            .order('created_at', { ascending: false })
            .limit(40)
        : Promise.resolve({ data: [] }),
      supabase
        .from('appeals')
        .select(
          'id,status,reason,resolution_note,created_at,student_name,student_id,evaluation_id,evidence_path,evaluations(id,tab,score,max_score,criterion_name,created_at,class_id,room_id,area_id,classes(name),rooms(name),areas(name))',
        )
        .order('created_at', { ascending: false })
        .limit(60),
    ])
    setFeed(feedRes.data ?? [])
    setAppeals(appealsRes.data ?? [])
  }, [isStudent])

  useEffect(() => {
    load()
  }, [load])

  async function submitAppeal() {
    if (!target) return
    if (!reason.trim()) return setError('Nhập lý do')
    setBusy('appeal')
    setError('')
    try {
      let path = null
      if (file) {
        const blob = await compress(file)
        path = await uploadPhoto(blob, profile.school_id)
      }
      const { error } = await supabase.from('appeals').insert({
        school_id: profile.school_id,
        evaluation_id: target.id,
        student_id: profile.code,
        student_name: profile.full_name,
        reason: reason.trim(),
        evidence_path: path,
      })
      if (error) throw error
      setTarget(null)
      setReason('')
      setFile(null)
      load()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }

  async function resolve(status) {
    if (!resolving) return
    setBusy('resolve')
    setError('')
    const { error } = await supabase.rpc('resolve_appeal', {
      p_appeal: resolving.id,
      p_status: status,
      p_score: resolving.newScore === '' ? null : Number(resolving.newScore),
      p_note: resolving.note || null,
    })
    setBusy('')
    if (error) return setError(errorText(error))
    setResolving(null)
    load()
    onChanged?.()
  }

  // Chỉ bản đánh giá của lớp mình: học sinh cờ đỏ đọc được toàn trường,
  // nhưng đề nghị xem lại bản của lớp khác sẽ bị RLS từ chối.
  const ownClass = (e) =>
    Boolean(profile.class_id) &&
    (e.class_id === profile.class_id ||
      e.rooms?.class_id === profile.class_id ||
      e.areas?.class_id === profile.class_id)

  const shownFeed = feed.filter(
    (e) =>
      ownClass(e) &&
      (filter === 'all' || e.tab === filter) &&
      (!feedDate || sameWeek(e.created_at, feedDate)),
  )
  const shownAppeals = appeals.filter((a) => !appealDate || sameWeek(a.created_at, appealDate))
  const appealed = new Set(
    appeals.filter((a) => a.student_id === profile.code).map((a) => a.evaluation_id),
  )
  const seenEval = seen ? (seen.row.evaluations ?? seen.row) : null
  const openSeen = (payload) => setSeen(payload)

  return (
    <div className="space-y-6">
      <Alert>{error}</Alert>

      {isStudent ? (
        <section>
          <SectionTitle
            right={
              <div className="flex items-center gap-2">
                <WeekFilter value={feedDate} onChange={setFeedDate} />
                <span className="text-xs text-soft num">{shownFeed.length}</span>
              </div>
            }
          >
            Bản đánh giá
          </SectionTitle>
          <Tabs
            items={[...TABS, { value: 'all', label: 'Tất cả' }]}
            value={filter}
            onChange={setFilter}
          />
          <div className="mt-3">
            {shownFeed.length === 0 ? (
              <Empty>{feedDate ? 'Không có bản đánh giá trong tuần' : 'Chưa có bản đánh giá'}</Empty>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-card)]">
                {shownFeed.map((e) => (
                  <div
                    key={e.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openSeen({ type: 'evaluation', row: e })}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') openSeen({ type: 'evaluation', row: e })
                    }}
                    className="flex cursor-pointer items-start gap-3 p-3 transition hover:bg-paper/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {e.criterion_name} · {targetName(e)}
                      </p>
                      <p className="mt-0.5 text-xs leading-snug text-soft num">
                        {fmtTime(e.created_at)} · {TAB_LABEL[e.tab]} · {e.scorer_name}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-semibold num">
                        {Number(e.score)}
                        <span className="text-xs font-normal text-soft">/{Number(e.max_score)}</span>
                      </p>
                      {appealed.has(e.id) ? (
                        <p className="mt-1 text-xs text-soft">Đã gửi</p>
                      ) : (
                        <button
                          className="mt-1 text-xs text-brand"
                          onClick={(ev) => {
                            ev.stopPropagation()
                            setTarget(e)
                            setReason('')
                            setFile(null)
                            setError('')
                          }}
                        >
                          Đề nghị xem lại
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      <section>
        <SectionTitle
          right={
            <div className="flex items-center gap-2">
                              <WeekFilter value={appealDate} onChange={setAppealDate} />
              <span className="text-xs text-soft num">{shownAppeals.length}</span>
            </div>
          }
        >
          {isStudent ? 'Đề nghị xem lại của tôi' : 'Đề nghị xem lại'}
        </SectionTitle>
        {shownAppeals.length === 0 ? (
          <Empty>{appealDate ? 'Không có đề nghị xem lại trong tuần' : 'Chưa có đề nghị xem lại'}</Empty>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-card)]">
            {shownAppeals.map((a) => (
              <div
                key={a.id}
                role="button"
                tabIndex={0}
                onClick={() => openSeen({ type: 'appeal', row: a })}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') openSeen({ type: 'appeal', row: a })
                }}
                className="cursor-pointer p-3 transition hover:bg-paper/60"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {isStudent ? a.evaluations?.criterion_name : a.student_name}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-soft num">
                      {isStudent ? '' : `${a.evaluations?.criterion_name ?? ''} · `}
                      {a.evaluations ? targetName(a.evaluations) : ''} · {fmtTime(a.created_at)}
                    </p>
                  </div>
                  <Badge tone={appealTone[a.status]}>{appealLabel[a.status]}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Sheet
        open={Boolean(seen)}
        onClose={() => setSeen(null)}
        title={seen?.type === 'appeal' ? 'Chi tiết đề nghị xem lại' : 'Chi tiết đánh giá'}
      >
        {seen && seenEval ? (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm font-semibold">
                {seenEval.criterion_name} · {targetName(seenEval)}
              </p>
              {seenEval.criterion_name === 'Nhắc nhở' ? (
                <Badge tone="warn">Nhắc nhở</Badge>
              ) : (
                <p className="shrink-0 text-base font-semibold num">
                  {Number(seenEval.score)}
                  <span className="text-xs font-normal text-soft">/{Number(seenEval.max_score)}</span>
                </p>
              )}
            </div>
            <p className="text-xs text-soft num">
              {fmtTime(seenEval.created_at)}
              {seenEval.scorer_name ? ` · ${seenEval.scorer_name}` : ''}
            </p>
            <p className="whitespace-pre-wrap text-sm">{seenEval.note || 'Không có ghi chú'}</p>

            {seen.type === 'appeal' ? (
              <div className="space-y-3 border-t border-line pt-3">
                <p className="text-sm font-semibold">{seen.row.student_name}</p>
                <p className="whitespace-pre-wrap text-sm">{seen.row.reason}</p>
                {seen.row.resolution_note ? (
                  <p className="whitespace-pre-wrap text-sm text-soft">
                    {seen.row.resolution_note}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {!isStudent && seen.row.evidence_path ? (
                    <Button
                      variant="outline"
                      className="h-9"
                      onClick={() => setPhoto(seen.row.evidence_path)}
                    >
                      Ảnh minh chứng
                    </Button>
                  ) : null}
                  {!isStudent && seen.row.status === 'open' ? (
                    <Button
                      className="h-9"
                      onClick={() => {
                        setResolving({
                          id: seen.row.id,
                          newScore: seenEval ? String(Number(seenEval.score)) : '',
                          note: '',
                        })
                        setSeen(null)
                      }}
                    >
                      Xử lý
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : appealed.has(seen.row.id) ? (
              <p className="text-sm text-soft">Đã gửi đề nghị xem lại</p>
            ) : (
              <Button
                className="h-9"
                onClick={() => {
                  setTarget(seen.row)
                  setReason('')
                  setFile(null)
                  setError('')
                  setSeen(null)
                }}
              >
                Đề nghị xem lại
              </Button>
            )}
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Đề nghị xem lại"
        footer={
          <div className="flex gap-2 sm:justify-end">
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setTarget(null)}>
              Hủy
            </Button>
            <Button className="flex-1 sm:flex-none" onClick={submitAppeal} disabled={busy === 'appeal'}>
              {busy === 'appeal' ? <Spinner /> : 'Gửi'}
            </Button>
          </div>
        }
      >
        {target ? (
          <div className="space-y-3">
            <p className="rounded-lg bg-paper-deep px-3 py-2 text-xs leading-relaxed text-soft num">
              <span className="font-semibold text-ink">{target.criterion_name}</span> ·{' '}
              {targetName(target)} · {Number(target.score)}/{Number(target.max_score)}
            </p>
            <Alert>{error}</Alert>
            <Field label="Lý do">
              <Area
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Mô tả ngắn"
              />
            </Field>
            <Field label="Minh chứng">
              <label className="flex h-11 cursor-pointer items-center rounded-lg border border-line bg-surface px-3 text-sm text-soft transition hover:border-brand-bright/50 sm:h-10">
                <span className="truncate">{file ? file.name : 'Chọn ảnh'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </Field>
          </div>
        ) : null}
      </Sheet>

      <PhotoView path={photo} onClose={() => setPhoto('')} />

      <Sheet
        open={Boolean(resolving)}
        onClose={() => setResolving(null)}
        title="Xử lý đề nghị xem lại"
        footer={
          <div className="flex gap-2 sm:justify-end">
            <Button
              variant="outline"
              className="flex-1 sm:flex-none"
              onClick={() => resolve('rejected')}
              disabled={busy === 'resolve'}
            >
              Từ chối
            </Button>
            <Button
              className="flex-1 sm:flex-none"
              onClick={() => resolve('accepted')}
              disabled={busy === 'resolve'}
            >
              {busy === 'resolve' ? <Spinner /> : 'Chấp nhận'}
            </Button>
          </div>
        }
      >
        {resolving ? (
          <div className="space-y-3">
            <Alert>{error}</Alert>
            <Field label="Điểm mới">
              <Input
                type="number"
                inputMode="decimal"
                step={0.5}
                min={0}
                className="num"
                value={resolving.newScore}
                onChange={(e) => setResolving({ ...resolving, newScore: e.target.value })}
                placeholder="Giữ nguyên"
              />
            </Field>
            <Field label="Ghi chú xử lý">
              <Area
                rows={3}
                value={resolving.note}
                onChange={(e) => setResolving({ ...resolving, note: e.target.value })}
              />
            </Field>
          </div>
        ) : null}
      </Sheet>
    </div>
  )
}
