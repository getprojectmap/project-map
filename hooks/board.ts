import type { Board, Live, Part, Stage, State, Step, Times } from '../types'

const STATES: readonly State[] = ['done', 'now', 'next', 'you']
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const state = (v: unknown): State => (STATES.includes(v as State) ? (v as State) : 'next')
const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** A stage with steps is where its steps are. */
const stateOf = (steps: Step[], own: State): State => {
  if (!steps.length) return own
  if (steps.every(s => s.state === 'done')) return 'done'
  if (steps.some(s => s.state === 'now')) return 'now'
  const open = steps.filter(s => s.state !== 'done')
  if (open.every(s => s.state === 'you')) return 'you'
  return own === 'now' || open.length < steps.length ? 'now' : 'next'
}

const steps = (v: unknown): Step[] => list(v).filter((x: any) => text(x?.name)).map((x: any) => ({ name: text(x.name), state: state(x.state), note: text(x.note) }))

/** A drawing keeps its spaces: only tabs and line ends are tidied. At most 40 lines. */
const drawing = (v: unknown): string[] => {
  const lines = typeof v === 'string' ? v.split(/\r?\n/) : list(v).filter(l => typeof l === 'string')
  const out = lines.map(l => l.replace(/\t/g, '  ').replace(/\s+$/, ''))
  while (out.length && !out[0]) out.shift()
  while (out.length && !out[out.length - 1]) out.pop()
  return out.slice(0, 40)
}

export const toBoard = (b: any): Board | null => {
  const stages: Stage[] = list(b?.stages).filter((s: any) => text(s?.name)).map((s: any) => {
    const own = steps(s.steps)
    return { name: text(s.name), state: stateOf(own, state(s.state)), note: text(s.note), pct: Math.min(100, num(s.percent ?? s.pct)), min: num(s.minutes ?? s.min), steps: own }
  })
  if (!stages.length) return null
  const stack: Part[] = list(b.stack).filter((p: any) => text(p?.part) && text(p?.tech)).map((p: any) => ({ part: text(p.part), tech: text(p.tech) }))
  const times: Times = {}
  for (const [k, t] of Object.entries(typeof b.times === 'object' && b.times ? b.times : {})) {
    const v = t as any
    if (num(v?.start)) times[k] = { start: num(v.start), end: num(v.end) }
  }
  return { title: text(b.title) || 'Project map', until: num(b.until), stages, goal: text(b.goal), flow: steps(b.flow), arch: drawing(b.arch ?? b.architecture), stack, times, rest: num(b.rest), at: num(b.at), call: text(b.call) }
}

/** What the file says, or null when it is missing, half written or empty. */
export const parse = (raw: string) => {
  try { return toBoard(JSON.parse(raw)) } catch { return null }
}

/** The map as its file holds it: with the chat it belongs to, since chats can share a folder. */
export const write = (b: Board | null, chat: string) => (b ? JSON.stringify({ ...b, chat }) : '')

/** The chat a file was written for; empty when it does not say, as before 1.1. */
export const chatOf = (raw: string): string => {
  try { return text(JSON.parse(raw)?.chat) } catch { return '' }
}

/** Of the copies of one map, the one that changed last. */
export const newest = (...copies: (Board | null)[]) => copies.reduce((a, b) => (b && (!a || (b.at ?? 0) > (a.at ?? 0)) ? b : a), null)

const isDone = (b: Board) => b.stages.every(s => s.state === 'done')

/** Whether this plan is other work than the last one, not the same work moved on. */
export const isNewWork = (prev: Board | null, b: Board) => !isDone(b) && (!prev || isDone(prev) || !same(prev.title, b.title))

/** Whether nothing of the last plan belongs to this one: that work was finished, and this has another name. */
export const isFresh = (prev: Board | null, b: Board) => !prev || (isDone(prev) && !same(prev.title, b.title))

/** A new map keeps what the last one knew: when each stage started and ended, and the parts
 *  this call leaves out. */
export const carry = (prev: Board | null, b: Board, now: number): Board => {
  const times: Times = {}
  for (const s of b.stages) {
    const was = prev?.times?.[s.name]
    const started = s.state === 'now' || s.state === 'done'
    const start = was?.start || (started ? now : 0)
    if (!start) continue
    times[s.name] = { start, end: s.state === 'done' ? was?.end || now : 0 }
  }
  return {
    ...b,
    goal: b.goal || prev?.goal || '',
    flow: b.flow?.length ? b.flow : prev?.flow ?? [],
    arch: b.arch?.length ? b.arch : prev?.arch ?? [],
    stack: b.stack?.length ? b.stack : prev?.stack ?? [],
    times,
  }
}

export const minutesLeft = (b: Board) => b.stages.reduce((n, s) => n + (s.state === 'now' || s.state === 'next' ? s.min : 0), 0)

/** The clock stops: Claude waits for the person. */
export const pause = (b: Board, now: number): Board => (b.rest || isDone(b) ? b : { ...b, rest: now })

/** The clock goes on, as if the wait had not been: the end and what is under way move by its length. */
export const resume = (b: Board, now: number): Board => {
  if (!b.rest) return b
  const gap = Math.max(0, now - b.rest)
  const times: Times = {}
  for (const [k, t] of Object.entries(b.times ?? {})) times[k] = t.end ? t : { start: t.start + gap, end: 0 }
  return { ...b, rest: 0, until: b.until ? b.until + gap : 0, times }
}

/** Every step in the order of the plan; a stage without steps counts as one. */
const inOrder = (b: Board): Step[] => b.stages.flatMap(s => (s.steps.length ? s.steps : [s]))

/** Where the work stands: at the step that runs, or else at the one that waits for the person. */
export const stands = (b: Board): Step | undefined => inOrder(b).find(x => x.state === 'now') ?? inOrder(b).find(x => x.state === 'you')

/** The steps before this one that nobody ticked off. The map does not tick them by itself: they may really be open. */
export const leftOpen = (b: Board, name: string): string[] => {
  const all = inOrder(b)
  return all.slice(0, Math.max(0, all.findIndex(x => same(x.name, name)))).filter(x => x.state !== 'done').map(x => x.name)
}

/** One step moves and the rest of the plan stays: what ran before it is done. So is the step the work stood still at
 *  to wait for the person, once they have answered. Null when no step has that name. */
export const move = (b: Board, name: string, to: State, note: string, minutes?: number, hasAnswer = false): Board | null => {
  const inStage = b.stages.findIndex(s => s.steps.some(x => same(x.name, name)))
  const at = inStage >= 0 ? inStage : b.stages.findIndex(s => same(s.name, name))
  if (at < 0) return null
  const goesOn = to === 'now' || to === 'you'
  // where something else runs, or two steps wait, the answer may have been about anything
  const isSettled = hasAnswer && !inOrder(b).some(x => x.state === 'now') && inOrder(b).filter(x => x.state === 'you').length === 1
  const tick = (x: Step): Step => (goesOn && (x.state === 'now' || (isSettled && x.state === 'you')) ? { ...x, state: 'done' } : x)
  return {
    ...b,
    stages: b.stages.map((s, i) => {
      const steps = s.steps.map(x => (i === at && same(x.name, name) ? { ...x, state: to, note: note || (to === 'done' ? '' : x.note) } : i === at && inStage < 0 && to === 'done' ? { ...x, state: 'done' as const } : tick(x)))
      const own = i === at ? (inStage < 0 ? to : s.state) : tick(s).state
      return { ...s, steps, state: stateOf(steps, own), ...(i === at && inStage < 0 && note ? { note } : {}), ...(i === at && minutes ? { min: minutes } : {}) }
    }),
  }
}

/** What a call of Claude's does, in plain words: its own description where it has one. */
export const doing = (tool: string, description: unknown): string => {
  if (text(description)) return text(description)
  if (/^(Edit|Write|NotebookEdit)$/.test(tool)) return 'Writing files'
  if (/^(Read|Glob|Grep|LSP)$/.test(tool)) return 'Reading files'
  if (/^Web/.test(tool)) return 'Looking on the web'
  return 'Working'
}

/** A server or a watcher runs until somebody stops it: that is no work under way. */
export const isEndless = (command = ''): boolean =>
  /\b(run|npm|pnpm|yarn|bun|npx|next|vite|astro|nuxt|ng|hugo|jekyll|webpack) (dev|start|serve|server|preview|watch)\b|\bserver\.(js|ts|mjs|cjs|py)\b|\bvite\s*(--|$)|--watch\b|\bphp -S\b|\b(http\.server|live-server|nodemon|uvicorn|gunicorn|flask run|rails s|compose up|tail -f)\b/.test(command)

/** Claude Code's own task marks, in the shapes a terminal font holds: its tick is drawn as a purple emoji where the font lacks it. */
export const MARK: Record<State, string> = { done: '✓', now: '■', next: '□', you: '■' }

/** How many columns a terminal gives these words: emoji and East Asian letters take two. */
export const cells = (s: string) => [...s].reduce((n, c) => n + (/\p{Extended_Pictographic}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/u.test(c) ? 2 : /\p{M}/u.test(c) ? 0 : 1), 0)

const MIN = 60_000

/** Minutes in words: 40 min, 1 h 35 min. */
export const span = (min: number) => (min < 90 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`)

/** The time the clock shows: it stands still while Claude waits. */
const clock = (b: Board, now: number) => b.rest || now

/** Minutes the whole work still needs by the clock; 0 when nothing was estimated or the time is up. */
const clockLeft = (b: Board, now: number) => (b.until > clock(b, now) ? Math.max(1, Math.round((b.until - clock(b, now)) / MIN)) : 0)

/** How far a stage is, 0 to 1. */
const partOf = (s: Stage) => (s.state === 'done' ? 1 : s.pct ? s.pct / 100 : s.steps.length ? s.steps.filter(x => x.state === 'done').length / s.steps.length : 0)

/** The bar and the one line under it: how much is done, and how long is left. */
export const headline = (b: Board, now: number): { part: number; text: string } => {
  const all = b.stages.length
  const done = b.stages.filter(s => s.state === 'done').length
  const part = b.stages.reduce((n, s) => n + partOf(s), 0) / all
  if (done === all) {
    const took = Math.round(Object.values(b.times ?? {}).reduce((n, t) => n + Math.max(0, t.end - t.start), 0) / MIN)
    return { part, text: `All done${took > 0 ? ` · took ${span(took)}` : ''}` }
  }
  const count = `${done} of ${all} done`
  if (b.stages.every(s => s.state === 'done' || s.state === 'you')) return { part, text: `${count} · your turn` }
  if (b.rest) return { part, text: `${count} · waiting for you` }
  if (!b.until) return { part, text: count }
  const left = clockLeft(b, now)
  return { part, text: `${count} · ${left ? `about ${span(left)} left` : 'taking longer than planned'}` }
}

/** The few words at the right of a stage: what it took, what is left, or what it will need. */
const sideOf = (b: Board, s: Stage, now: number): string => {
  if (s.state === 'you') return 'your turn'
  if (s.state === 'next') return s.min ? `about ${span(Math.ceil(s.min))}` : ''
  if (s.state === 'done') {
    const t = b.times?.[s.name]
    const took = t ? Math.round((t.end - t.start) / MIN) : 0
    return took > 0 ? `took ${span(took)}` : t && t.end > t.start ? 'under 1 min' : ''
  }
  const later = b.stages.reduce((n, x) => n + (x !== s && (x.state === 'now' || x.state === 'next') ? x.min : 0), 0)
  const left = Math.ceil(clockLeft(b, now) - later)
  return [s.pct ? `${Math.round(s.pct)}%` : '', s.min && left > 0 ? `${span(left)} left` : ''].filter(Boolean).join(' · ')
}

export type Row = { key: string; state: State; name: string; side: string; note: string; isStep: boolean; isFirst: boolean; isLive?: boolean; stage?: string }

/** The list as plain rows: a stage, and under an open one its steps. What runs, or waits for the person, is open until they close it.
 *  Under the step where the work stands: what Claude does right now. */
export const rowsOf = (b: Board, open: Record<string, boolean>, now: number, live: Live | null = null): Row[] => {
  const at = live && stands(b)
  const min = live?.since ? Math.round((now - live.since) / MIN) : 0
  const under = (x: Step): Row[] => (live && x === at ? [{ key: 'live', state: live.state, name: '', side: '', note: `${live.text}${min > 0 ? ` · ${span(min)}` : ''}`, isStep: true, isFirst: false, isLive: true }] : [])
  return b.stages.flatMap(s => {
    const isLive = s.state === 'now' || s.state === 'you'
    const isOpen = open[s.name] ?? isLive
    const running = s.steps.find(x => x.state === 'now')
    const stage: Row = { key: `stage:${s.name}`, state: s.state, name: s.name, side: sideOf(b, s, now), note: '', isStep: false, isFirst: false, ...(s.steps.length ? { stage: s.name } : {}) }
    if (!isOpen) return [stage]
    // a live stage with no steps still says what is going on
    if (!s.steps.length) return [stage, ...(s.note ? [{ key: `note:${s.name}`, state: s.state, name: '', side: '', note: s.note, isStep: true, isFirst: true }] : []), ...under(s)]
    return [stage, ...s.steps.flatMap((x, i) => [{ key: `step:${s.name}:${x.name}`, state: x.state, name: x.name, side: '', note: x.note || (x === running ? s.note : ''), isStep: true, isFirst: i === 0 }, ...under(x)])]
  })
}

/** One line for a window too narrow for the panel. */
export const shortLine = (b: Board): string => {
  const s = b.stages.find(x => x.state === 'now') ?? b.stages.find(x => x.state === 'you')
  return s ? `${s.name} (${b.stages.filter(x => x.state === 'done').length} of ${b.stages.length} done) · /map to see it` : ''
}
