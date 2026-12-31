import type { Board, Live, Part, Stage, State, Step, Times } from '../types'

export const STATES: readonly State[] = ['done', 'now', 'next', 'you']
export const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const state = (v: unknown): State => (STATES.includes(v as State) ? (v as State) : 'next')
export const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** A stage with steps is where its steps are. */
const stateOf = (steps: Step[], own: State): State => {
  if (!steps.length) return own
  if (steps.every(s => s.state === 'done')) return 'done'
  if (steps.some(s => s.state === 'now')) return 'now'
  const open = steps.filter(s => s.state !== 'done')
  // where the next thing to happen is the person's, they must see it
  if (open[0]!.state === 'you') return 'you'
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
  return { title: text(b.title) || 'Project map', until: num(b.until), stages, goal: text(b.goal), flow: steps(b.flow), arch: drawing(b.arch ?? b.architecture), stack, times, rest: num(b.rest), at: num(b.at), call: text(b.call), here: text(b.here) }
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
    if (!was?.start && s.state !== 'now' && s.state !== 'done') continue
    // a stage that rests while others go on, or is opened again, keeps the time it took so far
    times[s.name] = s.state === 'now' ? { start: was?.end ? now - (was.end - was.start) : was?.start || now, end: 0 } : { start: was?.start || now, end: was?.end || now }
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

/** The minutes a stage still needs: none when it is done, or when all that is open in it is the person's. */
const needs = (s: Stage) => (s.state === 'now' || s.state === 'next' || s.steps.some(x => x.state === 'next') ? s.min : 0)

export const minutesLeft = (b: Board) => b.stages.reduce((n, s) => n + needs(s), 0)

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
export const inOrder = (b: Board): Step[] => b.stages.flatMap(s => (s.steps.length ? s.steps : [s]))

/** Where the work stands: at the step that runs, or else at the one that waits for the person. Of two, at the one Claude moved to last. */
export const stands = (b: Board): Step | undefined => {
  const at = (state: State) => {
    const all = inOrder(b).filter(x => x.state === state)
    return all.find(x => same(x.name, b.here ?? '')) ?? all[0]
  }
  return at('now') ?? at('you')
}

/** Whether a step of that name runs now. */
export const runs = (b: Board, name: string): boolean => inOrder(b).some(x => x.state === 'now' && same(x.name, name))

/** The steps before this one that nobody ticked off. The map does not tick them by itself: they may really be open. */
export const leftOpen = (b: Board, name: string): string[] => {
  const all = inOrder(b)
  return all.slice(0, Math.max(0, all.findIndex(x => same(x.name, name)))).filter(x => x.state !== 'done').map(x => x.name)
}

/** Where the tool's description puts what is promised and has no stage yet. */
const LATER = 'Later'
/** Whether a step of that name waits there: it leaves for the stage it is started in. */
const waits = (s: Stage, x: Step, name: string) => same(s.name, LATER) && x.state === 'next' && same(x.name, name)

/** The stage a step is meant in, and whether the name is a step there or the stage itself; -1 when nobody has that name.
 *  A stage nobody knows is a slip of the pen where the step is known. */
const find = (b: Board, name: string, stage: string): { at: number; isStep: boolean } => {
  const has = (s: Stage) => s.steps.some(x => same(x.name, name) && (!stage || same(stage, s.name) || !waits(s, x, name)))
  const own = stage ? b.stages.findIndex(s => same(s.name, stage)) : -1
  const at = own < 0 ? b.stages.findIndex(has) : has(b.stages[own]!) ? own : -1
  if (at >= 0) return { at, isStep: true }
  return { at: !stage || same(stage, name) ? b.stages.findIndex(s => same(s.name, name)) : -1, isStep: false }
}

/** The step a name means, in that stage where one is given. */
export const stepOf = (b: Board, name: string, stage = ''): Step | undefined => {
  const { at, isStep } = find(b, name, stage)
  return isStep ? b.stages[at]!.steps.find(x => same(x.name, name)) : b.stages[at]
}

type Also = {
  minutes?: number
  /** The person has written since the last move. */
  hasAnswer?: boolean
  /** The stage the step is meant in. */
  stage?: string
  /** The steps whose job still runs in the background: they are not over because another one starts. */
  busy?: string[]
  /** Only this step is put right: the work itself does not move on. */
  isAlone?: boolean
}

/** One step moves and the rest of the plan stays: what ran before it is done. So is the step the work stood still at
 *  to wait for the person, once they have answered. Null when no step has that name. */
export const move = (b: Board, name: string, to: State, note: string, { minutes, hasAnswer = false, stage = '', busy = [], isAlone = false }: Also = {}): Board | null => {
  const { at, isStep } = find(b, name, stage)
  if (at < 0) return null
  const goesOn = !isAlone && (to === 'now' || to === 'you')
  // where something else runs, or two steps wait, the answer may have been about anything
  const isSettled = hasAnswer && !inOrder(b).some(x => x.state === 'now') && inOrder(b).filter(x => x.state === 'you').length === 1
  const isOver = (x: Step) => (x.state === 'now' && !busy.some(n => same(n, x.name))) || (isSettled && x.state === 'you')
  const tick = (x: Step): Step => (goesOn && isOver(x) ? { ...x, state: 'done' } : x)
  return {
    ...b,
    ...(goesOn ? { here: text(name) } : {}),
    stages: b.stages.map((s, i) => {
      const isIt = i === at
      const steps = s.steps.map(x => (isIt && isStep && same(x.name, name) ? { ...x, state: to, note: note || (to === 'done' ? '' : x.note) } : isIt && !isStep && to === 'done' ? { ...x, state: 'done' as const } : tick(x)))
      const own = isIt ? (isStep ? s.state : to) : tick(s).state
      return { ...s, steps, state: stateOf(steps, own), ...(isIt && !isStep && note ? { note } : {}), ...(isIt && minutes ? { min: minutes } : {}) }
    }),
  }
}

/** A step nobody planned joins a stage, or begins a new one: ahead of what is still to come, or behind it when it is for later.
 *  One that waited under Later leaves it for the stage it is started in. What is for later does not open a finished stage again:
 *  it waits under Later. Answers the map and the stage the step is in. */
export const join = (from: Board, stage: string, name: string, to: State, minutes = 0): { board: Board; stage: string } => {
  const b = { ...from, stages: from.stages.filter(s => !s.steps.length || !s.steps.every(x => waits(s, x, name))).map(s => ({ ...s, steps: s.steps.filter(x => !waits(s, x, name)) })) }
  const named = b.stages.find(s => same(s.name, stage))
  const home = named?.state === 'done' && to === 'next' ? b.stages.find(s => same(s.name, LATER))?.name ?? LATER : named?.name ?? text(stage)
  const put = <T extends Step>(all: T[], x: T): T[] => {
    const i = to === 'next' ? -1 : all.findIndex(o => o.state === 'next')
    return i < 0 ? [...all, x] : [...all.slice(0, i), x, ...all.slice(i)]
  }
  const step: Step = { name: text(name), state: 'next', note: '' }
  if (!b.stages.some(s => s.name === home)) return { stage: home, board: { ...b, stages: put(b.stages, { name: home, state: 'next', note: '', pct: 0, min: minutes, steps: [step] }) } }
  // a finished stage that is opened again: the minutes it once needed are over
  return { stage: home, board: { ...b, stages: b.stages.map(s => (s.name === home ? { ...s, ...(s.state === 'done' ? { note: '', pct: 0, min: minutes } : {}), steps: put(s.steps.length ? s.steps : [{ name: s.name, state: s.state, note: '' }], step) } : s)) } }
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

/** A job in a few words: a helper the person started carries their whole question. */
export const brief = (words: string): string => {
  const all = text(words)
  if (cells(all) <= 40) return all
  const cut = all.slice(0, 40)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 20 ? cut.lastIndexOf(' ') : 40).replace(/[\s.,;:!?]+$/, '')}…`
}

/** The job a call leaves running in the background, by the id its end is told with: a command, an agent, a workflow, a watch. */
export const startOf = (r: any): string => text(r?.backgroundTaskId) || (text(r?.status).endsWith('_launched') ? text(r.taskId) || text(r.agentId) : typeof r?.timeoutMs === 'number' ? text(r.taskId) : '')

/** The job a call has stopped, or found at its end. */
export const endOf = (tool: string, r: any): string => {
  if (tool === 'TaskStop' || tool === 'KillShell') return text(r?.task_id) || text(r?.shell_id)
  const x = r?.task ?? r
  return /^(completed|failed|killed|stopped|cancelled)$/.test(text(x?.status)) ? text(x.taskId) || text(x.task_id) : ''
}

/** The jobs a message of the engine's says are over. One that only tells what a watch has seen names no status. */
export const endsOf = (message: string): string[] =>
  message.split('</task-notification>').filter(x => /<status>(?!running|pending|working)/.test(x)).map(x => /<task-id>([^<]+)<\/task-id>/.exec(x)?.[1]?.trim() ?? '').filter(Boolean)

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
  const later = b.stages.reduce((n, x) => n + (x !== s ? needs(x) : 0), 0)
  const left = Math.ceil(clockLeft(b, now) - later)
  return [s.pct ? `${Math.round(s.pct)}%` : '', s.min && left > 0 ? `${span(left)} left` : ''].filter(Boolean).join(' · ')
}

export type Row = { key: string; state: State; name: string; side: string; note: string; isStep: boolean; isFirst: boolean; isLive?: boolean; isJob?: boolean; stage?: string }

/** The list as plain rows: a stage, and under an open one its steps. What runs, or waits for the person, is open until they close it.
 *  Under the step where the work stands: what Claude does right now. A job in the background stands under the step it was started for, while that runs. */
export const rowsOf = (b: Board, open: Record<string, boolean>, now: number, lines: Live[] = []): Row[] => {
  const at = stands(b)
  const home = (l: Live) => (l.step ? inOrder(b).find(x => x.state === 'now' && same(x.name, l.step!)) : undefined) ?? at
  const since = (l: Live) => (l.since ? Math.round((now - l.since) / MIN) : 0)
  // a job that carries its step's own name says it only once
  const words = (l: Live, x: Step) => (l.isJob && same(l.text, `In the background: ${x.name}`) ? 'In the background' : l.text)
  const under = (x: Step): Row[] => lines.flatMap((l, i) => (home(l) === x ? [{ key: `live:${i}`, state: l.state, name: '', side: '', note: `${words(l, x)}${since(l) > 0 ? ` · ${span(since(l))}` : ''}`, isStep: true, isFirst: false, isLive: true, isJob: Boolean(l.isJob) }] : []))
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
