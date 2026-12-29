import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Board, State } from '../types'
import { carry, cells, headline, MARK, minutesLeft, move, parse, pause, resume, rowsOf, shortLine, toBoard } from './board'

const board = atom({ plugin: 'project-map', key: 'tree' } as const, null)
const minute = atom({ plugin: 'project-map', key: 'minute' } as const, 0)
const open = atom({ plugin: 'project-map', key: 'open' } as const, {})
// closed by the person: it stays closed until they type /map
const closed = atom({ plugin: 'project-map', key: 'closed' } as const, false)

const ID = 'project-map'
// see-through: the panel stands on the chat's own background, not on a grey of its own
// 44 columns: a stage's name and its time stand close enough to be read as one line, and the chat keeps the rest
const PANE = { id: ID, title: 'Project map', backgroundColor: 'transparent', columns: 44 } as const
const WIDEST = 48
// Claude's own colours: orange for what runs, green for done, blue for what waits on you
const COLOR: Record<State, string | undefined> = { now: 'claude', done: 'success', you: 'permission', next: undefined }

const STEP = { type: 'object', required: ['name', 'state'], properties: { name: { type: 'string' }, state: { enum: ['done', 'now', 'next', 'you'] }, note: { type: 'string', description: 'A few plain words, such as "34 of 84"' } } }
const TOOL = {
  name: 'show',
  title: 'Project map',
  isDeferred: false,
  description: `Fills the Project map, the panel beside the chat (/map) where the person follows the work: what is being built, how far it is, each stage with its steps, and below that the life cycle, how it works and what it is built with.
Call it before you start any build, fix or plan with 2 or more steps, and each time a step starts or ends. Skip it for short answers.
Start: send title, goal and stages. Keep it as short as a road sign: stages are one word each, such as Plan, Design, Build, Test, Launch, and steps are 2 to 5 words, such as "Cancel a visit". 3 to 6 stages with 2 to 4 steps each, and honest minutes for every stage. Exactly one step is "now"; "you" is for what waits for the person's yes or action.
For anything with parts, such as an app, a website, a tool or a script with a page, also send flow, architecture and stack in that first call, so the person sees the whole project. Leave them out for a small fix or a one-off job.
Move on: send step alone, the name of the step that starts now; the one before it is ticked off. With state "done" it ends that step, with "you" it waits for the person. Send stages again only when the plan itself changes; what you leave out is kept.
Write so anyone walking past understands: plain everyday words, never command, file or test names. The map measures the time by itself and stops the clock while you wait for the person. An empty stages list takes it away.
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

/** Keeps the map, in its file and on screen; answers what the file now holds. */
async function keep($: EngineInterface, path: string, b: Board | null) {
  const raw = b ? JSON.stringify(b) : ''
  if (path) await $.fs.write(path, raw)
  await update($, board, () => b)
  return raw
}

export const register: Register = on => {
  let seen = '', path = '', isUp = false, said: string | undefined
  // what the session does, and when a script last moved the map: a render in the background is work too
  let isWaiting = false, movedAt = 0
  const SCRIPT = 180_000

  on('session.start', async ($, e, next) => {
    const dir = (await $.session.info()).scratchpadDir
    if (dir) path = `${dir.replace(/\\/g, '/')}/board.json`
    await $.tool.register(TOOL)
    await $.command.register({ name: 'map', description: 'Show or hide the project map' })
    const look = async () => {
      const now = await $.clock.now()
      const raw = path ? await $.fs.read(path).catch(() => '') : seen
      if (raw !== seen) {
        const from = parse(raw), prev = await read($, board)
        const b = from && resume(from, now)
        if (from && prev) movedAt = now
        // a file caught half written is read again on the next look
        if (b || raw === '') {
          seen = raw
          // a script that corrected the minutes moves the clock too
          const until = b && prev && minutesLeft(b) !== minutesLeft(prev) ? now + minutesLeft(b) * 60_000 : b?.until ?? 0
          await update($, board, () => b && { ...b, until })
        }
      }
      const held = await read($, board)
      if (held && isWaiting && !held.rest && now - movedAt > SCRIPT) seen = await keep($, path, pause(held, now))
      const m = Math.floor(now / 60_000)
      if (m !== (await read($, minute))) await update($, minute, () => m)

      // while the panel is out of sight (a narrow window, or another tab in front) one line under the prompt stands in for it
      const b = await read($, board)
      const isWanted = b !== null && isUp && !(await read($, closed))
      const isSeen = isWanted && (await $.ui.panes()).some(p => p.id === ID && p.isShown)
      const line = isWanted && !isSeen ? shortLine(b) || undefined : undefined
      if (line !== said) { said = line; $.ui.status(line) }
    }
    await look()
    const b = await read($, board)
    // a panel an earlier version left open is opened anew, to take this one's title and background;
    // work that was under way before a restart is shown again
    const isLeft = (await $.ui.panes()).some(p => p.id === ID)
    if (isLeft || (b?.stages.some(s => s.state !== 'done') && !(await read($, closed)))) { isUp = true; void $.ui.open(PANE) }
    $.clock.every(2000, look)
    return next(e)
  })

  // the clock runs while Claude works and stands still while it waits for the person
  on('session.state', async ($, e, next) => {
    isWaiting = e.status !== 'busy'
    const b = await read($, board), now = await $.clock.now()
    if (b && (isWaiting ? !b.rest && now - movedAt > SCRIPT : b.rest)) seen = await keep($, path, isWaiting ? pause(b, now) : resume(b, now))
    return next(e)
  })

  on('tool.run', { tool: 'mcp__project-map__show' }, async ($, e) => {
    const now = await $.clock.now()
    const held = await read($, board), prev = held && resume(held, now)
    let b: Board | null
    if (!e.stages) {
      if (!e.step) return { result: 'Send stages to start a map, or step to move one.' }
      if (!prev) return { result: 'There is no map yet: send title and stages first.' }
      b = move(prev, String(e.step), (e.state ?? 'now') as State, String(e.note ?? ''), e.minutes as number | undefined)
      if (!b) return { result: `No step has that name. The steps: ${prev.stages.flatMap(s => (s.steps.length ? s.steps : [s]).map(x => x.name)).join(' | ')}` }
    } else b = toBoard({ ...e, title: e.title || prev?.title })
    const next: Board | null = b && { ...carry(prev, b, now), rest: 0 }
    // a plain step keeps the clock it had; a new plan, new minutes or a finished stage sets it
    if (next) next.until = prev?.until && !e.stages && !e.minutes && minutesLeft(next) === minutesLeft(prev) ? prev.until : minutesLeft(next) ? now + minutesLeft(next) * 60_000 : 0
    seen = await keep($, path, next)
    if (!next) { isUp = false; void $.ui.close({ id: ID }); return { result: 'The map is gone.' } }
    if (!isUp && !(await read($, closed))) { isUp = true; void $.ui.open(PANE) }
    return { result: e.stages ? `The map is up. Its file: ${path}` : 'Moved.' }
  })

  // closed by the person, it stays closed until they type /map
  on('ui.close', async ($, e, next) => {
    if (e.id === ID && e.origin.kind === 'person') await update($, closed, () => true)
    return next(e)
  })

  on('command.run', { command: 'map' }, async $ => {
    const isShown = (await $.ui.panes()).some(p => p.id === ID && p.isShown)
    await update($, closed, () => isShown)
    isUp = !isShown
    if (isShown) { await $.ui.close({ id: ID }); return { text: 'Map closed. Type /map to bring it back.' } }
    // `focus` is what brings it in front of another tab, such as Files; a plain open of an open panel only renames it
    await $.ui.open({ ...PANE, focus: true })
    return { text: 'Map opened. Press Esc to go back to typing.' }
  })

  on('ui.render', { component: 'Pane', requestId: ID }, async ($, e) => {
    const { Box, Button, Progress, Text } = $.ui.resolve(e)
    const b = await read($, board)
    const now = (await read($, minute)) * 60_000
    const isOpen = await read($, open)
    const isText = e.surface === 'terminal'
    const room = Math.max(20, isText ? Math.min(WIDEST, e.props.bodyColumns - 2) : e.props.bodyColumns - 2)

    if (!b) return <Box paddingX={1}><Text dimColor wrap="wrap">Nothing on the map yet. Ask Claude to build, fix or plan something with a few steps, and it draws itself here.</Text></Box>

    const flip = (key: string, was: boolean) => () => update($, open, o => ({ ...o, [key]: !was }))
    const { part, text } = headline(b, now)
    const fill = Math.round(part * room)
    const rows = rowsOf(b, isOpen, now)
    const flow = b.flow ?? [], arch = b.arch ?? [], stack = b.stack ?? []
    const partW = Math.min(18, Math.max(0, ...stack.map(p => p.part.length))) + 2

    const row = (r: (typeof rows)[number]) => {
      const isDone = r.state === 'done'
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
            <Box flexShrink={1}><Text wrap="wrap"><Text>{p.tech}</Text>{p.note ? <Text dimColor>{`  ${p.note}`}</Text> : ''}</Text></Box>
          </Box>
        ))) : null}
      </Box>
    )
  })
}
