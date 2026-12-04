import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { configured, supabase } from './lib/supabase'
import { reduceMotion, useReveal } from './lib/motion'
import { pushNotice } from './lib/notify'
import { roleLabel } from './lib/data'
import { readAutoScore, writeAutoScore } from './lib/prefs'
import { Auth } from './screens/Auth'
import { Pending } from './screens/Pending'
import { Score } from './screens/Score'
import { Appeals } from './screens/Appeals'
import { Admin } from './screens/Admin'
import { Report } from './screens/Report'
import { Account } from './screens/Account'
import { Badge, Button } from './components/ui'
import { Background } from './components/Background'
import { PageLoader } from './components/PageLoader'

const TITLES = {
  score: 'Chấm điểm',
  appeals: 'Kết quả đánh giá',
  admin: 'Quản lý',
  report: 'Báo cáo',
  account: 'Tài khoản',
}

const EMPTY = { classes: [], rooms: [], areas: [], criteria: [] }

const targetClass = (row) =>
  row?.evaluations?.class_id ??
  row?.evaluations?.rooms?.class_id ??
  row?.evaluations?.areas?.class_id ??
  null

// Icon 24×24 cân đối, tâm tại (12,12) để không bị lệch khi thu nhỏ.
const ICONS = {
  score: [
    'M9 4.5h6',
    'M9 4.5A2 2 0 0 0 7 6.5v12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-12a2 2 0 0 0-2-2',
    'M9.5 12.5l2 2 3.5-3.5',
  ],
  appeals: ['M20 15.5a2 2 0 0 1-2 2H7.5L4 20.5v-14a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z'],
  admin: ['M12 21.5s7-3.7 7-9.5V5.8L12 2.5 5 5.8V12c0 5.8 7 9.5 7 9.5z', 'M9 11.8l2 2 4-4'],
  report: ['M6 20v-5.5', 'M12 20V4', 'M18 20v-9.5'],
  account: ['M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5z', 'M4.5 20.5a7.5 7.5 0 0 1 15 0'],
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(null)
  const [data, setData] = useState(EMPTY)
  const [school, setSchool] = useState(null)
  const [nav, setNav] = useState('score')
  const [autoScore, setAutoScore] = useState(readAutoScore)

  const changeAutoScore = (on) => {
    writeAutoScore(on)
    setAutoScore(on)
  }
  const screenRef = useRef(null)
  const pill = useRef(null)
  const navButtons = useRef([])
  const navSeen = useRef(false)

  useEffect(() => {
    if (!configured) {
      setSession(null)
      return
    }
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => sub.subscription.unsubscribe()
  }, [])

  const loadProfile = useCallback(async () => {
    if (!configured || !session?.user) {
      setProfile(null)
      return
    }
    const { data: row } = await supabase
      .from('profiles')
      .select('id,code,school_id,class_id,full_name,role,is_red_flag,status,deleted_at')
      .eq('id', session.user.id)
      .maybeSingle()
    setProfile(row ?? null)
  }, [session])

  useEffect(() => {
    loadProfile()
  }, [loadProfile])

  const loadData = useCallback(async () => {
    if (!profile?.school_id) {
      setData(EMPTY)
      setSchool(null)
      return
    }
    const [classes, rooms, areas, criteria, schoolRow] = await Promise.all([
      supabase
        .from('classes')
        .select('id,name,gvcn')
        .eq('school_id', profile.school_id)
        .order('name'),
      supabase.from('rooms').select('id,name,class_id,scoring_off').order('name'),
      supabase.from('areas').select('id,name,class_id').order('name'),
      supabase.from('criteria').select('id,tab,name,max_score').order('name'),
      supabase.from('schools').select('name').eq('id', profile.school_id).maybeSingle(),
    ])
    setData({
      classes: classes.data ?? [],
      rooms: rooms.data ?? [],
      areas: areas.data ?? [],
      criteria: criteria.data ?? [],
    })
    setSchool(schoolRow.data ?? null)
  }, [profile?.school_id])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Badge: đếm đề nghị xem lại đang mở theo lớp GVCN (giáo viên) hoặc lớp của mình (cờ đỏ).
  const [openAppeals, setOpenAppeals] = useState(0)
  const [appealTick, setAppealTick] = useState(0)
  const dutyClasses = useMemo(() => {
    if (profile?.role === 'teacher')
      return data.classes.filter((c) => c.gvcn === profile.code).map((c) => c.id)
    if (profile?.is_red_flag) return profile.class_id ? [profile.class_id] : []
    return []
  }, [data.classes, profile?.class_id, profile?.code, profile?.is_red_flag, profile?.role])
  const isDuty = Boolean(
    profile && (profile.role === 'admin' || profile.role === 'teacher' || profile.is_red_flag),
  )

  useEffect(() => {
    if (!profile?.school_id || !session?.user) return setOpenAppeals(0)
    let live = true
    supabase
      .from('appeals')
      .select('id,student_id,evaluations(class_id,rooms(class_id),areas(class_id))')
      .eq('school_id', profile.school_id)
      .eq('status', 'open')
      .then(({ data }) => {
        if (!live) return
        setOpenAppeals(
          (data ?? []).filter((a) => {
            if (!isDuty) return a.student_id === profile.code
            if (profile.role === 'admin') return true
            return dutyClasses.includes(targetClass(a))
          }).length,
        )
      })
    return () => {
      live = false
    }
  }, [dutyClasses, isDuty, profile?.code, profile?.role, profile?.school_id, session?.user, appealTick])

  // Thông báo trên máy: đề nghị xem lại mới, kết quả xử lý, kết quả chấm.
  useEffect(() => {
    if (!profile?.code || !configured) return
    const channel = supabase
      .channel('appeals-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'appeals' },
        async ({ new: row }) => {
          if (!row) return
          setAppealTick((n) => n + 1)
          if (!isDuty || row.student_id === profile.code) return
          if (profile.role !== 'admin') {
            const { data } = await supabase
              .from('evaluations')
              .select('class_id,rooms(class_id),areas(class_id)')
              .eq('id', row.evaluation_id)
              .maybeSingle()
            const cls = data?.class_id ?? data?.rooms?.class_id ?? data?.areas?.class_id
            if (!dutyClasses.includes(cls)) return
          }
          pushNotice('Đề nghị xem lại mới', `${row.student_name}: ${row.reason}`, `appeal-${row.id}`)
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'appeals' },
        ({ new: row }) => {
          setAppealTick((n) => n + 1)
          if (!row || row.student_id !== profile.code || row.status === 'open') return
          pushNotice(
            'Đã xử lý đề nghị xem lại',
            row.status === 'accepted' ? 'Đề nghị xem lại được chấp nhận' : 'Đề nghị xem lại bị từ chối',
            `appeal-${row.id}-${row.status}`,
          )
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'evaluations' },
        ({ new: row }) => {
          if (!row || profile.role !== 'student' || row.scorer_id === profile.code) return
          if (row.criterion_name === 'Nhắc nhở') return
          const cls =
            row.class_id ??
            data.rooms.find((r) => r.id === row.room_id)?.class_id ??
            data.areas.find((a) => a.id === row.area_id)?.class_id
          if (!cls || cls !== profile.class_id) return
          pushNotice(
            'Kết quả chấm',
            `${row.criterion_name}: ${Number(row.score)}/${Number(row.max_score)}`,
            `eval-${row.id}`,
          )
        },
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [dutyClasses, isDuty, data.rooms, data.areas, profile?.class_id, profile?.code, profile?.role])

  useEffect(() => {
    if (!profile) return
    if (profile.role === 'admin') setNav('admin')
    else if (profile.role === 'teacher' || profile.is_red_flag) setNav('score')
    else setNav('appeals')
  }, [profile?.id, profile?.role, profile?.is_red_flag])

  useReveal(screenRef, [nav])

  const items = useMemo(() => {
    if (!profile) return []
    const duty = profile.role === 'teacher' || profile.is_red_flag
    const out = []
    if (duty) out.push({ key: 'score', label: 'Chấm điểm' })
    out.push({ key: 'appeals', label: 'Đánh giá' })
    if (profile.role === 'admin' || profile.role === 'teacher') {
      out.push({ key: 'admin', label: profile.role === 'admin' ? 'Quản lý' : 'Duyệt' })
    }
    if (profile.role === 'admin' || profile.is_red_flag) out.push({ key: 'report', label: 'Báo cáo' })
    out.push({ key: 'account', label: 'Tài khoản' })
    return out
  }, [profile])

  // Nền trượt sang mục đang chọn thay vì nhảy.
  const dockKey = items.map((i) => i.key).join('|')
  useLayoutEffect(() => {
    const move = (animate) => {
      const el = navButtons.current[items.findIndex((i) => i.key === nav)]
      const ind = pill.current
      if (!el || !ind) return
      const next = {
        x: el.offsetLeft,
        y: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
        autoAlpha: 1,
      }
      if (animate && navSeen.current && !reduceMotion()) {
        gsap.to(ind, { ...next, duration: 0.34, ease: 'power3.out' })
      } else {
        gsap.set(ind, next)
      }
      navSeen.current = true
    }
    move(true)
    const onResize = () => move(false)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav, dockKey])

  if (!configured) {
    return (
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5">
        <Background />
        <h1 className="text-2xl font-semibold tracking-tight">Thiếu cấu hình</h1>
        <div className="mt-4 rounded-xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
          <p className="text-soft">Điền vào .env rồi khởi động lại:</p>
          <pre className="mt-2 overflow-x-auto text-xs leading-6">
{`VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY`}
          </pre>
        </div>
      </div>
    )
  }

  if (session === undefined) return <PageLoader />

  if (!session) return <Auth />

  if (!profile) {
    return (
      <div className="relative mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-3 px-5">
        <Background />
        <p className="text-sm text-soft">Không tìm thấy hồ sơ</p>
        <Button variant="outline" onClick={() => supabase.auth.signOut()}>
          Đăng xuất
        </Button>
      </div>
    )
  }

  if (profile.status !== 'active' || profile.deleted_at) {
    return <Pending profile={profile} data={data} onRefresh={loadProfile} />
  }

  const screen = {
    score: <Score profile={profile} data={data} autoScore={autoScore} />,
    appeals: <Appeals profile={profile} onChanged={() => setAppealTick((n) => n + 1)} />,
    admin: <Admin profile={profile} data={data} refresh={loadData} />,
    report: <Report />,
    account: (
      <Account
        profile={profile}
        data={data}
        onRefresh={loadProfile}
        autoScore={autoScore}
        onAutoScore={changeAutoScore}
      />
    ),
  }[nav]

  const initials = profile.full_name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

  const signOut = () => supabase.auth.signOut()

  return (
    <div className="min-h-screen">
      <Background />

            <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-4 lg:px-6">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight tracking-tight sm:hidden">
              {TITLES[nav]}
            </p>
            <p className="hidden truncate text-sm font-semibold leading-tight tracking-tight sm:block">
              {school?.name ?? TITLES[nav]}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span className="hidden sm:block">
              <Badge tone={profile.is_red_flag ? 'warn' : 'brand'}>
                {profile.is_red_flag ? 'Cờ đỏ' : roleLabel(profile.role)}
              </Badge>
            </span>
            <span className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-weak text-[11px] font-bold text-brand">
                {initials}
              </span>
              <span className="hidden max-w-[10rem] truncate text-xs font-medium text-soft md:block">
                {profile.full_name}
              </span>
            </span>
            <button
              onClick={signOut}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-soft transition hover:bg-paper-deep hover:text-ink"
            >
              Đăng xuất
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 lg:px-6 lg:pb-40 lg:pt-8">
        <main className="w-full">
          <h1 className="mb-4 hidden text-2xl font-semibold tracking-tight lg:block">
            {TITLES[nav]}
          </h1>
          <div key={nav} ref={screenRef}>
            {screen}
          </div>
        </main>
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <nav
          aria-label="Chính"
          className="pointer-events-auto relative flex w-full max-w-lg items-stretch gap-0.5 rounded-2xl border border-line bg-surface/95 p-1 shadow-[var(--shadow-dock)] backdrop-blur-xl sm:w-auto sm:max-w-none sm:items-center sm:rounded-full sm:p-1.5"
        >
          <span
            ref={pill}
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 rounded-xl bg-brand opacity-0 shadow-[0_6px_16px_-8px_rgba(26,63,214,0.9)] sm:rounded-full"
          />
          {items.map((item, i) => {
            const active = nav === item.key
            return (
              <button
                key={item.key}
                ref={(n) => {
                  navButtons.current[i] = n
                }}
                onClick={() => setNav(item.key)}
                aria-current={active ? 'page' : undefined}
                className={`relative z-10 flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold leading-none transition-colors duration-200 sm:h-10 sm:flex-none sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-4 sm:text-[13px] ${
                  active ? 'text-white' : 'text-soft hover:text-ink'
                }`}
              >
                <span className="relative shrink-0">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-5 w-5 sm:h-4 sm:w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {ICONS[item.key].map((d) => (
                      <path key={d} d={d} />
                    ))}
                  </svg>
                  {item.key === 'appeals' && openAppeals > 0 ? (
                    <span
                      className={`absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold leading-none num ${
                        active ? 'bg-white text-brand' : 'bg-brand-bright text-white'
                      }`}
                    >
                      {openAppeals}
                    </span>
                  ) : null}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
