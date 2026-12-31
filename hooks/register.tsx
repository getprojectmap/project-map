import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Board, Hint, Live, State, Step } from '../types'
import { carry, cells, chatOf, doing, headline, isEndless, isFresh, isNewWork, leftOpen, MARK, minutesLeft, move, newest, parse, pause, resume, rowsOf, shortLine, stands, toBoard, write } from './board'

const board = atom({ plugin: 'project-map', key: 'tree' } as const, null)
// what Claude does at this moment. It is seen, not told: the line moves also when Claude forgets the map
const live = atom({ plugin: 'project-map', key: 'live' } as const, null as Live | null)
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
Call it before you start any build, fix or plan with 2 or more steps, and each time a step starts or ends. Skip it for short answers. When the person asks to see the work on the map, send the whole plan, with what is already finished as done.
Start: send title, goal and stages. Keep it as short as a road sign: stages are one word each, such as Plan, Design, Build, Test, Launch, and steps are 2 to 5 words, such as "Cancel a visit". 3 to 6 stages with 2 to 4 steps each, and honest minutes for every stage. Exactly one step is "now"; "you" is for what waits for the person's yes or action.
For anything with parts, such as an app, a website, a tool or a script with a page, also send flow, architecture and stack in that first call, so the person sees the whole project. Leave them out for a small fix or a one-off job.
Move on: send step alone, the name of the step that starts now; the one before it is ticked off. With state "done" it ends that step, with "you" it waits for the person. Send stages again only when the plan itself changes; what you leave out is kept.
Write so anyone walking past understands: plain everyday words, never command, file or test names. The map measures the time by itself and stops the clock while you wait for the person. An empty stages list clears it.
A long background script can move the map too: it edits the JSON file this tool answers with (percent, minutes and note on a stage; state and note on a step), and the map follows within 2 seconds.`,
  inputSchema: {
    type: 'object',
    properties: {
      step: { type: 'string', description: 'Moves the map without sending the plan again: the name of the step, as you gave it' },
      state: { enum: ['now', 'done', 'you'], description: 'Where that step is; "now" when left out' },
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
const QUIET = 8 * 60_000
/** Goes to Claude beside a tool's answer or the person's next message, where the work went on and the map stood still. */
const old = (x: Step) => `The Project map still shows "${x.name}" as ${x.state === 'you' ? 'waiting for the person. If they have settled it' : 'what runs now. If that is no longer true'}, move the map now: call mcp__project-map__show with the step that runs, or end the last one with state "done".`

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
  // the calls of Claude's that run now, by id; since when nothing runs; and, between two turns, the job the last one left running
  const running = new Map<string, { text: string; since: number }>()
  let free = 0, behind = ''
  // the clock at the last look, so that a call of Claude's never waits for the map; the work since the map moved; the line as drawn
  let tick = 0, worked = 0, drawn = ''
  // whether the person has written since the map moved
  let hasAnswer = false
  const lineNow = (): Live => {
    const call = [...running.values()].pop()
    if (isAsked) return { text: 'Waits for your answer', since: 0, state: 'you' }
    if (behind) return { text: `In the background: ${behind}`, since: free, state: 'now' }
    // a window in front may be a question of the engine's own: a call that seems to run may wait behind it
    if (isWaiting) return { text: isCovered ? 'A window is open, your turn' : 'Claude has stopped, your turn', since: 0, state: 'you' }
    return call ? { ...call, state: 'now' } : { text: 'Thinking', since: free, state: 'now' }
  }
  const SCRIPT = 180_000
  /** Whether it is the person's turn: not while Claude works, nor while a job it left behind runs for the step under way. */
  const isStill = (b: Board | null) => isAsked || (isWaiting && !(behind && b && stands(b)?.state === 'now'))
  /** The clock stands still in the person's turn, except while a script moves the map. A map it does not change is the same one, and not saved again. */
  const timed = (b: Board, now: number) => (!isStill(b) ? resume(b, now) : now - movedAt > SCRIPT ? pause(b, now) : b)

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
        if (isFirst) isWaiting = info.state?.status !== 'busy'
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

      if (isNewChat) { running.clear(); behind = ''; worked = 0; hasAnswer = false }
      const was = await read($, board), b = was && timed(was, now)
      if (b !== was) seen = last = await keep($, path, id, b)
      if (!isNewChat && !isStill(b)) worked += now - tick
      tick = now
      const seenNow = b && stands(b) ? lineNow() : null
      if (JSON.stringify(seenNow) !== drawn) { drawn = JSON.stringify(seenNow); await update($, live, () => seenNow) }
      const m = Math.floor(now / 60_000)
      if (m !== (await read($, minute))) await update($, minute, () => m)

      // while the panel is out of sight (a narrow window, or another tab in front) one line under the prompt stands in for it
      const pane = await paneOf($), isWanted = !isNewChat && !(await read($, closed))
      const line = isWanted && b && !pane?.isShown ? shortLine(b) || undefined : undefined
      if (line !== said) { said = line; $.ui.status(line) }
      // an empty map is not worth a line that stays: it is said once
      if (e.isInteractive && isWanted && !b && pane && !pane.isPlaced && !isTold) { isTold = true; $.ui.toast('Project Map is on. Type /map to see it.', { timeoutMs: 8000 }) }
    })
    await look()
    $.clock.every(2000, async () => {
      if (isLooking) return
      isLooking = true
      await look().finally(() => { isLooking = false })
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
    // a slash command, or a text of the engine's own, is not that message
    if (e.command || e.isMeta) return next(e)
    const b = await read($, board), at = b && stands(b), isClosed = await read($, closed), isPerson = isPersons(e.origin)
    const isWanted = isPerson && (await read($, hint)) === 'talk' && !b && !isClosed && (await $.session.surfaces()).length > 0
    // their words may settle the step that waited for them; what ran before may be over, also when a job in the background says so
    const isOld = Boolean(at) && !isClosed && (at!.state === 'you' ? isPerson : worked > 60_000)
    if (isPerson) hasAnswer = true
    if (isOld) worked = 0
    const note = isWanted ? NOTE : isOld ? old(at!) : ''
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
    behind = ''
    if (e.tool === SHOW) return next(e)
    running.set(e.tool_use_id, { text: doing(e.tool, (e as { description?: unknown }).description), since: tick })
    const ran = await next(e).finally(() => {
      running.delete(e.tool_use_id)
      if (!running.size) free = tick
    })
    if (worked < QUIET || ran.deny !== undefined || ran.isError) return ran
    const b = await read($, board), at = b && stands(b)
    if (!at || (await read($, closed))) return ran
    worked = 0
    return { ...ran, context: [...(ran.context ?? []), old(at)] }
  })

  // the turn is over, but what Claude left running in the background is still work, until the next turn says otherwise
  on('classic.Stop', async ($, e, next) => {
    behind = e.background_tasks?.filter(t => !isEndless(t.command)).map(t => doing('', t.description)).pop() ?? ''
    return next(e)
  })
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) { behind = ''; free = tick }
    return next(e)
  })

  on('tool.run', { tool: SHOW }, async ($, e) => {
    // a chat that was just cleared or reopened: its own map first
    if ((await $.session.id()) !== chat) await look()
    return alone(async () => {
      // whoever moves the map is at work
      isWaiting = false
      const now = await $.clock.now()
      const held = await read($, board), prev = held && resume(held, now)
      let b: Board | null
      if (!e.stages) {
        if (!e.step) return { result: 'Send stages to start a map, or step to move one.' }
        if (!prev) return { result: 'There is no map yet: send title and stages first.' }
        b = move(prev, String(e.step), (e.state ?? 'now') as State, String(e.note ?? ''), e.minutes as number | undefined, hasAnswer)
        if (!b) return { result: `No step has that name. The steps: ${prev.stages.flatMap(s => (s.steps.length ? s.steps : [s]).map(x => x.name)).join(' | ')}` }
      } else b = toBoard({ ...e, title: e.title || prev?.title })
      const next: Board | null = b && { ...carry(isFresh(prev, b) ? null : prev, b, now), rest: 0, call: e.tool_use_id }
      // a plain step keeps the clock it had; a new plan, new minutes or a finished stage sets it
      if (next) next.until = prev?.until && !e.stages && !e.minutes && minutesLeft(next) === minutesLeft(prev) ? prev.until : minutesLeft(next) ? now + minutesLeft(next) * 60_000 : 0
      seen = last = await keep($, path, chat ?? '', next)
      worked = 0
      hasAnswer = false
      if (!next) return { result: 'The map is empty again.' }
      const open = e.stages ? [] : leftOpen(next, String(e.step))
      // closed by the person, it stays closed for that work: other work opens it again
      if (e.stages && isNewWork(prev, next)) await update($, closed, () => false)
      if (!(await read($, closed)) && !(await paneOf($))) void $.ui.open(PANE)
      if (open.length) return { result: `Moved. These come before it and are not ticked: ${open.join(' | ')}. End each one that is finished with state "done".` }
      return { result: !e.stages ? 'Moved.' : path ? `The map is up. Its file: ${path}` : 'The map is up.' }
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
    const line = await read($, live)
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
    const rows = rowsOf(b, isOpen, now, line)
    const flow = b.flow ?? [], arch = b.arch ?? [], stack = b.stack ?? []
    const partW = Math.min(18, Math.max(0, ...stack.map(p => p.part.length))) + 2

    const row = (r: (typeof rows)[number]) => {
      const isDone = r.state === 'done'
      // one line whatever it says, so that the list below it never jumps
      if (r.isLive) return (
        <Box flexDirection="row">
          <Box width={7} flexShrink={0}><Text> </Text></Box>
          <Box flexShrink={1}><Text color={COLOR[r.state]} wrap="truncate">{r.note}</Text></Box>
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
