import { useCallback, useEffect, useState } from 'react'
import { supabase, uploadPhoto, errorText } from '../lib/supabase'
import { compress, toBase64 } from '../lib/image'
import { fmtTime, sameWeek } from '../lib/time'
import { TAB_LABEL, TABS, targetName } from '../lib/data'
import {
  Alert,
  Area,
  Button,
  Card,
  Empty,
  Field,
  Input,
  Badge,
  Confirm,
  PhotoView,
  SearchSelect,
  SectionTitle,
  Select,
  Sheet,
  Spinner,
  Tabs,
  WeekFilter,
} from '../components/ui'

const isReminder = (row) => row.criterion_name === 'Nhắc nhở'
const MAX_PHOTOS = 4

export function Score({ profile, data, autoScore }) {
  const [tab, setTab] = useState('dorm')
  const [targetId, setTargetId] = useState('')
  const [photos, setPhotos] = useState([])
  const [thumbs, setThumbs] = useState([])
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [items, setItems] = useState([])
  const [edit, setEdit] = useState(null)
  const [editFile, setEditFile] = useState(null)
  const [reminder, setReminder] = useState(false)
  const [histTab, setHistTab] = useState('all')
  const [histDate, setHistDate] = useState('')
  const [photo, setPhoto] = useState('')
  const [zoom, setZoom] = useState('')
  const [detail, setDetail] = useState(null)
  const [capture, setCapture] = useState(null)
  const [askSkip, setAskSkip] = useState(false)

  const targets =
    tab === 'dorm' ? data.rooms.filter((r) => !r.scoring_off) : tab === 'area' ? data.areas : data.classes
  const criteria = data.criteria.filter((c) => c.tab === tab)
  const nameOf = (id) => targets.find((t) => t.id === id)?.name ?? ''
  const targetOf = () =>
    tab === 'dorm' ? { room_id: targetId } : tab === 'area' ? { area_id: targetId } : { class_id: targetId }
  const shownItems = (histTab === 'all' ? items : items.filter((i) => i.tab === histTab)).filter(
    (i) => !histDate || sameWeek(i.created_at, histDate),
  )
  const rowOf = (id) => rows.find((r) => r.criterion_id === id)

  const load = useCallback(async () => {
    const { data: rowsData } = await supabase
      .from('evaluations')
      .select('*,classes(name),rooms(name),areas(name)')
      .eq('scorer_id', profile.code)
      .order('created_at', { ascending: false })
      .limit(40)
    setItems(rowsData ?? [])
  }, [profile.code])

  useEffect(() => {
    load()
  }, [load])

  // Ảnh còn trên máy: tạo URL tạm để xem trước, thu hồi khi đổi.
  useEffect(() => {
    const next = photos.map((f) => URL.createObjectURL(f))
    setThumbs(next)
    return () => next.forEach((u) => URL.revokeObjectURL(u))
  }, [photos])

  useEffect(() => {
    setTargetId('')
    setPhotos([])
    setRows([])
    setReminder(false)
    setError('')
  }, [tab])

  useEffect(() => {
    setPhotos([])
    setRows([])
    setReminder(false)
    setError('')
  }, [targetId])

  function addPhoto(file) {
    if (!file) return
    setPhotos((list) => [...list, file].slice(0, MAX_PHOTOS))
  }

  function dropPhoto(index) {
    setPhotos((list) => list.filter((_, i) => i !== index))
  }

  function closeCapture() {
    if (capture) URL.revokeObjectURL(capture.url)
    setCapture(null)
  }

  function openCapture(file) {
    if (!file) return
    setCapture({
      file,
      url: URL.createObjectURL(file),
      criterionId: '',
      score: '',
      note: '',
      busy: false,
      error: '',
    })
  }

  // Chấm tay: ảnh vừa chụp ghi thẳng vào đúng một tiêu chí.
  async function saveCapture() {
    const c = criteria.find((x) => x.id === capture.criterionId)
    const isRem = capture.criterionId === 'reminder'
    if (!c && !isRem) return setCapture({ ...capture, error: 'Chọn tiêu chí' })
    setCapture({ ...capture, busy: true, error: '' })
    try {
      const path = await uploadPhoto(await compress(capture.file), profile.school_id)
      const { error } = await supabase.from('evaluations').insert({
        ...targetOf(),
        school_id: profile.school_id,
        tab,
        criterion_id: isRem ? null : c.id,
        criterion_name: isRem ? 'Nhắc nhở' : c.name,
        max_score: isRem ? 0 : Number(c.max_score),
        score: isRem ? 0 : Math.min(Number(capture.score) || 0, Number(c.max_score)),
        note: isRem ? null : capture.note?.trim() || null,
        photo_path: path,
        photo_paths: [path],
        scorer_id: profile.code,
        scorer_name: profile.full_name,
      })
      if (error) throw error
      closeCapture()
      load()
    } catch (e) {
      setCapture((c2) => (c2 ? { ...c2, busy: false, error: errorText(e) } : c2))
    }
  }

  // Một lượt: gửi toàn bộ ảnh + mọi tiêu chí, AI tự chia điểm cho từng tiêu chí.
  async function analyze() {
    if (!targetId) return setError('Chọn đối tượng')
    if (photos.length === 0) return setError('Chưa có ảnh')
    setError('')
    setBusy('ai')
    try {
      const blobs = await Promise.all(photos.map(compress))
      const uploaded = []
      for (const blob of blobs) uploaded.push(await uploadPhoto(blob, profile.school_id))
      const { data: session } = await supabase.auth.getSession()
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/score`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.session?.access_token}`,
        },
        body: JSON.stringify({
          tab,
          target: nameOf(targetId),
          criteria: criteria.map((c) => ({
            id: c.id,
            name: c.name,
            max_score: Number(c.max_score),
          })),
          images: await Promise.all(blobs.map(toBase64)),
          mime: 'image/jpeg',
        }),
      })
      const payload = await res.json()
      if (!res.ok) {
        throw new Error(
          payload.error === 'gemini_failed'
            ? 'Gemini lỗi'
            : payload.error === 'GEMINI_API_KEY chưa được đặt'
              ? 'Thiếu GEMINI_API_KEY'
              : 'AI lỗi',
        )
      }
      // Tiêu chí AI không chấm = không vi phạm = full điểm.
      const got = new Map((payload.items ?? []).map((i) => [i.criterion_id, i]))
      setRows(
        criteria.map((c) => {
          const i = got.get(c.id)
          return {
            criterion_id: c.id,
            criterion_name: c.name,
            max_score: Number(c.max_score),
            score: i ? Number(i.score) : Number(c.max_score),
            note: i?.note ?? '',
            photo_paths: uploaded,
          }
        }),
      )
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }

  // Nhắc nhở: một bản ghi 0 điểm, không đi qua AI.
  async function createReminder() {
    if (!targetId) return setError('Chọn đối tượng')
    setBusy('reminder')
    setError('')
    try {
      let path = null
      if (photos[0]) path = await uploadPhoto(await compress(photos[0]), profile.school_id)
      const { error } = await supabase.from('evaluations').insert({
        ...targetOf(),
        school_id: profile.school_id,
        tab,
        criterion_name: 'Nhắc nhở',
        max_score: 0,
        score: 0,
        photo_path: path,
        photo_paths: path ? [path] : [],
        scorer_id: profile.code,
        scorer_name: profile.full_name,
      })
      if (error) throw error
      setPhotos([])
      setReminder(false)
      load()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }

  function skip() {
    if (!targetId) return setError('Chọn đối tượng')
    if (criteria.length === 0) return setError('Chưa có tiêu chí')
    setAskSkip(true)
  }

  async function doSkip() {
    setAskSkip(false)
    setBusy('skip')
    setError('')
    const payload = criteria.map((c) => ({
      ...targetOf(),
      school_id: profile.school_id,
      tab,
      criterion_id: c.id,
      criterion_name: c.name,
      max_score: Number(c.max_score),
      score: Number(c.max_score),
      note: 'Không vi phạm',
      photo_path: null,
      photo_paths: [],
      scorer_id: profile.code,
      scorer_name: profile.full_name,
    }))
    const { error } = await supabase.from('evaluations').insert(payload)
    setBusy('')
    if (error) return setError(errorText(error))
    setPhotos([])
    setRows([])
    load()
  }

  async function save() {
    if (!targetId) return setError('Chọn đối tượng')
    if (rows.length === 0) return setError('Chưa có kết quả phân tích')
    setBusy('save')
    setError('')
    // Tiêu chí chưa có kết quả = không vi phạm = full điểm.
    const payload = criteria.map((c) => {
      const r = rowOf(c.id)
      return {
        ...targetOf(),
        school_id: profile.school_id,
        tab,
        criterion_id: c.id,
        criterion_name: c.name,
        max_score: Number(c.max_score),
        score: r ? Number(r.score) || 0 : Number(c.max_score),
        note: r ? r.note?.trim() || null : 'Không vi phạm',
        photo_path: r?.photo_paths?.[0] ?? null,
        photo_paths: r?.photo_paths ?? [],
        scorer_id: profile.code,
        scorer_name: profile.full_name,
      }
    })
    const { error } = await supabase.from('evaluations').insert(payload)
    setBusy('')
    if (error) return setError(errorText(error))
    setRows([])
    setPhotos([])
    setReminder(false)
    load()
  }

  async function saveEdit() {
    setBusy('edit')
    setError('')
    try {
      let path = edit.photo_path
      let paths = edit.photo_paths ?? []
      if (editFile) {
        const blob = await compress(editFile)
        path = await uploadPhoto(blob, profile.school_id)
        paths = [path]
      }
      const { error } = await supabase
        .from('evaluations')
        .update({
          score: Math.min(Number(edit.score) || 0, Number(edit.max_score)),
          note: edit.note?.trim() || null,
          photo_path: path,
          photo_paths: paths,
        })
        .eq('id', edit.id)
      if (error) throw error
      setEdit(null)
      setEditFile(null)
      load()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-5">
      <Tabs items={TABS} value={tab} onChange={setTab} />

      <Card className="p-4">
        <Field label="Đối tượng">
          {tab === 'area' ? (
            <Select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">Chọn {TAB_LABEL[tab].toLowerCase()}</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          ) : (
            <SearchSelect
              value={targetId}
              onChange={setTargetId}
              options={targets.map((t) => ({ value: t.id, label: t.name }))}
              placeholder={`Tìm ${TAB_LABEL[tab].toLowerCase()}`}
            />
          )}
        </Field>

        {!autoScore ? (
          targetId ? (
            <div className="mt-3 flex items-center gap-1.5">
              <label className="grid h-16 w-16 shrink-0 cursor-pointer place-items-center rounded-lg border border-dashed border-line bg-surface text-xl text-soft transition hover:border-brand-bright/50">
                <span aria-hidden="true">+</span>
                <span className="sr-only">Chụp ảnh</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    openCapture(e.target.files?.[0] ?? null)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
          ) : null
        ) : (
          <>
        {targetId ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {thumbs.map((url, i) => (
              <div
                key={url}
                className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-line bg-paper"
              >
                <button
                  type="button"
                  className="block h-full w-full"
                  aria-label="Xem ảnh"
                  onClick={() => setZoom(url)}
                >
                  <img src={url} alt="" className="h-full w-full object-cover" />
                </button>
                <button
                  type="button"
                  aria-label="Bỏ ảnh"
                  onClick={() => dropPhoto(i)}
                  className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-ink/70 text-[13px] leading-none text-white"
                >
                  ×
                </button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS ? (
              <label className="grid h-16 w-16 shrink-0 cursor-pointer place-items-center rounded-lg border border-dashed border-line bg-surface text-xl text-soft transition hover:border-brand-bright/50">
                <span aria-hidden="true">+</span>
                <span className="sr-only">Thêm ảnh</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    addPhoto(e.target.files?.[0] ?? null)
                    e.target.value = ''
                  }}
                />
              </label>
            ) : null}
          </div>
        ) : null}

        <label className="mt-3 flex cursor-pointer items-center gap-2.5 px-1 py-1">
          <input
            type="checkbox"
            checked={reminder}
            onChange={(e) => setReminder(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-[var(--color-brand-bright)]"
          />
          <span className="text-sm font-semibold text-ink">Nhắc nhở</span>
        </label>
          </>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {autoScore ? (
            <Button
              className="whitespace-nowrap"
              onClick={reminder ? createReminder : analyze}
              disabled={!targetId || busy === 'ai' || busy === 'reminder'}
            >
              {busy === 'ai' || busy === 'reminder' ? (
                <Spinner />
              ) : reminder ? (
                'Lưu nhắc nhở'
              ) : (
                'Phân tích'
              )}
            </Button>
          ) : null}
          <Button
            variant="outline"
            className="whitespace-nowrap"
            onClick={skip}
            disabled={!targetId || busy === 'skip'}
          >
            {busy === 'skip' ? <Spinner /> : 'Bỏ qua chấm'}
          </Button>
          {rows.length > 0 ? (
            <Button
              variant="outline"
              className="whitespace-nowrap"
              onClick={save}
              disabled={busy === 'save'}
            >
              {busy === 'save' ? <Spinner /> : 'Lưu'}
            </Button>
          ) : null}
        </div>
        <Alert>{error}</Alert>
      </Card>

      {rows.length > 0 ? (
        <Card className="divide-y divide-line overflow-hidden">
          {rows.map((r) => (
            <div key={r.criterion_id} className="grid gap-2 p-3 sm:grid-cols-[1fr_96px]">
              <div>
                <p className="text-sm font-medium">{r.criterion_name}</p>
                <Input
                  className="mt-1.5 h-9"
                  placeholder="Ghi chú"
                  aria-label={`Ghi chú ${r.criterion_name}`}
                  value={r.note}
                  onChange={(e) =>
                    setRows((list) =>
                      list.map((x) =>
                        x.criterion_id === r.criterion_id ? { ...x, note: e.target.value } : x,
                      ),
                    )
                  }
                />
              </div>
              <div>
                <div className="flex items-baseline gap-1">
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={r.max_score}
                    step={0.5}
                    className="h-9 text-right num"
                    aria-label={`Điểm ${r.criterion_name}`}
                    value={r.score}
                    onChange={(e) =>
                      setRows((list) =>
                        list.map((x) =>
                          x.criterion_id === r.criterion_id ? { ...x, score: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  <span className="text-xs text-soft num">/{r.max_score}</span>
                </div>
              </div>
            </div>
          ))}
        </Card>
      ) : null}

      <div>
        <SectionTitle
          right={
            <div className="flex items-center gap-2">
              <WeekFilter value={histDate} onChange={setHistDate} />
              <span className="text-xs text-soft num">{shownItems.length}</span>
            </div>
          }
        >
          Đã chấm
        </SectionTitle>
        <Tabs
          items={[{ value: 'all', label: 'Tất cả' }, ...TABS]}
          value={histTab}
          onChange={setHistTab}
        />
        <div className="mt-3">
        {shownItems.length === 0 ? (
          <Empty>{histDate ? 'Không có bản đánh giá trong tuần' : 'Chưa có bản đánh giá'}</Empty>
        ) : (
          <div className="scroll-frame max-h-[26rem] divide-y divide-line overflow-y-auto overscroll-contain border border-line bg-surface shadow-[var(--shadow-card)]">
            {shownItems.map((it) => (
              <div
                key={it.id}
                role="button"
                tabIndex={0}
                onClick={() => setDetail(it)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') setDetail(it)
                }}
                className="flex cursor-pointer items-start gap-3 p-3 transition hover:bg-paper/60"
              >
                <div className="min-w-0 flex-1">
                  <span className="truncate text-sm font-medium">
                    {it.criterion_name} · {targetName(it)}
                  </span>
                  <p className="mt-0.5 text-xs text-soft num">
                    {fmtTime(it.created_at)} · {TAB_LABEL[it.tab]}
                  </p>
                </div>
                <div className="text-right">
                  {isReminder(it) ? (
                    <Badge tone="warn">Nhắc nhở</Badge>
                  ) : (
                    <p className="text-base font-semibold num">
                      {Number(it.score)}
                      <span className="text-xs font-normal text-soft">/{Number(it.max_score)}</span>
                    </p>
                  )}
                  <div className="mt-0.5 flex justify-end gap-1 text-xs">
                    {it.photo_path ? (
                      <button
                        className="rounded-md px-2 py-1 text-info active:bg-paper-deep"
                        onClick={(ev) => {
                          ev.stopPropagation()
                          setPhoto(it.photo_path)
                        }}
                      >
                        Ảnh
                      </button>
                    ) : null}
                    <button
                      className="rounded-md px-2 py-1 text-soft active:bg-paper-deep"
                      onClick={(ev) => {
                        ev.stopPropagation()
                        setEdit(it)
                      }}
                    >
                      Sửa
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
      </div>

      <Confirm
        open={askSkip}
        title="Bỏ qua chấm"
        message={`Bỏ qua chấm "${nameOf(targetId)}" và cho cả ${criteria.length} tiêu chí điểm tuyệt đối?`}
        confirmLabel="Bỏ qua chấm"
        busy={busy === 'skip'}
        onConfirm={doSkip}
        onCancel={() => setAskSkip(false)}
      />

      <PhotoView path={photo} onClose={() => setPhoto('')} />

      {zoom ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ảnh đã chụp"
          onClick={() => setZoom('')}
          className="fixed inset-0 z-50 grid place-items-center bg-ink/80 p-4"
        >
          <img src={zoom} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      ) : null}

      <Sheet open={Boolean(detail)} onClose={() => setDetail(null)} title="Chi tiết">
        {detail ? (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm font-semibold">
                {detail.criterion_name} · {targetName(detail)}
              </p>
              {isReminder(detail) ? (
                <Badge tone="warn">Nhắc nhở</Badge>
              ) : (
                <p className="shrink-0 text-base font-semibold num">
                  {Number(detail.score)}
                  <span className="text-xs font-normal text-soft">/{Number(detail.max_score)}</span>
                </p>
              )}
            </div>
            <p className="text-xs text-soft num">
              {fmtTime(detail.created_at)} · {TAB_LABEL[detail.tab]}
            </p>
            <p className="whitespace-pre-wrap text-sm">{detail.note || 'Không có ghi chú'}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {(detail.photo_paths ?? []).length > 1
                ? detail.photo_paths.map((path, i) => (
                    <Button
                      key={path}
                      variant="outline"
                      className="h-9"
                      onClick={() => setPhoto(path)}
                    >
                      {`Ảnh ${i + 1}`}
                    </Button>
                  ))
                : detail.photo_path
                  ? (
                      <Button variant="outline" className="h-9" onClick={() => setPhoto(detail.photo_path)}>
                        Ảnh
                      </Button>
                    )
                  : null}
              <Button
                variant="outline"
                className="h-9"
                onClick={() => {
                  setEdit(detail)
                  setDetail(null)
                }}
              >
                Sửa
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={Boolean(capture)} onClose={closeCapture} title="Ghi điểm">
        {capture ? (
          <div className="space-y-3">
            <img
              src={capture.url}
              alt=""
              className="max-h-52 w-full rounded-lg bg-paper object-contain"
            />
            <Field label="Tiêu chí">
              <Select
                value={capture.criterionId}
                onChange={(e) =>
                  setCapture({ ...capture, criterionId: e.target.value, error: '' })
                }
              >
                <option value="">Chọn tiêu chí</option>
                {criteria.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value="reminder">Nhắc nhở</option>
              </Select>
            </Field>
            {!capture.criterionId || capture.criterionId === 'reminder' ? null : (
              <>
                <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                  <Field label="Điểm">
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={Number(criteria.find((c) => c.id === capture.criterionId)?.max_score ?? 0)}
                      step={0.5}
                      className="num"
                      value={capture.score}
                      onChange={(e) => setCapture({ ...capture, score: e.target.value })}
                    />
                  </Field>
                  <p className="pb-2.5 text-sm text-soft num">
                    /{Number(criteria.find((c) => c.id === capture.criterionId)?.max_score ?? 0)}
                  </p>
                </div>
                <Field label="Ghi chú">
                  <Area
                    rows={3}
                    value={capture.note}
                    onChange={(e) => setCapture({ ...capture, note: e.target.value })}
                  />
                </Field>
              </>
            )}
            <Alert>{capture.error}</Alert>
            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1 sm:flex-none" onClick={closeCapture}>
                Hủy
              </Button>
              <Button className="flex-1 sm:flex-none" onClick={saveCapture} disabled={capture.busy}>
                {capture.busy ? <Spinner /> : 'Lưu'}
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={Boolean(edit)} onClose={() => setEdit(null)} title="Sửa bản đánh giá">
        {edit ? (
          <div className="space-y-3">
            <p className="text-sm text-soft">
              {edit.criterion_name} · {targetName(edit)}
            </p>
            {isReminder(edit) ? null : (
              <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                <Field label="Điểm">
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={Number(edit.max_score)}
                    step={0.5}
                    className="num"
                    value={edit.score}
                    onChange={(e) => setEdit({ ...edit, score: e.target.value })}
                  />
                </Field>
                <p className="pb-2.5 text-sm text-soft num">/{Number(edit.max_score)}</p>
              </div>
            )}
            <Field label="Ghi chú">
              <Area rows={3} value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
            </Field>
            <Field label="Ảnh">
              <label className="flex h-10 cursor-pointer items-center rounded-lg border border-line bg-surface px-3 text-sm text-soft">
                <span className="truncate">{editFile ? editFile.name : 'Chụp lại ảnh'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    setEditFile(e.target.files?.[0] ?? null)
                    e.target.value = ''
                  }}
                />
              </label>
            </Field>
            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setEdit(null)}>
                Hủy
              </Button>
              <Button className="flex-1 sm:flex-none" onClick={saveEdit} disabled={busy === 'edit'}>
                {busy === 'edit' ? <Spinner /> : 'Lưu'}
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  )
}
