import { useCallback, useEffect, useState } from 'react'
import { supabase, errorText } from '../lib/supabase'
import { TABS, roleLabel, targetName } from '../lib/data'
import { downloadTemplate, readWorkbook, importWorkbook } from '../lib/excel'
import {
  Alert,
  Badge,
  Button,
  Card,
  Confirm,
  Empty,
  Field,
  Input,
  SectionTitle,
  Select,
  Sheet,
  Spinner,
  Tabs,
} from '../components/ui'

const LISTS = [
  { value: 'classes', label: 'Lớp' },
  { value: 'rooms', label: 'Phòng' },
  { value: 'areas', label: 'Khu vực' },
]

export function Admin({ profile, data, refresh }) {
  const isAdmin = profile.role === 'admin'

  const [section, setSection] = useState('pending')
  const [pending, setPending] = useState([])
  const [students, setStudents] = useState([])
  const [requests, setRequests] = useState([])
  const [names, setNames] = useState({})
  const [critTab, setCritTab] = useState('dorm')
  const [critNew, setCritNew] = useState({ name: '', max_score: '' })
  const [critEdit, setCritEdit] = useState(null)
  const [listTab, setListTab] = useState('classes')
  const [listNew, setListNew] = useState({ name: '', class_id: '' })
  const [askRemove, setAskRemove] = useState(null)
  const [parsed, setParsed] = useState(null)
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const sections = [
    { value: 'pending', label: isAdmin ? 'Duyệt' : 'Chờ duyệt' },
    ...(isAdmin
      ? [
          { value: 'criteria', label: 'Tiêu chí' },
          { value: 'lists', label: 'Danh sách' },
          { value: 'redflag', label: 'Cờ đỏ' },
        ]
      : []),
    { value: 'change', label: 'Đổi lớp' },
  ]

  const load = useCallback(async () => {
    const pendingRes = await supabase
      .from('profiles')
      .select('id,code,full_name,role,class_id,status,created_at,classes!profiles_class_id_fkey(name)')
      .eq('status', 'pending')
      .eq('school_id', profile.school_id)
      .order('created_at')
    if (pendingRes.error) setError(errorText(pendingRes.error))

    let list = pendingRes.data ?? []
    if (!isAdmin) {
      const myClasses = data.classes
        .filter((c) => c.gvcn === profile.code)
        .map((c) => c.id)
      list = list.filter((p) => p.role === 'student' && myClasses.includes(p.class_id))
    }
    setPending(list)

    if (isAdmin) {
      const { data: studentRows, error: studentsError } = await supabase
        .from('profiles')
        .select('id,code,full_name,class_id,is_red_flag,classes!profiles_class_id_fkey(name)')
        .eq('school_id', profile.school_id)
        .eq('role', 'student')
        .eq('status', 'active')
        .order('full_name')
      if (studentsError) setError(errorText(studentsError))
      setStudents(studentRows ?? [])
    }

    const { data: reqRows } = await supabase
      .from('class_change_requests')
      .select('id,student_id,to_class_id,status,created_at,classes(name)')
      .eq('school_id', profile.school_id)
      .eq('status', 'pending')
      .order('created_at')
    setRequests(reqRows ?? [])

    const { data: people } = await supabase
      .from('profiles')
      .select('code,full_name')
      .eq('school_id', profile.school_id)
    setNames(Object.fromEntries((people ?? []).map((p) => [p.code, p.full_name])))
  }, [profile.code, profile.school_id, isAdmin, data.classes])

  useEffect(() => {
    load()
  }, [load])

  async function approve(user, ok) {
    setBusy(user)
    setError('')
    const { error } = await supabase.rpc('approve_user', { p_user: user, p_approve: ok })
    setBusy('')
    if (error) return setError(errorText(error))
    load()
  }

  async function toggleFlag(id, value) {
    setBusy(id)
    setError('')
    const { error } = await supabase.rpc('set_red_flag', { p_user: id, p_value: value })
    setBusy('')
    if (error) return setError(errorText(error))
    load()
  }

  async function addCriterion(e) {
    e.preventDefault()
    if (!critNew.name.trim()) return
    setError('')
    const { error } = await supabase.from('criteria').insert({
      school_id: profile.school_id,
      tab: critTab,
      name: critNew.name.trim(),
      max_score: Number(critNew.max_score) || 0,
    })
    if (error) return setError(errorText(error))
    setCritNew({ name: '', max_score: '' })
    refresh()
  }

  async function saveCriterion() {
    setError('')
    const { error } = await supabase
      .from('criteria')
      .update({ name: critEdit.name.trim(), max_score: Number(critEdit.max_score) })
      .eq('id', critEdit.id)
    if (error) return setError(errorText(error))
    setCritEdit(null)
    refresh()
  }

  async function removeCriterion(id) {
    setError('')
    const { error } = await supabase.from('criteria').delete().eq('id', id)
    if (error) return setError(errorText(error))
    refresh()
  }

  async function addListItem(e) {
    e.preventDefault()
    const name = listNew.name.trim()
    if (!name) return
    setBusy('list')
    setError('')
    const row = { school_id: profile.school_id, name }
    if (listTab !== 'classes') row.class_id = listNew.class_id || null
    const { error } = await supabase.from(listTab).upsert(row, { onConflict: 'school_id,name' })
    setBusy('')
    if (error) return setError(errorText(error))
    setListNew({ name: '', class_id: '' })
    refresh()
  }

  async function toggleRoom(row) {
    setBusy(row.id)
    setError('')
    const { error } = await supabase
      .from('rooms')
      .update({ scoring_off: !row.scoring_off })
      .eq('id', row.id)
    setBusy('')
    if (error) return setError(errorText(error))
    refresh()
  }

  const removeWarn =
    listTab === 'classes'
      ? 'Xoá lớp cũng xoá lịch sử chấm của lớp.'
      : listTab === 'rooms'
        ? 'Xoá phòng cũng xoá lịch sử chấm của phòng.'
        : 'Xoá khu vực cũng xoá lịch sử chấm của khu vực.'

  async function removeListItem() {
    const row = askRemove
    setAskRemove(null)
    setBusy(row.id)
    setError('')
    const { error } = await supabase.from(listTab).delete().eq('id', row.id)
    setBusy('')
    if (error) return setError(errorText(error))
    refresh()
  }

  async function pickFile(file) {
    setError('')
    setResult('')
    try {
      setParsed(await readWorkbook(file))
    } catch (e) {
      setError(errorText(e))
    }
  }

  async function runImport() {
    if (!parsed) return
    setBusy('import')
    setError('')
    try {
      const out = await importWorkbook(profile.school_id, parsed)
      setResult(`${out.classes} lớp · ${out.rooms} phòng · ${out.areas} khu vực`)
      setParsed(null)
      refresh()
      load()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }

  async function decide(request, ok) {
    setBusy(request)
    setError('')
    const { error } = await supabase.rpc('decide_class_change', {
      p_request: request,
      p_approve: ok,
    })
    setBusy('')
    if (error) return setError(errorText(error))
    load()
    refresh()
  }

  const criteria = data.criteria.filter((c) => c.tab === critTab)
  const listRows = data[listTab] ?? []

  return (
    <div className="space-y-5">
      <Tabs items={sections} value={section} onChange={setSection} />
      <Alert>{error}</Alert>

      {section === 'pending' ? (
        <section>
          <SectionTitle>{pending.length} chờ duyệt</SectionTitle>
          {pending.length === 0 ? (
            <Empty>Không có hồ sơ</Empty>
          ) : (
            <Card className="divide-y divide-line">
              {pending.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-2 p-3 sm:flex-nowrap sm:gap-3">
                  <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                    <p className="truncate text-sm font-medium">{p.full_name}</p>
                    <p className="truncate text-xs text-soft">
                      {roleLabel(p.role)} · {p.classes?.name ?? '—'} · {p.code}
                    </p>
                  </div>
                  <Button
                    className="h-9 flex-1 sm:h-9 sm:flex-none"
                    disabled={busy === p.code}
                    onClick={() => approve(p.code, true)}
                  >
                    {busy === p.code ? <Spinner /> : 'Duyệt'}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-9 flex-1 sm:h-9 sm:flex-none"
                    disabled={busy === p.code}
                    onClick={() => approve(p.code, false)}
                  >
                    Từ chối
                  </Button>
                </div>
              ))}
            </Card>
          )}
        </section>
      ) : null}

      {section === 'criteria' ? (
        <section>
          <Tabs items={TABS} value={critTab} onChange={setCritTab} />
          <div className="mt-3">
            {criteria.length === 0 ? (
              <Empty>Chưa có tiêu chí</Empty>
            ) : (
              <Card className="divide-y divide-line">
                {criteria.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 p-3 sm:gap-3">
                    <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
                    <span className="shrink-0 text-sm text-soft num">{Number(c.max_score)}</span>
                    <button
                      className="shrink-0 rounded-md px-2 py-1 text-xs text-soft active:bg-paper-deep"
                      onClick={() => setCritEdit({ ...c })}
                    >
                      Sửa
                    </button>
                    <button
                      className="shrink-0 rounded-md px-2 py-1 text-xs text-brand active:bg-brand-weak"
                      onClick={() => removeCriterion(c.id)}
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </Card>
            )}
          </div>
          <form onSubmit={addCriterion} className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-[150px] flex-1">
              <Field label="Tên tiêu chí">
                <Input
                  value={critNew.name}
                  onChange={(e) => setCritNew({ ...critNew, name: e.target.value })}
                  placeholder="Tiêu chí mới"
                />
              </Field>
            </div>
            <div className="w-24">
              <Field label="Tối đa">
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  className="num"
                  value={critNew.max_score}
                  onChange={(e) => setCritNew({ ...critNew, max_score: e.target.value })}
                  placeholder="10"
                />
              </Field>
            </div>
            <Button type="submit">Thêm</Button>
          </form>
        </section>
      ) : null}

      {section === 'lists' ? (
        <section className="space-y-3">
          <Tabs items={LISTS} value={listTab} onChange={setListTab} />

          {listRows.length === 0 ? (
            <Empty>Chưa có dữ liệu</Empty>
          ) : (
            <Card className="divide-y divide-line">
              {listRows.map((row) => (
                <div key={row.id} className="flex items-center gap-2 p-3 sm:gap-3">
                  <span className={`min-w-0 flex-1 truncate text-sm ${row.scoring_off ? 'text-soft line-through' : ''}`}>
                    {row.name}
                  </span>
                  {listTab === 'classes' ? null : (
                    <span className="shrink-0 truncate text-xs text-soft">
                      {data.classes.find((c) => c.id === row.class_id)?.name ?? '—'}
                    </span>
                  )}
                  {listTab === 'rooms' ? (
                    <button
                      className="shrink-0 rounded-md px-2 py-1 text-xs text-soft active:bg-paper-deep"
                      disabled={busy === row.id}
                      onClick={() => toggleRoom(row)}
                    >
                      {row.scoring_off ? 'Bật chấm' : 'Tắt chấm'}
                    </button>
                  ) : null}
                  <button
                    className="shrink-0 rounded-md px-2 py-1 text-xs text-brand active:bg-brand-weak"
                    disabled={busy === row.id}
                    onClick={() => removeListItem(row)}
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </Card>
          )}

          <form onSubmit={addListItem} className="flex flex-wrap items-end gap-2">
            <div className="min-w-[150px] flex-1">
              <Field label="Tên">
                <Input
                  value={listNew.name}
                  onChange={(e) => setListNew({ ...listNew, name: e.target.value })}
                  placeholder={
                    listTab === 'classes' ? '10A5' : listTab === 'rooms' ? 'P103' : 'Sân sau'
                  }
                />
              </Field>
            </div>
            {listTab === 'classes' ? null : (
              <div className="w-40">
                <Field label="Lớp">
                  <Select
                    value={listNew.class_id}
                    onChange={(e) => setListNew({ ...listNew, class_id: e.target.value })}
                  >
                    <option value="">Chưa gán</option>
                    {data.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            )}
            <Button type="submit" disabled={busy === 'list'}>
              {busy === 'list' ? <Spinner /> : 'Thêm'}
            </Button>
          </form>

          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={downloadTemplate}>
                Tải mẫu
              </Button>
              <label className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-line bg-surface px-3.5 text-sm">
                Chọn file
                <input
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && pickFile(e.target.files[0])}
                />
              </label>
            </div>
            {parsed ? (
              <div className="space-y-2 text-sm">
                <p className="num">
                  {parsed.classes.length} lớp · {parsed.rooms.length} phòng ·{' '}
                  {parsed.areas.length} khu vực
                </p>
                <Button onClick={runImport} disabled={busy === 'import'}>
                  {busy === 'import' ? <Spinner /> : 'Nhập'}
                </Button>
              </div>
            ) : null}
            {result ? <p className="text-sm text-ok">{result}</p> : null}
          </Card>
        </section>
      ) : null}

      {section === 'redflag' ? (
        <section>
          <SectionTitle>{students.length} học sinh</SectionTitle>
          {students.length === 0 ? (
            <Empty>Chưa có học sinh</Empty>
          ) : (
            <Card className="divide-y divide-line">
              {students.map((s) => (
                <div key={s.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{s.full_name}</p>
                    <p className="text-xs text-soft">{s.classes?.name ?? '—'}</p>
                  </div>
                  {s.is_red_flag ? <Badge tone="brand">Cờ đỏ</Badge> : null}
                  <Button
                    variant="outline"
                    className="h-9"
                    disabled={busy === s.code}
                    onClick={() => toggleFlag(s.code, !s.is_red_flag)}
                  >
                    {s.is_red_flag ? 'Bỏ' : 'Cấp'}
                  </Button>
                </div>
              ))}
            </Card>
          )}
        </section>
      ) : null}

      {section === 'change' ? (
        <section>
          <SectionTitle>{requests.length} yêu cầu</SectionTitle>
          {requests.length === 0 ? (
            <Empty>Không có yêu cầu</Empty>
          ) : (
            <Card className="divide-y divide-line">
              {requests.map((r) => (
                <div key={r.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{names[r.student_id] ?? '—'}</p>
                    <p className="text-xs text-soft">→ {r.classes?.name ?? '—'}</p>
                  </div>
                  <Button
                    className="h-9"
                    disabled={busy === r.id}
                    onClick={() => decide(r.id, true)}
                  >
                    {busy === r.id ? <Spinner /> : 'Duyệt'}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-9"
                    disabled={busy === r.id}
                    onClick={() => decide(r.id, false)}
                  >
                    Từ chối
                  </Button>
                </div>
              ))}
            </Card>
          )}
        </section>
      ) : null}

      <Sheet open={Boolean(critEdit)} onClose={() => setCritEdit(null)} title="Sửa tiêu chí">
        {critEdit ? (
          <div className="space-y-3">
            <Field label="Tên">
              <Input
                value={critEdit.name}
                onChange={(e) => setCritEdit({ ...critEdit, name: e.target.value })}
              />
            </Field>
            <Field label="Điểm tối đa">
              <Input
                type="number"
                min={0}
                step={0.5}
                className="num"
                value={critEdit.max_score}
                onChange={(e) => setCritEdit({ ...critEdit, max_score: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCritEdit(null)}>
                Hủy
              </Button>
              <Button onClick={saveCriterion}>Lưu</Button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Confirm
        open={Boolean(askRemove)}
        title="Xoá"
        message={askRemove ? `Xoá "${askRemove.name}"? ${removeWarn}` : ''}
        confirmLabel="Xoá"
        busy={Boolean(askRemove) && busy === askRemove.id}
        onConfirm={removeListItem}
        onCancel={() => setAskRemove(null)}
      />
    </div>
  )
}
