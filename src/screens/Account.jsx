import { useEffect, useState } from 'react'
import { supabase, errorText } from '../lib/supabase'
import { roleLabel, statusBadge } from '../lib/data'
import { askNotify, notifyState } from '../lib/notify'
import { Alert, Badge, Button, Confirm, Field, Input, Select, Spinner } from '../components/ui'

export function Account({ profile, data, onRefresh, autoScore, onAutoScore }) {
  const [fullName, setFullName] = useState(profile.full_name)
  const [schoolId, setSchoolId] = useState(profile.school_id ?? '')
  const [schools, setSchools] = useState([])
  const [toClass, setToClass] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [perm, setPerm] = useState(notifyState())
  const [askDelete, setAskDelete] = useState(false)

  useEffect(() => {
    supabase
      .rpc('public_options')
      .then(({ data: opts }) => setSchools(opts?.schools ?? []))
  }, [])

  const isActive = profile.status === 'active' && !profile.deleted_at
  const isStudent = profile.role === 'student'
  const currentClass = data.classes.find((c) => c.id === profile.class_id)
  const badge = statusBadge[profile.status] ?? statusBadge.pending

  async function save(e) {
    e.preventDefault()
    setBusy('save')
    setError('')
    setNote('')
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: fullName.trim(), school_id: schoolId || null })
      .eq('id', profile.id)
    setBusy('')
    if (error) return setError(errorText(error))
    setNote('Đã lưu')
    onRefresh()
  }

  async function requestChange(e) {
    e.preventDefault()
    if (!toClass) return
    setBusy('class')
    setError('')
    const { error } = await supabase.from('class_change_requests').insert({
      school_id: profile.school_id,
      student_id: profile.code,
      to_class_id: toClass,
    })
    setBusy('')
    if (error) return setError(errorText(error))
    setNote('Đã gửi yêu cầu')
    setToClass('')
  }

  async function removeAccount() {
    setAskDelete(false)
    setBusy('delete')
    setError('')
    const { error } = await supabase
      .from('profiles')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', profile.id)
    setBusy('')
    if (error) return setError(errorText(error))
    await supabase.auth.signOut()
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium">{profile.full_name}</p>
          <p className="text-xs text-soft">
            {roleLabel(profile.role)}
            {profile.is_red_flag ? ' · Cờ đỏ' : ''}
            {currentClass ? ` · ${currentClass.name}` : ''}
          </p>
        </div>
        <Badge tone={badge.tone}>{profile.deleted_at ? 'Đã xóa' : badge.label}</Badge>
      </div>

      <Alert>{error}</Alert>
      {note ? <p className="text-sm text-ok">{note}</p> : null}

      <form onSubmit={save} className="space-y-3">
        <Field label="Họ và tên">
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </Field>
        <Field label="Trường">
          <Select value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            <option value="">Chọn trường</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" className="w-full sm:w-auto" disabled={busy === 'save'}>
          {busy === 'save' ? <Spinner /> : 'Lưu'}
        </Button>
      </form>

      <label className="flex cursor-pointer items-center gap-2.5 border-t border-line pt-5">
        <input
          type="checkbox"
          checked={autoScore}
          onChange={(e) => {
            onAutoScore(e.target.checked)
            setNote('Đã lưu')
          }}
          className="h-4 w-4 shrink-0 accent-[var(--color-brand-bright)]"
        />
        <span className="text-sm font-semibold text-ink">Chấm tự động</span>
      </label>

      {isStudent && isActive ? (
        <form onSubmit={requestChange} className="space-y-3 border-t border-line pt-5">
          <Field label="Xin đổi lớp">
            <Select value={toClass} onChange={(e) => setToClass(e.target.value)}>
              <option value="">Chọn lớp</option>
              {data.classes
                .filter((c) => c.id !== profile.class_id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Button
            type="submit"
            variant="outline"
            className="w-full sm:w-auto"
            disabled={busy === 'class' || !toClass}
          >
            {busy === 'class' ? <Spinner /> : 'Gửi yêu cầu'}
          </Button>
        </form>
      ) : null}

      {perm !== 'granted' ? (
        <div className="border-t border-line pt-5">
          <Button
            variant="outline"
            onClick={async () => setPerm(await askNotify())}
            disabled={perm === 'unsupported'}
          >
            {perm === 'unsupported' ? 'Thiết bị không hỗ trợ' : 'Bật thông báo trên máy'}
          </Button>
          {perm === 'denied' ? (
            <p className="mt-2 text-xs text-brand">
              Trình duyệt đang chặn thông báo. Mở cài đặt trang để bật lại.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="border-t border-line pt-5">
        <Button variant="ghost" onClick={() => setAskDelete(true)} disabled={busy === 'delete'}>
          Xóa tài khoản
        </Button>
      </div>

      <Confirm
        open={askDelete}
        title="Xóa tài khoản"
        message="Xóa tài khoản? Lịch sử chấm điểm được giữ lại."
        confirmLabel="Xóa tài khoản"
        busy={busy === 'delete'}
        onConfirm={removeAccount}
        onCancel={() => setAskDelete(false)}
      />
    </div>
  )
}
