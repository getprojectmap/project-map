import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Board, Hint, Job, Live, State, Step } from '../types'
import { brief, carry, cells, chatOf, doing, endOf, endsOf, headline, inOrder, isEndless, isFresh, isNewWork, join, leftOpen, MARK, minutesLeft, move, newest, parse, pause, resume, rowsOf, runs, same, shortLine, stands, startOf, text, toBoard, write } from './board'
import { correct, planOf, question } from './check'

const board = atom({ plugin: 'project-map', key: 'tree' } as const, null)
// what Claude does at this moment, and what runs in the background. It is seen, not told: the lines move also when Claude forgets the map
const lines = atom({ plugin: 'project-map', key: 'lines' } as const, [] as Live[])
// the jobs Claude left running in the background, kept here so that a reload of the plugin does not lose them
const jobs = atom({ plugin: 'project-map', key: 'jobs' } as const, [] as Job[])
const minute = atom({ plugin: 'project-map', key: 'minute' } as const, 0)
const open = atom({ plugin: 'project-map', key: 'open' } as const, {})
// closed by the person: it stays closed for this work, in this chat
const closed = atom({ plugin: 'project-map', key: 'closed' } as const, false)
const hint = atom({ plugin: 'project-map', key: 'hint' } as const, 'new' as Hint)
// whether Claude knows of the map in this conversation: from its first message on, or by the note
const told = atom({ plugin: 'project-map', key: 'told' } as const, false)

const ID = 'project-map'
// see-through: the panel stands on the chat's own background, not on a grey of its own
// 44 columns: a stage's name and its time stand close enough to be read as one line, and the chat keeps the rest
const PANE = { id: ID, title: 'Project map', backgroundColor: 'transparent', columns: 44 } as const
const WIDEST = 48
// Claude's own colours: orange for what runs, green for done, blue for what waits on you
const COLOR: Record<State, string | undefined> = { now: 'claude', done: 'success', you: 'permission', next: undefined }

/** What an empty map says. It suggests no work: that is the person's to say. */
const START: Record<Hint, { head: string; text: string }> = {
  new: { head: 'Nothing planned yet', text: 'Tell Claude what you want to do, in your own words. When it takes a few steps, they show up here and move by themselves.' },
  talk: { head: 'Ready for this chat', text: 'Just carry on. With your next message Claude puts the work of this chat here: what is done, what runs now and what comes next.' },
}
/** Goes to Claude beside the person's next message, once, where the map joins a chat that is under way. */
const NOTE = `The Project map, a panel beside this chat, has just been added to this conversation and is still empty. If the work in this chat takes 2 or more steps, first call mcp__project-map__show with the whole plan: what is already finished as done, what you do now, and what comes next. Then answer the message. If this chat has no such work, answer as usual and leave the map alone.`

const STEP = { type: 'object', required: ['name', 'state'], properties: { name: { type: 'string' }, state: { enum: ['done', 'now', 'next', 'you'] }, note: { type: 'string', description: 'A few plain words, such as "34 of 84"' } } }
const SHOW = 'mcp__project-map__show'
const TOOL = {
  name: 'show',
  title: 'Project map',
  isDeferred: false,
  description: `Fills the Project map, the panel beside the chat (/map) where the person follows the work: what is being built, how far it is, each stage with its steps, and below that the life cycle, how it works and what it is built with.
Call it before you start any build, fix or plan with 2 or more steps, and each time a step starts or ends: first the map, then the work, so that it never shows the last thing while you do the next. Skip it for short answers. When the person asks to see the work on the map, send the whole plan, with what is already finished as done.
Start: send title, goal and stages. Keep it as short as a road sign: stages are one word each, such as Plan, Design, Build, Test, Launch, and steps are 2 to 5 words, such as "Cancel a visit". 3 to 6 stages with 2 to 4 steps each, and honest minutes for every stage. One step is "now"; "you" is for what waits for the person's yes or action, with a note that says what they should do.
For anything with parts, such as an app, a website, a tool or a script with a page, also send flow, architecture and stack in that first call, so the person sees the whole project. Leave them out for a small fix or a one-off job.
Move on: send step alone, the name of the step that starts now; the one before it is ticked off. With state "done" it ends that step, with "you" it waits for the person.
Add: send a new step with its stage. Everything the person asks for, or you promise, gets a step of its own the moment it comes up, also what is for later: state "next", in the stage "Later" when it fits nowhere else. Send stages again only when the plan itself changes; what you leave out is kept.
Write so anyone walking past understands: plain everyday words, never command, file or test names. The map sees by itself what you do this minute and what runs in the background, measures the time, and stops the clock while you wait for the person. A step whose job runs in the background stays open when you start the next one, until you end it. An empty stages list clears it.
A long background script can move the map too: it edits the JSON file this tool answers with (percent, minutes and note on a stage; state and note on a step), and the map follows within 2 seconds.`,
  inputSchema: {
    type: 'object',
    properties: {
      step: { type: 'string', description: 'Moves the map without sending the plan again: the name of the step, as you gave it' },
      stage: { type: 'string', description: 'With a step the map does not have yet: the stage it joins, or a new one of one word' },
      state: { enum: ['now', 'done', 'you', 'next'], description: 'Where that step is; "now" when left out, "next" for later' },
      note: { type: 'string', description: 'A few plain words beside that step' },
      minutes: { type: 'number', description: 'A new guess for the minutes its stage still needs' },
      title: { type: 'string', description: 'The project in one to three words, such as "Booking app"' },
      goal: { type: 'string', description: 'What it is and for whom, at most 8 words, such as "Online booking for a hair salon"' },
      stages: { type: 'array', items: { type: 'object', required: ['name'], properties: { ...STEP.properties, percent: { type: 'number', description: 'Only when it is really measured' }, minutes: { type: 'number', description: 'Minutes this stage still needs' }, steps: { type: 'array', items: STEP } } } },
      flow: { type: 'array', items: STEP, description: "The whole project's life cycle in 5 one-word phases, such as Idea, Plan, Design, Build, Launch; exactly one \"now\"" },
      architecture: { type: 'string', description: 'A small box-and-arrow drawing of how the parts connect, in plain characters (┌─┐ │ ▼ ──►), at most 40 wide and 12 lines, 2 to 5 boxes with one-word labels' },
      stack: { type: 'array', description: 'What each box of the drawing is built with', items: { type: 'object', required: ['part', 'tech'], properties: { part: { type: 'string', description: 'The part, one word where it can be, such as "Website"' }, tech: { type: 'string', description: 'One or two names, such as "React"' } } } },
    },
  },
} as const

/** So long may Claude work without moving the map, then it is reminded. */
const QUIET = 5 * 60_000
/** Goes to Claude beside a tool's answer or the person's next message, where the work went on and the map stood still. */
const old = (x: Step) => `The Project map still shows "${x.name}" as ${x.state === 'you' ? 'waiting for the person. If they have settled it' : 'what runs now. If that is no longer true'}, move the map now: call mcp__project-map__show with the step that runs, or end the last one with state "done".`

/** Goes to Claude when a job in the background is over and its step still runs on the map. */
const over = (step: string) => `The job that ran in the background for "${step}" is over. If that finishes the step, end it on the Project map: call mcp__project-map__show with that step and state "done".`
/** Goes to Claude beside every message of the person's, while there is a map: what they ask for is on it before the work on it starts. */
const NEWS = `If this message brings new work, put it on the Project map before you start on it, also what is for later: call mcp__project-map__show with step, stage and state.`
/** Goes with it once, where the map has put itself right: Claude knows only what it told the map. */
const righted = (said: string[]) => `The Project map has put itself right since you last moved it: ${said.join(', ')}.`
/** So long after Claude has stopped, and after the last question, the map may ask whether it is right. */
const CALM = 3000, BETWEEN = 20_000

/** Whether a message is the person's own. The end of a job in the background, a schedule and another chat write here too. */
const isPersons = (from?: { kind: string; asUser?: boolean }) => !from || ['composer', 'bridge', 'sdk', 'slack-ping'].includes(from.kind) || from.asUser === true

const MONTH = 30 * 24 * 60 * 60_000

/** Keeps the map in four places: on screen and with the conversation, which brings it back when the chat is reopened;
 *  in the plugin's own store, for the steps a crash cuts off before the conversation has saved them;
 *  and in the file a script may edit. Answers what the file now holds. */
async function keep($: EngineInterface, path: string, chat: string, b: Board | null) {
  const next = b && { ...b, at: await $.clock.now() }
  const raw = write(next, chat)
  if (path) await $.fs.write(path, raw)
  await update($, board, () => next, { lasts: 'transcript' })
  await back($, chat, next)
  return raw
}

/** The copy in the store. The map goes on without it: another window may hold the store. */
async function back($: EngineInterface, chat: string, b: Board | null) {
  try {
    if (b) await $.store.set(`chat:${chat}`, b)
    else await $.store.delete(`chat:${chat}`)
  } catch { /* the conversation still has it */ }
}

const stored = async ($: EngineInterface, key: string): Promise<unknown> => $.store.get(key).catch(() => undefined)

/** Throws away the copies of chats that nobody opened for a month. */
async function tidy($: EngineInterface, now: number) {
  for (const key of await $.store.keys().catch(() => [])) {
    if (key.startsWith('chat:') && now - (toBoard(await stored($, key))?.at ?? 0) > MONTH) await $.store.delete(key).catch(() => undefined)
  }
}

const paneOf = async ($: EngineInterface) => (await $.ui.panes()).find(p => p.id === ID)

/** What this conversation says of itself: whether Claude has answered in it, and the calls that moved its map. */
async function past($: EngineInterface) {
  const rows = await $.session.messages().catch(() => [])
  const said = (Array.isArray(rows) ? rows : []).filter(m => m.role === 'assistant')
  return { isTalk: said.length > 0, calls: new Set(said.flatMap(m => m.toolUses ?? []).filter(t => t.tool === SHOW).map(t => t.tool_use_id)) }
}

/** The copies of this chat's map in the store. A chat that is sent to the background (the left arrow) or branched goes on
 *  under another id, and what it kept may miss the turn it was cut off in: its copy is the one whose last call is in it. */
async function copies($: EngineInterface, chat: string, calls: Set<string>) {
  const out = [toBoard(await stored($, `chat:${chat}`))]
  if (calls.size) for (const key of await $.store.keys().catch(() => [])) {
    const b = key.startsWith('chat:') ? toBoard(await stored($, key)) : null
    if (b?.call && calls.has(b.call)) out.push(b)
  }
  return out
}

/** The person closes the panel. One closed while it is empty is not wanted empty: from then on it waits for work, in every chat. */
async function shut($: EngineInterface) {
  await update($, closed, () => true)
  if (!(await read($, board))) await $.store.set('quiet', true).catch(() => undefined)
}

/** Another list of jobs in the background: some began, ended, or were found gone. The engine keeps it over a reload of the plugin. */
const hold = ($: EngineInterface, next: Job[]): Job[] => {
  void update($, jobs, () => next).catch(() => undefined)
  return next
}

export const register: Register = on => {
  // the file as it was last read or written, and the map as this module last left it
  let seen = '', last = '', path = '', chat: string | undefined, said: string | undefined
  // what the session does, and when a script last moved the map: a render in the background is work too
  let isWaiting = false, isAsked = false, isCovered = false, movedAt = 0
  // whether this chat was told where the map is, in a window too narrow for it
  let isTold = false
  // one hand on the map at a time: a look that began before a step moved would put the old step back
  let turn: Promise<unknown> = Promise.resolve(), isLooking = false
  const alone = <T,>(work: () => Promise<T>): Promise<T> => {
    const mine = turn.then(work)
    turn = mine.catch(() => undefined)
    return mine
  }
  let look = async () => {}
  // the calls of Claude's that run now, by id; since when nothing runs; the jobs in the background; and whether Claude's turn is over
  const running = new Map<string, { text: string; since: number }>()
  let free = 0, behind: Job[] = [], hasStopped = false
  // watches without an end, which are no work under way; and the helpers the engine has listed
  const endless = new Set<string>(), listed = new Set<string>()
  // the clock at the last look, so that a call of Claude's never waits for the map; the work since the map moved; the line as drawn
  let tick = 0, worked = 0, drawn = ''
  // whether the person has written since the map moved
  let hasAnswer = false
  // the check: what Claude changed since the map moved, whether one is due, when Claude stopped and when the last one was, what it found right, and what it changed
  let changes = 0, isDue = false, stoppedAt = 0, askedAt = 0, isAsking = false, right = '', mended: string[] = [], stopper = new AbortController()
  /** Whether a job in the background runs for this step: its own, or one of which nobody knows whose it is. */
  const hasJob = (x: Step) => behind.some(j => !j.step || same(j.step, x.name))
  const linesNow = (at: Step): Live[] => {
    const call = [...running.values()].pop(), more = behind.length - 3
    const left: Live[] = behind.slice(-3).map(j => ({ text: `In the background: ${j.text}`, since: j.since, state: 'now', step: j.step, isJob: true }))
    if (more > 0) left.push({ text: `and ${more} more in the background`, since: 0, state: 'now', isJob: true })
    if (isAsked) return [{ text: 'Waits for your answer', since: 0, state: 'you' }, ...left]
    if (hasStopped && left.length && (at.state === 'you' || hasJob(at))) return left
    // a window in front may be a question of the engine's own: a call that seems to run may wait behind it
    if (isWaiting) return [{ text: isCovered ? 'A window is open, your turn' : 'Claude has stopped, your turn', since: 0, state: 'you' }, ...left]
    return [call ? { ...call, state: 'now' } : { text: 'Thinking', since: free, state: 'now' }, ...left]
  }
  const SCRIPT = 180_000
  /** Whether it is the person's turn: not while Claude works, nor while a job it left behind runs for the step under way. */
  const isStill = (b: Board | null) => isAsked || (isWaiting && !(hasStopped && behind.length && b && stands(b)?.state === 'now'))
  /** The clock stands still in the person's turn, except while a script moves the map. A map it does not change is the same one, and not saved again. */
  const timed = (b: Board, now: number) => (!isStill(b) ? resume(b, now) : now - movedAt > SCRIPT ? pause(b, now) : b)

  /** Whether the map may be wrong now that Claude has stopped: since it moved something was done, or the person has written while there
   *  is work on it, or a step runs with nothing behind it. */
  const isBehind = (b: Board) => changes > 0 || (hasAnswer && inOrder(b).some(x => x.state !== 'done')) || (planOf(b) !== right && inOrder(b).some(x => x.state === 'now' && !hasJob(x)))

  on('session.start', async ($, e, next) => {
    await $.tool.register(TOOL)
    await $.command.register({ name: 'map', description: 'Show or hide the project map' })

    look = () => alone(async () => {
      const now = await $.clock.now(), info = await $.session.info(), id = await $.session.id()
      const isFirst = chat === undefined, isNewChat = chat !== id
      path = info.scratchpadDir ? `${info.scratchpadDir.replace(/\\/g, '/')}/board.json` : ''
      chat = id
      const raw = path ? await $.fs.read(path).catch(() => '') : seen
      const held = await read($, board)

      if (isNewChat) {
        // a chat begins, is reopened, or takes another one's place (/clear and /resume raise no session.start)
        if (isFirst) { isWaiting = hasStopped = info.state?.status !== 'busy'; behind = await read($, jobs) } else behind = hold($, [])
        movedAt = 0
        isTold = false
        const isOwn = chatOf(raw) === id || (isFirst && !chatOf(raw))
        const { isTalk, calls } = await past($)
        const found = newest(held, ...(await copies($, id, calls)), isOwn ? parse(raw) : null)
        // the time the chat was closed is not work: the clock stopped when the map last changed. Where Claude is at work, it runs
        if (found) {
          const still = pause(found, found.at || now)
          seen = last = await keep($, path, id, isWaiting ? still : resume(still, now))
        }
        else {
          // nothing is written over the conversation: what it kept may still be on its way
          if (path && raw) await $.fs.write(path, '')
          seen = last = ''
        }
        const isLate = !found && isTalk && !(await read($, told))
        await update($, hint, () => (isLate ? 'talk' : 'new'))
        const isQuiet = !found && (await stored($, 'quiet')) === true
        if (!isFirst || isQuiet) await update($, closed, () => isQuiet)
        // a panel an earlier version left open is opened anew, to take this one's title and background
        if (isQuiet) void $.ui.close({ id: ID })
        else if ((await paneOf($)) || !(await read($, closed))) void $.ui.open(PANE)
        if (isFirst) void tidy($, now)
      } else if (raw !== seen) {
        const from = parse(raw), b = from && resume(from, now)
        // a file caught half written is read again on the next look
        if (b) {
          if (held) { movedAt = now; worked = 0 }
          // a script that corrected the minutes moves the clock too
          const until = held && minutesLeft(b) !== minutesLeft(held) ? now + minutesLeft(b) * 60_000 : b.until
          const moved = { ...b, until, at: now }
          await update($, board, () => moved, { lasts: 'transcript' })
          await back($, id, moved)
          seen = raw
          last = write(moved, id)
        } else if (!raw && held) {
          // the temporary folder was cleaned up: the map is still here
          seen = write(held, id)
          await $.fs.write(path, seen)
        }
      } else if (write(held, id) !== last) {
        // the conversation went back, or brought its map a moment late
        seen = last = await keep($, path, id, held)
      }

      if (isNewChat) { running.clear(); worked = changes = 0; hasAnswer = isDue = false; mended = [] }
      // a helper is over when the engine says so, whoever started it and however it ended
      if (behind.some(j => j.isAgent)) {
        const helpers = await Promise.resolve().then(() => $.agent.list()).catch(() => undefined)
        const goes = new Map((helpers ?? []).map(a => [a.id, a.taskStatus === 'running' || a.taskStatus === 'pending' || a.taskStatus === 'paused']))
        // one the engine never listed (it runs elsewhere) is not called over for that
        const isOver = (j: Job) => Boolean(j.isAgent) && (goes.has(j.id) ? !goes.get(j.id) : listed.has(j.id))
        if (helpers && behind.some(isOver)) { behind = hold($, behind.filter(j => !isOver(j))); changes++ }
        for (const id of goes.keys()) listed.add(id)
      }
      const was = await read($, board), b = was && timed(was, now)
      if (b !== was) seen = last = await keep($, path, id, b)
      if (!isNewChat && !isStill(b)) worked += now - tick
      tick = now
      const at = b && stands(b), seenNow = at ? linesNow(at) : []
      if (JSON.stringify(seenNow) !== drawn) { drawn = JSON.stringify(seenNow); await update($, lines, () => seenNow) }
      const m = Math.floor(now / 60_000)
      if (m !== (await read($, minute))) await update($, minute, () => m)

      // while the panel is out of sight (a narrow window, or another tab in front) one line under the prompt stands in for it
      const pane = await paneOf($), isWanted = !isNewChat && !(await read($, closed))
      const line = isWanted && b && !pane?.isShown ? shortLine(b) || undefined : undefined
      if (line !== said) { said = line; $.ui.status(line) }
      // an empty map is not worth a line that stays: it is said once
      if (e.isInteractive && isWanted && !b && pane && !pane.isPlaced && !isTold) { isTold = true; $.ui.toast('Project Map is on. Type /map to see it.', { timeoutMs: 8000 }) }
    })
    /** Claude has stopped, and nobody else will move the map until the person writes. One question to Claude, beside the chat and seen
     *  by nobody, puts it right. It is asked only where the map may be wrong, and dropped as soon as the work goes on. */
    const check = async () => {
      if (isAsking || tick - stoppedAt < CALM || tick - askedAt < BETWEEN) return
      isDue = false
      isAsking = true
      try {
        const b = await read($, board)
        if (!b || !isBehind(b) || (await read($, closed)) || !(await $.session.surfaces()).length) return
        // what the chat holds is cheap to read again only while the engine still has it at hand
        // (an engine too old to say, or to ask the question, fails here: then the map stays as Claude left it)
        if ((await Promise.resolve().then(() => $.session.usage()).catch(() => undefined))?.promptCache?.isWarm === false) return
        askedAt = tick
        stopper = new AbortController()
        const answer = await Promise.resolve().then(() => $.model.fork({ prompt: question(b, behind.map(j => j.text)) }, { signal: stopper.signal })).catch(() => undefined)
        if (!answer?.isAnswered) return
        await alone(async () => {
          const held = await read($, board)
          if (!held || !hasStopped || planOf(held) !== planOf(b)) return
          const { board: fixed, said, joined } = correct(held, answer.text, { hasAnswer, hasJob: behind.length > 0 })
          changes = worked = 0
          // what the person wrote is dealt with: it answers nothing that was put on the map after it
          hasAnswer = false
          right = planOf(fixed)
          if (!said.length) return
          mended = said
          if (joined.length) await update($, open, o => ({ ...o, ...Object.fromEntries(joined.map(name => [name, true])) }))
          // what is over was over when Claude stopped
          const now = held.rest || (await $.clock.now())
          seen = last = await keep($, path, chat ?? '', timedAs(held, { ...carry(held, fixed, now), rest: held.rest, call: held.call }, now))
        })
      } finally { isAsking = false }
    }

    await look()
    $.clock.every(2000, async () => {
      if (isLooking) return
      isLooking = true
      await look().finally(() => { isLooking = false })
      // the question takes seconds: the panel goes on looking meanwhile
      if (isDue) void check().catch(() => undefined)
    })
    return next(e)
  })

  // the clock runs while Claude works and stands still while it waits for the person
  on('session.state', async ($, e, next) => {
    isWaiting = e.status !== 'busy'
    // a window the person opened by themselves asks nothing of them, but it cannot be told from one of the engine's
    isCovered = e.status === 'waiting' && e.waitingFor === 'dialog open'
    isAsked = e.status === 'waiting' && !isCovered
    if (e.status === 'idle') running.clear()
    if (!running.size) free = tick
    await alone(async () => {
      const b = await read($, board), now = await $.clock.now(), to = b && timed(b, now)
      if (to !== b && chat !== undefined) seen = last = await keep($, path, chat, to)
    })
    return next(e)
  })

  // a map that joins a chat under way is filled with the person's next message, whatever it says: a note goes with it, once
  on('prompt.submit', async ($, e, next) => {
    const ends = e.origin?.kind === 'task-notification' ? endsOf(e.text) : [], ended = behind.filter(j => ends.includes(j.id))
    if (ended.length) { behind = hold($, behind.filter(j => !ended.includes(j))); changes++ }
    // a slash command, or a text of the engine's own, is not that message
    if (e.command || e.isMeta) return next(e)
    const b = await read($, board), at = b && stands(b), isClosed = await read($, closed), isPerson = isPersons(e.origin)
    const isSeen = isPerson && !isClosed && (await $.session.surfaces()).length > 0
    const isWanted = isSeen && (await read($, hint)) === 'talk' && !b
    // their words may settle the step that waited for them; what ran before may be over, also when a job in the background says so
    const isOld = Boolean(at) && !isClosed && (at!.state === 'you' ? isPerson : worked > 60_000)
    const isOver = !isClosed && b ? ended.find(j => j.step && runs(b, j.step)) : undefined
    if (isPerson) hasAnswer = true
    if (isOld) worked = 0
    const note = [isWanted ? NOTE : '', isOver ? over(isOver.step) : isOld ? old(at!) : '', !isClosed && b && mended.length ? righted(mended) : '', isSeen && b ? NEWS : ''].filter(Boolean).join(' ')
    if (!isClosed) mended = []
    const done = await next(note ? { ...e, context: [...(e.context ?? []), note] } : e)
    if (done.drop === undefined && isPerson && (isWanted || (await read($, hint)) === 'new')) {
      if (isWanted) await update($, hint, () => 'new' as const)
      if (!(await read($, told))) await update($, told, () => true, { lasts: 'transcript' })
    }
    return done
  })

  // every call Claude starts passes here, untouched. An agent's calls are its own: the line shows that the agent runs
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    hasStopped = false
    if (e.tool === SHOW) return next(e)
    const call = e as { description?: unknown; command?: string }, since = tick, what = doing(e.tool, call.description)
    running.set(e.tool_use_id, { text: what, since })
    const ran = await next(e).finally(() => {
      running.delete(e.tool_use_id)
      if (!running.size) free = tick
    })
    if (ran.deny !== undefined || ran.isError) return ran
    if (!ran.isReadOnly) changes++
    const r = ran.result as any, id = startOf(r), end = endOf(e.tool, r)
    if (id && r.persistent) endless.add(id)
    else if (id && !isEndless(call.command)) {
      const b = await read($, board), step = b && stands(b)
      behind = hold($, [...behind.filter(j => j.id !== id), { id, text: brief(text(call.description) ? what : text(r.workflowName) || what), since, step: step?.state === 'now' ? step.name : '', ...(id === text(r.agentId) ? { isAgent: true } : {}) }])
    }
    if (behind.some(j => j.id === end)) { behind = hold($, behind.filter(j => j.id !== end)); changes++ }
    if (worked < QUIET) return ran
    const b = await read($, board), at = b && stands(b)
    if (!at || (await read($, closed))) return ran
    worked = 0
    return { ...ran, context: [...(ran.context ?? []), old(at)] }
  })

  // the turn is over, but what Claude left running in the background is still work. The engine's own list is the true one:
  // a job whose end nobody told is gone from it
  on('classic.Stop', async ($, e, next) => {
    hasStopped = true
    const still = e.background_tasks?.filter(t => !isEndless(t.command) && !endless.has(t.id))
    if (still) behind = hold($, still.map(t => behind.find(j => j.id === t.id) ?? { id: t.id, text: brief(doing('', t.description)), since: tick, step: '' }))
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) { hasStopped = true; stoppedAt = tick; isDue = e.reason === 'answer' }
    // a helper that ends: what it did may have settled a step
    else if (behind.some(j => j.isAgent && j.id === e.agentId)) { behind = hold($, behind.filter(j => j.id !== e.agentId)); changes++ }
    return next(e)
  })
  // a helper the person starts beside the chat (a fork of a side question, /fork, /subtask) is no call of Claude's: it is work under way all the same
  on('agent.spawn', async ($, e, next) => {
    const started = await next(e), id = text(started.agentId)
    if (id && e.background && !e.tool_use_id && e.parentAgentId === undefined) behind = hold($, [...behind.filter(j => j.id !== id), { id, text: brief(text(e.description)) || 'A helper', since: tick, step: '', isAgent: true }])
    return started
  })
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) { hasStopped = isDue = false; stopper.abort(); free = tick }
    return next(e)
  })

  /** The clock of a map that moved: a plain step keeps the one it had; a new plan, new minutes or a finished stage sets it. */
  const timedAs = (prev: Board | null, b: Board, now: number, isSet = false): Board =>
    ({ ...b, until: prev?.until && !isSet && minutesLeft(b) === minutesLeft(prev) ? prev.until : minutesLeft(b) ? now + minutesLeft(b) * 60_000 : 0 })

  on('tool.run', { tool: SHOW }, async ($, e) => {
    // a chat that was just cleared or reopened: its own map first
    if ((await $.session.id()) !== chat) await look()
    return alone(async () => {
      // whoever moves the map is at work
      isWaiting = false
      const now = await $.clock.now()
      const held = await read($, board), prev = held && resume(held, now)
      const name = text(e.step), stage = text(e.stage), to = (e.state ?? 'now') as State, minutes = e.minutes as number | undefined
      const busy = behind.map(j => j.step).filter(Boolean)
      let b: Board | null, home = ''
      if (!e.stages) {
        if (!name) return { result: 'Send stages to start a map, or step to move one.' }
        if (!prev) return { result: 'There is no map yet: send title and stages first.' }
        const how = { minutes, hasAnswer, stage, busy }
        b = move(prev, name, to, text(e.note), how)
        if (!b && stage) {
          const joined = join(prev, stage, name, to, minutes)
          home = joined.stage
          b = move(joined.board, name, to, text(e.note), { ...how, stage: home })
        }
        if (!b) return { result: `No step has that name. The steps: ${inOrder(prev).map(x => x.name).join(' | ')}. To add one, name its stage too.` }
      } else b = toBoard({ ...e, title: e.title || prev?.title })
      const next = b && timedAs(prev, { ...carry(isFresh(prev, b) ? null : prev, b, now), rest: 0, call: e.tool_use_id }, now, Boolean(e.stages || e.minutes))
      seen = last = await keep($, path, chat ?? '', next)
      worked = changes = 0
      hasAnswer = false
      mended = []
      if (!next) return { result: 'The map is empty again.' }
      // closed by the person, it stays closed for that work: other work opens it again
      if (e.stages && isNewWork(prev, next)) await update($, closed, () => false)
      // what is for later stands in a folded stage: opened, the person sees at once that it is there
      if (home && to === 'next') await update($, open, o => ({ ...o, [home]: true }))
      if (!(await read($, closed)) && !(await paneOf($))) void $.ui.open(PANE)
      if (e.stages) return { result: path ? `The map is up. Its file: ${path}` : 'The map is up.' }
      const kept = [...new Set(busy)].filter(n => !same(n, name) && runs(next, n))
      const left = to === 'next' ? [] : leftOpen(next, name).filter(n => !kept.some(k => same(k, n)))
      return { result: [
        home ? `Added to ${home}.` : 'Moved.',
        kept.length ? `Still open while its job runs in the background: ${kept.join(' | ')}.` : '',
        left.length ? `These come before it and are not ticked: ${left.join(' | ')}.` : '',
        kept.length || left.length ? 'End each one that is finished with state "done".' : '',
      ].filter(Boolean).join(' ') }
    })
  })

  on('ui.close', async ($, e, next) => {
    if (e.id === ID && e.origin.kind === 'person') await shut($)
    return next(e)
  })

  on('command.run', { command: 'map' }, async $ => {
    if ((await paneOf($))?.isShown) {
      await shut($)
      await $.ui.close({ id: ID })
      return { text: `Map closed. It comes back ${(await read($, board)) ? 'with new work' : 'when there is work to show'}, or when you type /map.` }
    }
    await update($, closed, () => false)
    await $.store.delete('quiet').catch(() => undefined)
    // `focus` is what brings it in front of another tab, such as Files; a plain open of an open panel only renames it
    await $.ui.open({ ...PANE, focus: true })
    return { text: 'Map opened. Press Esc to go back to typing.' }
  })

  on('ui.render', { component: 'Pane', requestId: ID }, async ($, e) => {
    const { Box, Button, Progress, Text } = $.ui.resolve(e)
    const b = await read($, board)
    const now = (await read($, minute)) * 60_000
    const under = await read($, lines)
    const isOpen = await read($, open)
    const isText = e.surface === 'terminal'
    const room = Math.max(20, isText ? Math.min(WIDEST, e.props.bodyColumns - 2) : e.props.bodyColumns - 2)

    if (!b) {
      const { head, text } = START[await read($, hint)]
      return (
        <Box flexDirection="column" gap={1} paddingX={1} width={isText ? room + 2 : undefined}>
          <Box flexDirection="column">
            <Text color="claude" bold wrap="truncate">✻ Project map</Text>
            <Text bold wrap="wrap">{head}</Text>
          </Box>
          <Text dimColor wrap="wrap">{text}</Text>
          <Text dimColor wrap="wrap">/map hides this panel.</Text>
        </Box>
      )
    }

    const flip = (key: string, was: boolean) => () => update($, open, o => ({ ...o, [key]: !was }))
    const { part, text } = headline(b, now)
    const fill = Math.round(part * room)
    const rows = rowsOf(b, isOpen, now, under)
    const flow = b.flow ?? [], arch = b.arch ?? [], stack = b.stack ?? []
    const partW = Math.min(18, Math.max(0, ...stack.map(p => p.part.length))) + 2

    const row = (r: (typeof rows)[number]) => {
      const isDone = r.state === 'done'
      // one line whatever it says, so that the list below it never jumps. A job in the background says the same for minutes: it may take two
      if (r.isLive) return (
        <Box flexDirection="row">
          <Box width={7} flexShrink={0}><Text> </Text></Box>
          <Box flexShrink={1}><Text color={COLOR[r.state]} wrap={r.isJob ? 'wrap' : 'truncate'}>{r.note}</Text></Box>
        </Box>
      )
      if (r.isStep) return (
        <Box flexDirection="row">
          <Box width={5} flexShrink={0}><Text dimColor>{r.isFirst ? '  ⎿' : ' '}</Text></Box>
          {r.name ? <Box width={2} flexShrink={0}><Text color={COLOR[r.state]}>{MARK[r.state]}</Text></Box> : null}
          <Box flexShrink={1}>
            <Text wrap="wrap">
              <Text bold={r.state === 'now'} dimColor={isDone} strikethrough={isDone}>{r.name}</Text>
              {r.note ? <Text dimColor>{r.name ? `  ${r.note}` : r.note}</Text> : ''}
            </Text>
          </Box>
        </Box>
      )
      const mark = <Text color={COLOR[r.state]}>{`${MARK[r.state]} `}</Text>
      const isLive = r.state === 'now' || r.state === 'you'
      const side = r.side ? <Text color={r.state === 'you' ? 'permission' : undefined} dimColor={r.state !== 'you'}>{r.side}</Text> : ''
      // the terminal keeps an empty column before a button that holds a Box, which would push the stage out of
      // line with the others: there the line is text alone, and spaces bring the time to the right edge
      const free = room - 2 - (r.side ? cells(r.side) + 1 : 0)
      const shown = cells(r.name) > free ? `${[...r.name].slice(0, Math.max(1, free - 1)).join('')}…` : r.name
      const line = isText ? (
        <Text wrap="truncate">{mark}<Text bold={isLive} dimColor={isDone} strikethrough={isDone}>{shown}</Text>{r.side ? ' '.repeat(Math.max(1, room - 2 - cells(shown) - cells(r.side))) : ''}{side}</Text>
      ) : (
        <Box flexDirection="row" justifyContent="space-between" width={room}>
          <Box flexShrink={1}>
            <Text wrap="truncate">{mark}<Text bold={isLive} dimColor={isDone} strikethrough={isDone}>{r.name}</Text></Text>
          </Box>
          {r.side ? <Box flexShrink={0} marginLeft={2}>{side}</Box> : null}
        </Box>
      )
      const name = r.stage
      if (!name) return line
      const was = isOpen[name] ?? (r.state === 'now' || r.state === 'you')
      return <Button key={r.key} label={`${was ? 'Close' : 'Open'} ${name}`} plain onPress={flip(name, was)}>{line}</Button>
    }

    /** A part below the list, open until the person folds it. */
    const section = (key: string, title: string, body: () => unknown, indent = 2) => {
      const was = isOpen[key] ?? true
      return (
        <Box flexDirection="column">
          <Button key={key} label={`${was ? 'Close' : 'Open'} ${title}`} plain onPress={flip(key, was)}><Text bold>{`${was ? '▾' : '▸'} ${title}`}</Text></Button>
          {was ? <Box flexDirection="column" paddingLeft={indent}>{body() as any}</Box> : null}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        <Box flexDirection="column">
          <Text color="claude" bold wrap="truncate">{`✻ ${b.title}`}</Text>
          {b.goal ? <Text dimColor wrap="wrap">{b.goal}</Text> : null}
        </Box>
        <Box flexDirection="column">
          {isText
            ? <Text wrap="truncate"><Text color="claude">{'━'.repeat(fill)}</Text><Text color="subtle">{'━'.repeat(room - fill)}</Text></Text>
            : <Progress label={b.title} value={part} color="claude" />}
          <Text wrap="truncate">{text}</Text>
        </Box>
        <Box flexDirection="column">{rows.map(row)}</Box>
        {flow.length ? section('part:flow', 'Life cycle', () => (
          <Text wrap="wrap">{flow.map((p, i) => <Text>{i ? <Text dimColor>{' → '}</Text> : ''}<Text color={p.state === 'now' ? 'claude' : undefined} bold={p.state === 'now'} dimColor={p.state !== 'now'}>{p.name}</Text></Text>)}</Text>
        )) : null}
        {arch.length ? section('part:arch', 'How it works', () => arch.map(l => <Text wrap="truncate" mono>{l || ' '}</Text>), 0) : null}
        {stack.length ? section('part:stack', 'Built with', () => stack.map(p => (
          <Box flexDirection="row">
            <Box width={partW} flexShrink={0}><Text dimColor wrap="truncate">{p.part}</Text></Box>
            <Box flexShrink={1}><Text wrap="wrap">{p.tech}</Text></Box>
          </Box>
        ))) : null}
      </Box>
    )
  })
}
