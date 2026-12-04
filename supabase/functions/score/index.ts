// Supabase Edge Function: score
// Nhận ảnh + tiêu chí, gọi Gemini, trả JSON có cấu trúc.
// Deploy: supabase functions deploy score
// Secret: supabase secrets set GEMINI_API_KEY=...
import { createClient } from 'jsr:@supabase/supabase-js@2'

// Chỉ origin của app được gọi. Đặt: supabase secrets set APP_ORIGIN=https://so-thi-dua.example
const ALLOWED = new Set(
  (Deno.env.get('APP_ORIGIN') ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean)
    .concat([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:5175',
      'http://127.0.0.1:5175',
    ]),
)

const corsFor = (origin: string | null) => {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  if (origin && ALLOWED.has(origin.replace(/\/$/, ''))) {
    headers['Access-Control-Allow-Origin'] = origin
  }
  return headers
}

// Giới hạn mềm mỗi user: 20 lần / 10 phút.
// shortcut: đếm trong bộ nhớ từng isolate; reset khi function lạnh hoặc nhiều instance.
const hits = new Map<string, number[]>()
const RATE_WINDOW = 10 * 60_000
const RATE_MAX = 20

function overLimit(userId: string) {
  const now = Date.now()
  const list = (hits.get(userId) ?? []).filter((t) => now - t < RATE_WINDOW)
  list.push(now)
  hits.set(userId, list)
  if (hits.size > 500) {
    for (const [key, times] of hits) {
      if (!times.length || now - times[times.length - 1] > RATE_WINDOW) hits.delete(key)
    }
  }
  return list.length > RATE_MAX
}

const schema = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          criterion_id: { type: 'STRING' },
          violated: { type: 'BOOLEAN' },
          score: { type: 'NUMBER' },
          note: { type: 'STRING' },
        },
        required: ['criterion_id', 'violated', 'score', 'note'],
      },
    },
  },
  required: ['items'],
}

type Criterion = { id: string; name: string; max_score: number }

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin')
  const cors = corsFor(origin)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    })

  if (req.method === 'OPTIONS') {
    if (!origin || !cors['Access-Control-Allow-Origin']) return new Response(null, { status: 403 })
    return new Response(null, { status: 204, headers: cors })
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  if (origin && !cors['Access-Control-Allow-Origin']) return json({ error: 'origin' }, 403)

  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) return json({ error: 'GEMINI_API_KEY chưa được đặt' }, 500)

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } },
  )

  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData.user) return json({ error: 'unauthorized' }, 401)

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, is_red_flag, status, deleted_at')
    .eq('id', userData.user.id)
    .single()

  const allowed =
    profile &&
    profile.status === 'active' &&
    !profile.deleted_at &&
    (profile.role === 'teacher' || profile.is_red_flag || profile.role === 'admin')
  if (!allowed) return json({ error: 'forbidden' }, 403)
  if (overLimit(userData.user.id)) return json({ error: 'rate_limited' }, 429)

  let body: {
    tab?: string
    target?: string
    criteria?: Criterion[]
    images?: string[]
    image?: string
    mime?: string
  }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad_json' }, 400)
  }

  const criteria = (body.criteria ?? []).filter((c) => c?.id && c?.name)
  // images là mảng; image (một ảnh) giữ lại để client cũ không vỡ trong lúc deploy.
  const images = (body.images?.length ? body.images : body.image ? [body.image] : []).filter(
    (i) => typeof i === 'string' && i,
  )
  if (images.length === 0 || criteria.length === 0)
    return json({ error: 'missing_image_or_criteria' }, 400)
  if (images.length > 8 || images.some((i) => i.length > 8_000_000))
    return json({ error: 'image_too_large' }, 413)

  const label = { dorm: 'Kí túc', area: 'Khu vực', class: 'Lớp học' }[body.tab ?? ''] ?? 'Lớp học'
  const list = criteria
    .map((c) => `- ${c.id} | ${c.name} | tối đa ${c.max_score} điểm`)
    .join('\n')

  const prompt = `Bạn là giám thị chấm thi đua trường học Việt Nam.
Loại: ${label}. Đối tượng: ${body.target ?? 'không rõ'}.
Tiêu chí (id | tên | điểm tối đa):
${list}

Chấm điểm dựa trên toàn bộ ${images.length} ảnh. Vi phạm thấy ở bất kỳ ảnh nào đều tính.
Chỉ trả các tiêu chí nhìn thấy được bằng chứng trong ảnh.
Quy tắc điểm, mỗi tiêu chí chỉ có một trong hai kết quả:
- Không thấy vi phạm: "violated": false và score bằng đúng điểm tối đa.
- Có vi phạm: "violated": true, score bằng điểm tối đa trừ mức trừ theo mức độ vi phạm.
Luôn điền "violated" cho mọi tiêu chí trả về.
Điểm là số nguyên hoặc .5, không vượt điểm tối đa, không âm.
Ghi chú ngắn (dưới 120 ký tự), nêu bằng chứng cụ thể trong ảnh, tiếng Việt.
Không bịa tiêu chí ngoài danh sách, không dùng id khác.`

  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite'
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              ...images.map((data) => ({
                inline_data: { mime_type: body.mime ?? 'image/jpeg', data },
              })),
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      }),
    },
  )

  if (!res.ok) {
    const detail = await res.text()
    console.error('gemini_failed', res.status, detail.slice(0, 300))
    return json({ error: 'gemini_failed' }, 502)
  }

  const payload = await res.json()
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}'

  let parsed: { items?: Array<{ criterion_id: string; score: number; note: string }> }
  try {
    parsed = JSON.parse(text)
  } catch {
    return json({ error: 'bad_ai_output' }, 502)
  }

  const given = new Map(
    (parsed.items ?? [])
      .filter((i) => criteria.some((c) => c.id === i.criterion_id))
      .map((i) => [i.criterion_id, i]),
  )
  // Trả đủ mọi tiêu chí: tiêu chí không được chấm = không vi phạm = full điểm.
  const items = criteria.map((c) => {
    const i = given.get(c.id)
    const max = Number(c.max_score)
    // không vi phạm thì luôn full điểm, không phụ thuộc số AI tự tính
    const clean = !i || i.violated !== true
    const score = clean ? max : Math.min(Math.max(Number(i.score) || 0, 0), max)
    const note = String(i?.note ?? '').trim() || (clean ? 'Không vi phạm' : '')
    return {
      criterion_id: c.id,
      name: c.name,
      max_score: c.max_score,
      score: Math.round(score * 2) / 2,
      note: note.slice(0, 200),
    }
  })

  return json({ items })
})
