import { useEffect, useRef, useState } from 'react'
import { supabase, errorText } from '../lib/supabase'
import { useReveal } from '../lib/motion'
import { Alert, Button, Field, Input, Select, Tabs } from '../components/ui'
import { Background } from '../components/Background'

export function Auth() {
  const [mode, setMode] = useState('login')
  const [options, setOptions] = useState({ schools: [], classes: [] })
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    role: 'student',
    school_id: '',
    class_id: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const rootRef = useRef(null)

  useReveal(rootRef, [])

  useEffect(() => {
    supabase
      .rpc('public_options')
      .then(({ data }) => {
        if (data) setOptions(data)
      })
  }, [])

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const classOptions = options.classes.filter((c) => c.school_id === form.school_id)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: form.email.trim(),
          password: form.password,
        })
        if (error) throw error
      } else {
        if (!form.school_id) throw new Error('Chọn trường')
        if (form.role === 'student' && !form.class_id) throw new Error('Chọn lớp')
        const { data, error } = await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            data: {
              full_name: form.full_name.trim(),
              role: form.role,
              school_id: form.school_id,
              class_id: form.role === 'student' ? form.class_id : null,
            },
          },
        })
        if (error) throw error
        if (!data.session) {
          setNotice('Đã tạo tài khoản. Xác nhận email rồi đăng nhập.')
          setMode('login')
        }
      }
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={rootRef} className="relative flex min-h-dvh items-center justify-center px-4 py-8 sm:py-10">
      <Background />

      <div
        data-reveal
        className="w-full max-w-[400px] rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-pop)] sm:p-7"
      >
        <h1 className="text-xl font-semibold tracking-tight">
          {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
        </h1>

        <div className="mt-5">
          <Tabs
            items={[
              { value: 'login', label: 'Đăng nhập' },
              { value: 'register', label: 'Đăng ký' },
            ]}
            value={mode}
            onChange={(value) => {
              setMode(value)
              setError('')
              setNotice('')
            }}
          />
        </div>

        <form onSubmit={submit} className="mt-5 space-y-3.5">
          <Alert>{error}</Alert>
          {notice ? (
            <p className="mb-3 rounded-lg border border-ok/15 bg-ok-weak px-3 py-2 text-sm font-medium text-ok">
              {notice}
            </p>
          ) : null}

          {mode === 'register' ? (
            <>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Họ và tên">
                  <Input
                    required
                    value={form.full_name}
                    onChange={set('full_name')}
                    placeholder="Nguyễn Văn A"
                    autoComplete="name"
                  />
                </Field>
                <Field label="Vai trò">
                  <Select value={form.role} onChange={set('role')}>
                    <option value="student">Học sinh</option>
                    <option value="teacher">Giáo viên</option>
                  </Select>
                </Field>
              </div>
              <Field label="Trường">
                <Select required value={form.school_id} onChange={set('school_id')}>
                  <option value="">Chọn trường</option>
                  {options.schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {form.role === 'student' ? (
                <Field label="Lớp">
                  <Select required value={form.class_id} onChange={set('class_id')}>
                    <option value="">Chọn lớp</option>
                    {classOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
            </>
          ) : null}

          <Field label="Email">
            <Input
              required
              type="email"
              value={form.email}
              onChange={set('email')}
              placeholder="ten@truong.edu.vn"
              autoComplete="email"
            />
          </Field>
          <Field label="Mật khẩu">
            <Input
              required
              type="password"
              minLength={6}
              value={form.password}
              onChange={set('password')}
              placeholder="••••••"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </Field>

          <Button type="submit" disabled={busy} className="mt-1 h-11 w-full">
            {busy ? (
              <span
                className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                role="status"
                aria-label="Đang xử lý"
              />
            ) : mode === 'login' ? (
              'Đăng nhập'
            ) : (
              'Tạo tài khoản'
            )}
          </Button>
        </form>
      </div>
    </div>
  )
}
