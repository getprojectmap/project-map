import { expect, mock, test } from 'claude-code/testing'

import { carry, cells, headline, move, parse, pause, resume, rowsOf, span } from './board'
import { register } from './register'

const MIN = 60_000, NOW = 1000 * MIN
const DATA = { title: 'Booking app', stages: [
  { name: 'Website', steps: [{ name: 'Design', state: 'done' }, { name: 'Put online', state: 'done' }] },
  { name: 'Film 9', minutes: 12, note: '8 of 27 seconds', steps: [{ name: 'Sound', state: 'done' }, { name: 'Draw the frames', state: 'now' }, { name: 'Check it', state: 'next' }] },
  { name: 'Report', state: 'next', minutes: 5 }, { name: 'Go online', state: 'you', note: 'say yes to publish' }] }
const MAP = { ...DATA, goal: 'A film for the website',
  flow: [{ name: 'Plan', state: 'done' }, { name: 'Build', state: 'now' }, { name: 'Release', state: 'next' }],
  architecture: 'Hotkey ──► Mic\n             │\n             ▼\n           Paste',
  stack: [{ part: 'Desktop app', tech: 'Rust' }] }
const PANE = (surface = 'terminal') => ({
  plugin: 'project-map', component: 'Pane', requestId: 'project-map', surface,
  props: { title: 'Project map', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
}) as any

const at = (p: string) => p.replace(/\\/g, '/')
/** Stands for the engine: files, the clock, and one pane that a window seats only when it is wide enough. */
const start = async ($: any, on: any, { file = '', isWide = true, isLeft = false } = {}) => {
  const w = { files: { 'C:/chat/board.json': file } as Record<string, string>, opens: [] as any[], isOpen: isLeft, isBehind: false, status: undefined as string | undefined, clock: mock.clock(on, { now: NOW }) }
  on('session.info', () => ({ value: { scratchpadDir: 'C:\\chat' } }))
  on('fs.read', (_: any, e: any) => ({ value: w.files[at(e.path)] ?? '' }))
  on('fs.write', (_: any, e: any) => { w.files[at(e.path)] = e.text; return { value: undefined } })
  on('tool.register', () => ({ value: { tool: 'mcp__project-map__show' } }))
  on('command.register', () => ({ value: { command: 'map' } }))
  on('ui.open', (_: any, e: any) => { w.opens.push(e); w.isOpen = true; return { value: isWide ? { isPlaced: true } : { isPlaced: false, reason: 'narrow' } } })
  on('ui.close', () => { w.isOpen = false; return { value: undefined } })
  on('ui.panes', () => ({ value: w.isOpen ? [{ id: 'project-map', title: 'Project map', isShown: isWide && !w.isBehind, isFocused: false, isPlaced: isWide }] : [] }))
  on('ui.status', (_: any, e: any) => { w.status = e.text; return { value: undefined } })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  return w
}
const show = ($: any, data: any) => $.tool.run({ tool: 'mcp__project-map__show', tool_use_id: 't', ...data })
const has = async (ui: any, re: RegExp) => Boolean(await ui.find({ type: 'Text', text: re }))

test('the list: what runs is open, each stage says one plain thing at its right', async () => {
  const b = { ...parse(JSON.stringify(DATA))!, until: NOW + 17 * MIN }
  expect(rowsOf(b, {}, NOW).map(r => [r.isStep ? '-' : r.state, r.name, r.side || r.note].join('|'))).toEqual([
    'done|Website|', 'now|Film 9|12 min left', '-|Sound|', '-|Draw the frames|8 of 27 seconds', '-|Check it|', 'next|Report|about 5 min', 'you|Go online|your turn', '-||say yes to publish'])
  expect(headline(b, NOW).text).toBe('1 of 4 done · about 17 min left')
  // the clock runs down, and says so when the guess was too short
  expect(rowsOf(b, {}, NOW + 4 * MIN)[1]!.side).toBe('8 min left')
  expect(headline(b, NOW + 20 * MIN).text).toBe('1 of 4 done · taking longer than planned')
})

test('the line under the bar: your turn, and all done with the time it took', async () => {
  const b = parse(JSON.stringify({ title: 'x', stages: [{ name: 'A', state: 'done' }, { name: 'B', state: 'you' }] }))!
  expect(headline(b, NOW).text).toBe('1 of 2 done · your turn')
  const c1 = carry(null, parse(JSON.stringify({ title: 'x', stages: [{ name: 'A', state: 'now' }] }))!, NOW)
  const c2 = carry(c1, parse(JSON.stringify({ title: 'x', stages: [{ name: 'A', state: 'done' }] }))!, NOW + 12 * MIN)
  expect(headline(c2, NOW + 30 * MIN)).toEqual({ part: 1, text: 'All done · took 12 min' })
  expect(rowsOf(c2, {}, NOW + 30 * MIN)[0]!.side).toBe('took 12 min')
})

test('a plan with stages alone opens the panel, see-through, once', async ($, on) => {
  const w = await start($, on)
  expect(w.opens.length).toBe(0)
  await show($, DATA)
  await show($, DATA)
  expect(w.opens.length).toBe(1)
  expect(w.opens[0].backgroundColor).toBe('transparent')
  expect(parse(w.files['C:/chat/board.json']!)!.stages.length).toBe(4)
  await show($, { title: 'x', stages: [] })
  expect(w.isOpen).toBe(false)
})

test('work under way before a restart is shown again, finished work is not', async ($, on) => {
  const w = await start($, on, { file: JSON.stringify(DATA) })
  expect(w.opens.length).toBe(1)
  expect(w.opens[0].backgroundColor).toBe('transparent')
})

test('finished work does not open the panel by itself', async ($, on) => {
  const w = await start($, on, { file: JSON.stringify({ title: 'x', stages: [{ name: 'A', state: 'done' }] }) })
  expect(w.opens.length).toBe(0)
})

test('/map closes the panel, it stays closed while work goes on, and /map brings it back', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  await $.command.run({ command: 'map', args: '' } as any)
  expect(w.isOpen).toBe(false)
  await show($, DATA)
  await w.clock.advance(4000)
  expect(w.isOpen).toBe(false)
  expect(w.status).toBe(undefined)
  await $.command.run({ command: 'map', args: '' } as any)
  expect(w.isOpen).toBe(true)
  expect(w.opens.every(o => o.backgroundColor === 'transparent')).toBe(true)
})

test('the close mark counts as "keep it closed"; the panel closing for other reasons does not', async () => {
  // the test kit cannot press the engine's own close mark, so the hook is run by hand
  let onClose: any
  register(((name: string, ...rest: any[]) => { if (name === 'ui.close') onClose = rest[rest.length - 1] }) as any, {} as any)
  for (const [id, kind, wrote] of [['project-map', 'person', true], ['project-map', 'plugin', false], ['filetree', 'person', false]] as const) {
    const calls: string[] = []
    const $ = { state: new Proxy({}, { get: (_t, verb) => async (a: any) => { calls.push(`${String(verb)} ${JSON.stringify(a)}`); return { value: false, version: 1, isSet: true } } }) }
    await onClose($, { id, origin: { kind } }, async () => undefined).catch(() => {})
    expect([id, kind, calls.some(c => c.includes('closed'))]).toEqual([id, kind, wrote])
  }
})

test('a script that edits the file moves the list and the clock', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  const file = JSON.parse(w.files['C:/chat/board.json']!)
  file.stages[1].min = 30
  file.stages[1].steps[1].note = '20 of 27 seconds'
  w.files['C:/chat/board.json'] = JSON.stringify(file)
  await w.clock.advance(2000)
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /20 of 27 seconds/)).toBe(true)
  expect(await has(ui, /1 of 4 done · about 35 min left/)).toBe(true)
  await ui.unmount()
})

test('a click folds and opens a stage and a part; the parts stay when a later call leaves them out', async ($, on) => {
  await start($, on)
  await show($, MAP)
  await show($, DATA)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile']) {
    const ui = await $.ui.mount(PANE(surface))
    for (const re of [/A film for the website/, /1 of 4 done/, /Draw the frames/, /Build/, /Hotkey ──► Mic/, /Rust/, /say yes to publish/]) expect(await has(ui, re)).toBe(true)
    await ui.unmount()
  }
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /^Design/)).toBe(false)
  await ui.press({ key: 'stage:Website' })
  expect(await has(ui, /^Design/)).toBe(true)
  await ui.press({ key: 'stage:Film 9' })
  expect(await has(ui, /Draw the frames/)).toBe(false)
  await ui.press({ key: 'part:arch' })
  expect(await has(ui, /Hotkey/)).toBe(false)
  await ui.unmount()
})

test('a window too narrow for the panel gets one line under the prompt, a wide one does not', async ($, on) => {
  const w = await start($, on, { isWide: false })
  await show($, DATA)
  await w.clock.advance(2000)
  expect(w.status).toBe('Film 9 (1 of 4 done) · /map to see it')
  await show($, { title: 'x', stages: [] })
  await w.clock.advance(2000)
  expect(w.status).toBe(undefined)
})

test('in a wide window nothing is said under the prompt', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  await w.clock.advance(4000)
  expect(w.status).toBe(undefined)
})

test('with another tab in front, the line stands in for the panel until it is back', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  w.isBehind = true
  await w.clock.advance(2000)
  expect(w.status).toBe('Film 9 (1 of 4 done) · /map to see it')
  w.isBehind = false
  await w.clock.advance(2000)
  expect(w.status).toBe(undefined)
})

test('a panel left open by the old version is opened anew, see-through, even when its work is finished', async ($, on) => {
  const w = await start($, on, { isLeft: true, file: JSON.stringify({ title: 'x', stages: [{ name: 'A', state: 'done' }] }) })
  expect(w.opens.map(o => [o.title, o.backgroundColor])).toEqual([['Project map', 'transparent']])
})

test('with Files in front, /map brings the map forward instead of closing it', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  w.isBehind = true
  await $.command.run({ command: 'map', args: '' } as any)
  expect(w.isOpen).toBe(true)
  // without `focus` the engine only renames an open panel and leaves it behind the other tab
  expect(w.opens.at(-1)).toMatchObject({ id: 'project-map', focus: true, backgroundColor: 'transparent' })
})


test('the clock stands still while Claude waits for the person', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  await w.clock.advance(4 * MIN)
  await ($ as any).session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await w.clock.advance(6 * MIN)
  let ui = await $.ui.mount(PANE())
  expect(await has(ui, /1 of 4 done · waiting for you/)).toBe(true)
  expect(await has(ui, /^8 min left/)).toBe(true)
  await ui.unmount()
  await ($ as any).session.state({ status: 'busy' })
  ui = await $.ui.mount(PANE())
  expect(await has(ui, /1 of 4 done · about 13 min left/)).toBe(true)
  await ui.unmount()
})

test('a stage took the time it was worked on, not the time spent waiting', async () => {
  const plan = (state: string) => parse(JSON.stringify({ title: 'x', stages: [{ name: 'A', state }] }))!
  const a = carry(null, plan('now'), NOW)
  const back = resume(pause(a, NOW + 5 * MIN), NOW + 65 * MIN)
  const end = carry(back, plan('done'), NOW + 70 * MIN)
  expect(headline(end, NOW + 70 * MIN).text).toBe('All done · took 10 min')
})

test('one step moves without the plan: the one before it is ticked, a whole stage follows its steps', async ($, on) => {
  await start($, on)
  await show($, MAP)
  expect(await show($, { step: 'check it', note: 'on a phone' })).toMatchObject({ result: 'Moved.' })
  let ui = await $.ui.mount(PANE())
  for (const re of [/on a phone/, /Hotkey ──► Mic/, /A film for the website/]) expect(await has(ui, re)).toBe(true)
  await ui.unmount()
  await show($, { step: 'Check it', state: 'done' })
  ui = await $.ui.mount(PANE())
  expect(await has(ui, /2 of 4 done/)).toBe(true)
  await ui.unmount()
  await show($, { step: 'Report', state: 'done' })
  ui = await $.ui.mount(PANE())
  expect(await has(ui, /3 of 4 done · your turn/)).toBe(true)
  await ui.unmount()
})

test('a step nobody planned, or a move with no map, says what to do and changes nothing', async ($, on) => {
  const w = await start($, on)
  expect((await show($, { step: 'Check it' }) as any).result).toMatch(/no map yet/)
  await show($, DATA)
  const was = w.files['C:/chat/board.json']
  expect((await show($, { step: 'Paint it' }) as any).result).toMatch(/Design \| Put online \| Sound/)
  expect(w.files['C:/chat/board.json']).toBe(was)
})

test('moving to a step of the next stage ends the one before', async () => {
  const b = move(parse(JSON.stringify({ title: 'x', stages: [{ name: 'A', steps: [{ name: 'a1', state: 'done' }, { name: 'a2', state: 'now' }] }, { name: 'B', minutes: 9, steps: [{ name: 'b1', state: 'next' }, { name: 'b2', state: 'next' }] }] }))!, 'b1', 'now', '', 4)!
  expect(b.stages.map(s => [s.state, s.min, ...s.steps.map(x => x.state)])).toEqual([['done', 0, 'done', 'done'], ['now', 4, 'now', 'next']])
})

test('while a script still moves the map, waiting does not stop the clock', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  const file = JSON.parse(w.files['C:/chat/board.json']!)
  file.stages[1].steps[1].note = '9 of 27 seconds'
  w.files['C:/chat/board.json'] = JSON.stringify(file)
  await w.clock.advance(2000)
  await ($ as any).session.state({ status: 'idle' })
  await w.clock.advance(2 * MIN)
  let ui = await $.ui.mount(PANE())
  expect(await has(ui, /1 of 4 done · about 15 min left/)).toBe(true)
  await ui.unmount()
  await w.clock.advance(3 * MIN)
  ui = await $.ui.mount(PANE())
  expect(await has(ui, /waiting for you/)).toBe(true)
  await ui.unmount()
})

test('long times are said in hours', async () => {
  expect([span(40), span(90), span(120)]).toEqual(['40 min', '1 h 30 min', '2 h'])
})

/** Every string under an element, in order. */
const words = (n: any): string => (typeof n === 'string' ? n : Array.isArray(n) ? n.map(words).join('') : n?.children ? words(n.children) : '')

test('every stage is one line of the same width: marks under each other, times at the right edge', async ($, on) => {
  await start($, on)
  await show($, { title: 'x', stages: [
    { name: 'Plan', minutes: 4, steps: [{ name: 'Ask', state: 'now' }] },
    { name: 'A very long name that no road sign would ever carry', minutes: 9, steps: [{ name: 'Draw', state: 'next' }] },
    { name: 'Launch', minutes: 2 }] })
  const ui: any = await $.ui.mount(PANE())
  const lines: string[] = []
  for (const re of [/^■ Plan .*4 min left$/, /^□ A very long name.*… about 9 min$/, /^□ Launch .*about 2 min$/]) {
    const t: any = await ui.find({ type: 'Text', text: re })
    expect(Boolean(t)).toBe(true)
    lines.push(t.text ?? words(t))
  }
  expect(lines.map(cells)).toEqual([48, 48, 48])
  await ui.unmount()
})

test('the panel asks for the narrow width of a list, and wide letters count as two', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  expect(w.opens[0].columns).toBe(44)
  expect([cells('Plan'), cells('計画'), cells('🚀 Go')]).toEqual([4, 4, 5])
})

test('a script may write percent and minutes into the file, by the names the README gives', () => {
  const file = JSON.parse(JSON.stringify(parse(JSON.stringify({ title: 'Film', stages: [{ name: 'Draw', state: 'now', min: 9 }] }))))
  file.stages[0].percent = 40
  file.stages[0].minutes = 5
  expect(parse(JSON.stringify(file))!.stages[0]).toMatchObject({ pct: 40, min: 5 })
})
