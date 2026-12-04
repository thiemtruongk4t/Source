import { useEffect, useState } from 'react'
import { supabase, errorText } from '../lib/supabase'
import { roleLabel, statusBadge } from '../lib/data'
import { Account } from './Account'
import { Alert, Badge, Button, Field, Select, Spinner } from '../components/ui'
import { Background } from '../components/Background'

export function Pending({ profile, data, onRefresh }) {
  const [schools, setSchools] = useState([])
  const [schoolId, setSchoolId] = useState(profile.school_id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase
      .rpc('public_options')
      .then(({ data: opts }) => setSchools(opts?.schools ?? []))
  }, [])

  const badge = statusBadge[profile.deleted_at ? 'rejected' : profile.status] ?? statusBadge.pending

  async function changeSchool(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase
      .from('profiles')
      .update({ school_id: schoolId })
      .eq('id', profile.id)
    setBusy(false)
    if (error) setError(errorText(error))
    else onRefresh()
  }

  return (
    <div className="relative mx-auto w-full max-w-md px-5 py-10">
      <Background />
      <div className="flex items-center justify-between">
        <h1 className="truncate text-2xl font-semibold tracking-tight">{profile.full_name}</h1>
        <Badge tone={badge.tone}>{profile.deleted_at ? 'Đã xóa' : badge.label}</Badge>
      </div>
      <p className="mt-1 text-sm text-soft">
        {roleLabel(profile.role)}
        {data.classes.find((c) => c.id === profile.class_id)?.name
          ? ` · ${data.classes.find((c) => c.id === profile.class_id).name}`
          : ''}
      </p>

      {profile.status === 'pending' ? (
        <Alert>{error}</Alert>
      ) : (
        <p className="mt-4 rounded-lg border border-brand/15 bg-brand-weak px-3 py-2 text-sm text-brand">
          {error || 'Tài khoản bị từ chối. Đổi trường để gửi duyệt lại.'}
        </p>
      )}

      {profile.status === 'pending' ? (
        <form onSubmit={changeSchool} className="mt-5 space-y-3">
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
          <Button type="submit" variant="outline" disabled={busy} className="w-full">
            {busy ? <Spinner /> : 'Gửi duyệt lại'}
          </Button>
        </form>
      ) : null}

      <div className="mt-8 border-t border-line pt-6">
        <Account profile={profile} data={data} onRefresh={onRefresh} />
      </div>

      <Button
        variant="ghost"
        className="mt-4 w-full"
        onClick={() => supabase.auth.signOut()}
      >
        Đăng xuất
      </Button>
    </div>
  )
}
