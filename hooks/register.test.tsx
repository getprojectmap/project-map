import { expect, mock, test } from 'claude-code/testing'

import { carry, cells, headline, isEndless, move, parse, pause, resume, rowsOf, span } from './board'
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
type Seed = { file?: string; isWide?: boolean; isLeft?: boolean; isTalk?: boolean; status?: string; hasFolder?: boolean; calls?: string[]; kept?: any; store?: Record<string, any>; isClosed?: boolean; now?: number }
/** Stands for the engine: files, the clock, the plugin's own store, and one pane that a window seats only when it is wide enough. */
const start = async ($: any, on: any, { file = '', isWide = true, isLeft = false, isTalk = false, status = 'idle', hasFolder = true, calls = [], kept, store = {}, isClosed = false, now = NOW }: Seed = {}) => {
  const w = { files: { 'C:/chat/board.json': file } as Record<string, string>, opens: [] as any[], notes: [] as string[], toasts: [] as string[], gate: undefined as Promise<void> | undefined, store: store as Record<string, any>, lasts: [] as any[], id: 'chat-1', isTalk, put: { ...(kept ? { tree: kept } : {}), ...(isClosed ? { closed: true } : {}) } as Record<string, any>, isOpen: isLeft, isBehind: false, status: undefined as string | undefined, clock: mock.clock(on, { now }) }
  on('session.info', () => ({ value: { scratchpadDir: hasFolder ? 'C:\\chat' : undefined, state: { status } } }))
  on('session.id', () => ({ value: w.id }))
  on('session.messages', () => ({ value: [{ role: 'user', text: 'hi' }, ...(w.isTalk ? [{ role: 'assistant', text: 'hello', toolUses: calls.map(id => ({ tool_use_id: id, tool: 'mcp__project-map__show', input: {} })) }] : [])] }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('prompt.submit', (_: any, e: any) => { w.notes.push((e.context ?? []).join('\n')); return { text: e.text } })
  on('store.get', (_: any, e: any) => ({ value: w.store[e.key] }))
  on('store.set', (_: any, e: any) => { w.store[e.key] = e.value; return { value: undefined } })
  on('store.delete', (_: any, e: any) => { delete w.store[e.key]; return { value: undefined } })
  on('store.keys', () => ({ value: Object.keys(w.store) }))
  // `put` is what the engine brings back by itself: a reopened chat's values, or none after a /clear
  on('state.get', async (_: any, e: any, next: any) => {
    if (e.key in w.put) return { value: { value: w.put[e.key], version: 1 } }
    const gate = e.key === 'tree' ? w.gate : undefined
    if (!gate) return next(e)
    // one read that is answered late, with what stood there when it was asked
    w.gate = undefined
    const was = await next(e)
    await gate
    return was
  })
  on('state.set', (_: any, e: any, next: any) => {
    if (e.key === 'tree') w.lasts.push(e.lasts)
    if (!(e.key in w.put)) return next(e)
    delete w.put[e.key]
    const { ifVersion: _v, ...rest } = e
    return next(rest)
  })
  on('fs.read', (_: any, e: any) => ({ value: w.files[at(e.path)] ?? '' }))
  on('fs.write', (_: any, e: any) => { w.files[at(e.path)] = e.text; return { value: undefined } })
  on('tool.register', () => ({ value: { tool: 'mcp__project-map__show' } }))
  on('command.register', () => ({ value: { command: 'map' } }))
  on('ui.open', (_: any, e: any) => { w.opens.push(e); w.isOpen = true; return { value: isWide ? { isPlaced: true } : { isPlaced: false, reason: 'narrow' } } })
  on('ui.close', () => { w.isOpen = false; return { value: undefined } })
  on('ui.panes', () => ({ value: w.isOpen ? [{ id: 'project-map', title: 'Project map', isShown: isWide && !w.isBehind, isFocused: false, isPlaced: isWide }] : [] }))
  on('ui.toast', (_: any, e: any) => { w.toasts.push(e.text); return { value: undefined } })
  on('ui.status', (_: any, e: any) => { w.status = e.text; return { value: undefined } })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.end', (_: any, e: any) => ({ sessionId: e.sessionId }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  return w
}
const show = ($: any, data: any) => $.tool.run({ tool: 'mcp__project-map__show', tool_use_id: 't', ...data })
const plan = (step: string, more = {}) => ({ ...parse(JSON.stringify({ title: 'Booking app', stages: [{ name: 'Build', minutes: 10, steps: ['Form', 'Pay', 'Mail'].map((name, i, all) => ({ name, state: i < all.indexOf(step) ? 'done' : name === step ? 'now' : 'next' })) }] }))!, ...more })
const running = (b: any) => b?.stages.flatMap((s: any) => s.steps).find((x: any) => x.state === 'now')?.name
const say = ($: any, text: string) => $.prompt.submit({ text })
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
  await show($, DATA)
  await show($, DATA)
  expect(w.opens.length).toBe(1)
  expect(w.opens[0].backgroundColor).toBe('transparent')
  expect(parse(w.files['C:/chat/board.json']!)!.stages.length).toBe(4)
})

test('an empty list clears the map, and the panel stays with the way to start', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  await show($, { title: 'x', stages: [] })
  expect(w.isOpen).toBe(true)
  expect(w.files['C:/chat/board.json']).toBe('')
  expect(w.store['chat:chat-1']).toBe(undefined)
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /Nothing planned yet/)).toBe(true)
  await ui.unmount()
})

test('work under way before a restart is shown again', async ($, on) => {
  const w = await start($, on, { file: JSON.stringify(DATA) })
  expect(w.opens.length).toBe(1)
  expect(w.opens[0].backgroundColor).toBe('transparent')
})

test('every chat has the panel from the start, before anything is planned', async ($, on) => {
  const w = await start($, on)
  expect(w.isOpen).toBe(true)
  expect(w.opens.length).toBe(1)
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /Nothing planned yet/)).toBe(true)
  // it is for whatever the person wants to do, not for an example of ours
  expect(await has(ui, /in your own words/)).toBe(true)
  await ui.unmount()
  // a chat that began with the map needs no note: Claude knows the tool from the start
  await say($, 'What is a cookie?')
  w.isTalk = true
  await w.clock.advance(4000)
  await say($, 'Build a shop')
  expect(w.notes).toEqual(['', ''])
})

test('put into a chat that is under way, the panel opens and the next message fills it, whatever it says', async ($, on) => {
  const w = await start($, on, { isTalk: true })
  expect(w.isOpen).toBe(true)
  let ui = await $.ui.mount(PANE())
  expect(await has(ui, /Just carry on/)).toBe(true)
  await ui.unmount()
  await say($, 'ok go on')
  expect(w.notes[0]).toMatch(/mcp__project-map__show/)
  // once, and no more: after that Claude knows
  await say($, 'thanks')
  expect(w.notes[1]).toBe('')
  ui = await $.ui.mount(PANE())
  expect(await has(ui, /Nothing planned yet/)).toBe(true)
  await ui.unmount()
})

test('Claude is told nothing where the map is there already, or where the person closed it', async ($, on) => {
  const w = await start($, on, { isTalk: true })
  await $.command.run({ command: 'map', args: '' } as any)
  await say($, 'go on')
  expect(w.notes).toEqual([''])
})

test('a chat reopened with its map gets no note', async ($, on) => {
  const w = await start($, on, { isTalk: true, kept: plan('Pay', { at: NOW }) })
  await say($, 'go on')
  expect(w.notes).toEqual([''])
})

test('sent to the background while Claude works, the chat has another id: its map comes along by its last call', async ($, on) => {
  const w = await start($, on, { isTalk: true, status: 'busy', hasFolder: false, calls: ['call-1', 'call-2'], kept: plan('Form', { at: NOW - 60_000, rest: NOW - 60_000 }), store: {
    'chat:old-id': plan('Pay', { at: NOW - 10_000, rest: NOW - 10_000, until: NOW + 5 * MIN, call: 'call-2' }),
    'chat:stranger': plan('Mail', { at: NOW, call: 'call-9' }) } })
  expect(running(w.store['chat:chat-1'])).toBe('Pay')
  const ui = await $.ui.mount(PANE())
  // Claude is at work there: the clock runs
  expect(await has(ui, /about 5 min left/)).toBe(true)
  expect(await has(ui, /waiting for you/)).toBe(false)
  await ui.unmount()
})

test('the same in the very first turn, when the conversation has kept nothing yet', async ($, on) => {
  const w = await start($, on, { isTalk: true, status: 'busy', hasFolder: false, calls: ['call-1'], store: { 'chat:old-id': plan('Form', { at: NOW - 10_000, call: 'call-1' }) } })
  expect(running(w.store['chat:chat-1'])).toBe('Form')
})

test('after a crash Claude goes on by itself: the hours in between are not counted as work', async ($, on) => {
  await start($, on, { isTalk: true, status: 'busy', hasFolder: false, calls: ['call-1'], store: { 'chat:chat-1': plan('Pay', { at: NOW - 600 * MIN, until: NOW - 595 * MIN, call: 'call-1' }) } })
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /about 5 min left/)).toBe(true)
  await ui.unmount()
})

test('each copy of the map knows the call that last moved it', async ($, on) => {
  const w = await start($, on)
  await show($, { ...plan('Form'), tool_use_id: 'call-1' })
  await show($, { step: 'Pay', tool_use_id: 'call-2' })
  expect(w.store['chat:chat-1'].call).toBe('call-2')
  await w.clock.advance(4000)
  expect(w.store['chat:chat-1'].call).toBe('call-2')
})

test('closed while it is empty, it stays away from new chats until there is work, or /map', async ($, on) => {
  const w = await start($, on)
  await $.command.run({ command: 'map', args: '' } as any)
  expect(w.isOpen).toBe(false)
  const go = async (id: string) => {
    await ($ as any).session.end({ reason: 'clear', sessionId: w.id, resume: { id: w.id } })
    w.id = id
    await w.clock.advance(4000)
  }
  await go('chat-2')
  expect(w.isOpen).toBe(false)
  expect(w.status).toBe(undefined)
  await show($, DATA)
  expect(w.isOpen).toBe(true)
  w.put.tree = null
  await $.command.run({ command: 'map', args: '' } as any)
  await $.command.run({ command: 'map', args: '' } as any)
  expect(w.isOpen).toBe(true)
  await go('chat-3')
  expect(w.isOpen).toBe(true)
})

test('a chat with work on its map opens it even for a person who wants no empty panel', async ($, on) => {
  const w = await start($, on, { isTalk: true, kept: plan('Pay', { at: NOW }), store: { quiet: true } })
  expect(w.isOpen).toBe(true)
})

test('a chat reopened with another temporary folder comes back where it stopped', async ($, on) => {
  const w = await start($, on, { isTalk: true, kept: plan('Pay', { at: NOW - 60 * MIN, until: NOW - 55 * MIN }) })
  expect(w.isOpen).toBe(true)
  // a script finds it in the new folder too
  expect(running(parse(w.files['C:/chat/board.json']!))).toBe('Pay')
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /Booking app/)).toBe(true)
  // the hour the chat was closed is not counted
  expect(await has(ui, /0 of 1 done · waiting for you/)).toBe(true)
  expect(await has(ui, /5 min left/)).toBe(true)
  await ui.unmount()
})

test('after a crash the newest copy wins: the store has the steps the conversation had not saved', async ($, on) => {
  const w = await start($, on, { isTalk: true, hasFolder: false, kept: plan('Form', { at: NOW - 60 * MIN }), store: { 'chat:chat-1': plan('Mail', { at: NOW - 20 * MIN }), 'chat:other': plan('Pay', { at: NOW }) } })
  expect(running(w.store['chat:chat-1'])).toBe('Mail')
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /^Mail/)).toBe(true)
  await ui.unmount()
  // and back in the conversation, for the next time
  expect(w.lasts.at(-1)).toBe('transcript')
})

test('every step is kept three times: with the conversation, in the store, in the file', async ($, on) => {
  const w = await start($, on)
  await show($, plan('Form'))
  await show($, { step: 'Pay' })
  expect(running(w.store['chat:chat-1'])).toBe('Pay')
  expect(running(parse(w.files['C:/chat/board.json']!))).toBe('Pay')
  expect(w.lasts.length > 0 && w.lasts.every(l => l === 'transcript')).toBe(true)
})

const pass = () => new Promise(ok => (globalThis as any).setTimeout(ok, 60))

test('a step that moves while the panel looks at itself is not put back', async ($, on) => {
  const w = await start($, on, { hasFolder: false })
  await show($, plan('Form'))
  let free = () => {}
  w.gate = new Promise<void>(ok => { free = ok })
  const look = w.clock.advance(2000)
  await pass()
  const step = show($, { step: 'Pay' })
  await pass()
  free()
  await step
  await look
  await w.clock.advance(4000)
  expect(running(w.store['chat:chat-1'])).toBe('Pay')
})

test('where a chat has no temporary folder, Claude is not told of a file', async ($, on) => {
  await start($, on, { hasFolder: false })
  expect(((await show($, DATA)) as any).result).toBe('The map is up.')
})

test('a file another chat left in the same folder is not taken for this one', async ($, on) => {
  const w = await start($, on, { file: JSON.stringify({ ...DATA, chat: 'chat-0' }) })
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /Nothing planned yet/)).toBe(true)
  await ui.unmount()
  expect(w.files['C:/chat/board.json']).toBe('')
})

test('a cleared chat starts with an empty map, and a panel closed in the old one is back', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  await $.command.run({ command: 'map', args: '' } as any)
  expect(w.isOpen).toBe(false)
  await ($ as any).session.end({ reason: 'clear', sessionId: 'chat-1', resume: { id: 'chat-1' } })
  w.put.tree = null
  w.id = 'chat-2'
  await w.clock.advance(4000)
  expect(w.isOpen).toBe(true)
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /Nothing planned yet/)).toBe(true)
  await ui.unmount()
  // the old chat keeps its own copy, for when it is reopened
  expect(w.store['chat:chat-1'].title).toBe('Booking app')
})

test('a temporary folder that was cleaned up does not take the map with it', async ($, on) => {
  const w = await start($, on)
  await show($, DATA)
  delete w.files['C:/chat/board.json']
  await w.clock.advance(4000)
  expect(parse(w.files['C:/chat/board.json']!)?.title).toBe('Booking app')
})

test('closed by the person it stays closed for that work, and opens again when new work starts', async ($, on) => {
  const w = await start($, on)
  await show($, plan('Form'))
  await $.command.run({ command: 'map', args: '' } as any)
  await show($, plan('Pay'))
  await show($, { step: 'Mail' })
  expect(w.isOpen).toBe(false)
  await show($, { title: 'Price list', stages: [{ name: 'Write', state: 'now' }] })
  expect(w.isOpen).toBe(true)
})

test('new work after finished work opens it too, and starts its own clock', async ($, on) => {
  const w = await start($, on)
  const work = (title: string, state: string) => ({ title, stages: [{ name: 'Build', state }] })
  await show($, work('Booking app', 'now'))
  await show($, work('Booking app', 'done'))
  await $.command.run({ command: 'map', args: '' } as any)
  await w.clock.advance(30 * MIN)
  await show($, work('Price list', 'now'))
  expect(w.isOpen).toBe(true)
  await w.clock.advance(2 * MIN)
  await show($, work('Price list', 'done'))
  const ui = await $.ui.mount(PANE())
  expect(await has(ui, /All done · took 2 min/)).toBe(true)
  await ui.unmount()
})

test('a reload in the middle of a chat respects a panel the person closed', async ($, on) => {
  const w = await start($, on, { isTalk: true, kept: plan('Form', { at: NOW }), isClosed: true })
  await w.clock.advance(4000)
  expect(w.isOpen).toBe(false)
})

test('a panel that went away by itself is back with the next step', async ($, on) => {
  const w = await start($, on)
  await show($, plan('Form'))
  w.isOpen = false
  await show($, { step: 'Pay' })
  expect(w.isOpen).toBe(true)
})

test('copies of chats nobody opened for a month are thrown away', async ($, on) => {
  const day = 24 * 60 * MIN, now = 100 * day
  const w = await start($, on, { now, store: { 'chat:old': plan('Form', { at: now - 40 * day }), 'chat:new': plan('Form', { at: now - 2 * day }), quiet: true } })
  await w.clock.advance(2000)
  expect(Object.keys(w.store).sort()).toEqual(['chat:new', 'quiet'])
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

test('an empty map in a narrow window is said once in each chat, and goes away', async ($, on) => {
  const w = await start($, on, { isWide: false })
  await w.clock.advance(10_000)
  expect(w.toasts).toEqual(['Project Map is on. Type /map to see it.'])
  expect(w.status).toBe(undefined)
  w.id = 'chat-2'
  await w.clock.advance(10_000)
  expect(w.toasts.length).toBe(2)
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

const YES = { title: 'Voice app', stages: [
  { name: 'Setup', minutes: 5, steps: [{ name: 'Install window', state: 'now' }, { name: 'Remove window', state: 'next' }, { name: 'Your yes', state: 'next' }] },
  { name: 'Test', minutes: 10, steps: [{ name: 'One big test', state: 'next' }, { name: 'Install it', state: 'next' }] }] }
const stateOfStep = (w: any, name: string) => JSON.parse(w.files['C:/chat/board.json']).stages.flatMap((s: any) => s.steps).find((x: any) => x.name === name)?.state

test('the step that waited for the person is ticked once they have written and the work goes on; one that was skipped is named', async ($, on) => {
  const w = await start($, on)
  await show($, YES)
  await show($, { step: 'Your yes', state: 'you', note: 'the picture is open' })
  await say($, 'approve')
  const moved = await show($, { step: 'One big test' }) as any
  expect(stateOfStep(w, 'Your yes')).toBe('done')
  expect(stateOfStep(w, 'One big test')).toBe('now')
  expect(stateOfStep(w, 'Remove window')).toBe('next')
  expect(moved.result).toMatch(/not ticked: Remove window\. /)
  await show($, { step: 'Remove window', state: 'done' })
  expect(JSON.parse(w.files['C:/chat/board.json']!).stages[0].state).toBe('done')
  expect((await show($, { step: 'Install it' }) as any).result).toBe('Moved.')
})

test('without an answer it goes on waiting, and Claude is told that it does', async ($, on) => {
  const w = await start($, on)
  await show($, YES)
  await show($, { step: 'Your yes', state: 'you' })
  expect((await show($, { step: 'One big test' }) as any).result).toMatch(/not ticked: Remove window \| Your yes\./)
  expect(stateOfStep(w, 'Your yes')).toBe('you')
})

test('an answer ticks nothing where something else runs, or where two steps wait', () => {
  const b = (...states: string[]) => parse(JSON.stringify({ title: 'x', stages: [{ name: 'A', steps: states.map((state, i) => ({ name: `a${i}`, state })) }] }))!
  const after = (m: any) => m.stages[0].steps.map((x: any) => x.state)
  expect(after(move(b('you', 'now', 'next'), 'a2', 'now', '', undefined, true))).toEqual(['you', 'done', 'now'])
  expect(after(move(b('you', 'you', 'next'), 'a2', 'now', '', undefined, true))).toEqual(['you', 'you', 'now'])
  expect(after(move(b('done', 'you', 'next'), 'a2', 'now', '', undefined, true))).toEqual(['done', 'done', 'now'])
})

/** A pane drawn anew, asked for some words. */
const shows = async ($: any, re: RegExp) => { const ui = await $.ui.mount(PANE()); const is = await has(ui, re); await ui.unmount(); return is }

test('under the running step the panel shows what Claude does right now, without being told', async ($, on) => {
  let end = () => {}
  on('tool.call', () => new Promise(done => { end = () => done({ result: {} } as any) }))
  on('classic.Stop', () => ({}))
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await w.clock.advance(2000)
  expect(await shows($, /^Thinking$/)).toBe(true)
  const call = $.tool.call({ tool: 'Bash', command: 'npm test', description: 'Run the tests' } as any)
  await w.clock.advance(2000)
  expect(await shows($, /^Run the tests$/)).toBe(true)
  await w.clock.advance(3 * MIN)
  expect(await shows($, /^Run the tests · 3 min$/)).toBe(true)
  end()
  await call
  await w.clock.advance(2000)
  expect(await shows($, /Run the tests/)).toBe(false)
  expect(await shows($, /^Thinking/)).toBe(true)
  // the turn ends while a build goes on in the background
  await ($ as any).classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, background_tasks: [{ id: 'b', type: 'shell', status: 'running', description: 'Build the release' }] })
  await ($ as any).session.state({ status: 'idle' })
  await w.clock.advance(2000)
  expect(await shows($, /^In the background: Build the release/)).toBe(true)
  await ($ as any).classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, background_tasks: [] })
  await w.clock.advance(2000)
  expect(await shows($, /^Claude has stopped, your turn$/)).toBe(true)
})

test('a call that waits for the person says so, and a finished map says nothing below its steps', async ($, on) => {
  let end = () => {}
  on('tool.call', () => new Promise(done => { end = () => done({ result: {} } as any) }))
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  const call = $.tool.call({ tool: 'Edit', file_path: 'a.ts' } as any).catch(() => undefined)
  await w.clock.advance(2000)
  expect(await shows($, /^Writing files$/)).toBe(true)
  await ($ as any).session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await w.clock.advance(2000)
  expect(await shows($, /^Waits for your answer$/)).toBe(true)
  await show($, { title: 'Voice app', stages: [{ name: 'Setup', state: 'done' }] })
  await w.clock.advance(2000)
  expect(await shows($, /Waits for|Writing|Thinking|stopped/)).toBe(false)
  end()
  await call
})

const stop = ($: any, ...background_tasks: any[]) => $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, background_tasks })
const RENDER = { id: 'r', type: 'shell', status: 'running', description: 'Render the film', command: 'node render.mjs' }
const SERVER = { id: 's', type: 'shell', status: 'running', description: 'Start the site', command: 'npm run dev' }

test('the clock goes on while a job runs in the background, and stops where only a server is left', async ($, on) => {
  on('classic.Stop', () => ({}))
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await stop($, RENDER, SERVER)
  await ($ as any).session.state({ status: 'idle' })
  await w.clock.advance(4 * MIN)
  expect(await shows($, /0 of 2 done · about 11 min left/)).toBe(true)
  expect(await shows($, /^In the background: Render the film · 4 min$/)).toBe(true)
  await stop($, SERVER)
  await w.clock.advance(4000)
  expect(await shows($, /0 of 2 done · waiting for you/)).toBe(true)
  expect(await shows($, /^Claude has stopped, your turn$/)).toBe(true)
})

test('a window that opens over a running call: the top line and the line below say the same, that it is the person\'s turn', async ($, on) => {
  let end = () => {}
  on('tool.call', () => new Promise(done => { end = () => done({ result: {} } as any) }))
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  const call = $.tool.call({ tool: 'Edit', file_path: 'a.ts' } as any).catch(() => undefined)
  await ($ as any).session.state({ status: 'waiting', waitingFor: 'dialog open' })
  await w.clock.advance(2000)
  expect(await shows($, /waiting for you/)).toBe(true)
  expect(await shows($, /^A window is open, your turn$/)).toBe(true)
  await ($ as any).session.state({ status: 'busy' })
  await w.clock.advance(2000)
  expect(await shows($, /waiting for you/)).toBe(false)
  expect(await shows($, /^Writing files/)).toBe(true)
  end()
  await call
})

test('a window the person opens beside a job in the background stops nothing', async ($, on) => {
  on('classic.Stop', () => ({}))
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await stop($, RENDER)
  await ($ as any).session.state({ status: 'waiting', waitingFor: 'dialog open' })
  await w.clock.advance(4 * MIN)
  expect(await shows($, /0 of 2 done · about 11 min left/)).toBe(true)
  expect(await shows($, /^In the background: Render the film · 4 min$/)).toBe(true)
})

test('a job in the background that asks the person something waits for them', async ($, on) => {
  on('classic.Stop', () => ({}))
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await stop($, { id: 'a', type: 'subagent', status: 'running', description: 'Look for faults' })
  await w.clock.advance(2000)
  expect(await shows($, /^In the background: Look for faults/)).toBe(true)
  await ($ as any).session.state({ status: 'waiting', waitingFor: 'worker request' })
  await w.clock.advance(4 * MIN)
  expect(await shows($, /^Waits for your answer$/)).toBe(true)
  expect(await shows($, /waiting for you/)).toBe(true)
})

test('the end of a job in the background is not the person\'s answer, but it does remind Claude of the map', async ($, on) => {
  on('classic.Stop', () => ({}))
  const w = await start($, on, { status: 'busy' }), ends = () => ($ as any).prompt.submit({ text: 'Render the film has finished', origin: { kind: 'task-notification' } })
  await show($, YES)
  await stop($, RENDER)
  await ($ as any).session.state({ status: 'idle' })
  await w.clock.advance(4 * MIN)
  await ends()
  expect(w.notes.pop()).toMatch(/still shows "Install window" as what runs now/)
  await show($, { step: 'Your yes', state: 'you' })
  await ends()
  expect(w.notes.pop()).toBe('')
  expect((await show($, { step: 'One big test' }) as any).result).toMatch(/not ticked: Remove window \| Your yes\./)
  expect(stateOfStep(w, 'Your yes')).toBe('you')
})

test('a finished map is not saved again and again while the chat rests', async ($, on) => {
  const w = await start($, on)
  await show($, { title: 'Voice app', stages: [{ name: 'Setup', state: 'done' }] })
  await ($ as any).session.state({ status: 'busy' })
  await ($ as any).session.state({ status: 'idle' })
  const was = w.files['C:/chat/board.json']
  await w.clock.advance(5 * MIN)
  expect(w.files['C:/chat/board.json']).toBe(was)
})

test('what never ends by itself is told from work', () => {
  for (const c of ['npm run dev', 'cd site && npm start', 'pnpm dev --port 3001', 'npx vite', 'vite --host', 'npx serve .', 'python -m http.server 8000', 'node server.js', 'tsc --watch', 'tail -f app.log', 'docker compose up']) expect([c, isEndless(c)]).toEqual([c, true])
  for (const c of [undefined, '', 'npm test', 'npm run build', 'vite build', 'cd C:/dev/server && npm run build', 'node render.mjs film.html', 'pytest tests/test_server.py', 'cargo build --release', 'git push origin dev']) expect([c, isEndless(c)]).toEqual([c, false])
})

const calls = async ($: any) => ((await $.tool.call({ tool: 'Bash', command: 'ls' })) as any).context?.join() ?? ''

test('after eight minutes of work without a move Claude is reminded beside a tool\'s answer, once', async ($, on) => {
  on('tool.call', () => ({ result: {} }) as any)
  const w = await start($, on, { status: 'busy' }), call = () => calls($)
  await show($, YES)
  await w.clock.advance(7 * MIN)
  expect(await call()).toBe('')
  await w.clock.advance(2 * MIN)
  expect(await call()).toMatch(/still shows "Install window" as what runs now/)
  expect(await call()).toBe('')
  await w.clock.advance(5 * MIN)
  await show($, { step: 'Remove window' })
  await w.clock.advance(5 * MIN)
  expect(await call()).toBe('')
})

test('no reminder without a map', async ($, on) => {
  on('tool.call', () => ({ result: {} }) as any)
  const w = await start($, on, { status: 'busy' })
  await w.clock.advance(9 * MIN)
  expect(await calls($)).toBe('')
})

test('the time Claude waits does not count for the reminder', async ($, on) => {
  on('tool.call', () => ({ result: {} }) as any)
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await ($ as any).session.state({ status: 'idle' })
  await w.clock.advance(9 * MIN)
  await ($ as any).session.state({ status: 'busy' })
  expect(await calls($)).toBe('')
})

test('no reminder where the person closed the panel', async ($, on) => {
  on('tool.call', () => ({ result: {} }) as any)
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await $.command.run({ command: 'map', args: '' } as any)
  await w.clock.advance(9 * MIN)
  expect(await calls($)).toBe('')
})

test('the next message brings the reminder too, when the map stood still before it', async ($, on) => {
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await say($, 'go on')
  expect(w.notes.pop()).toBe('')
  await w.clock.advance(2 * MIN)
  await say($, 'and now?')
  expect(w.notes.pop()).toMatch(/still shows "Install window"/)
  await show($, { step: 'Your yes', state: 'you' })
  await say($, 'approve')
  expect(w.notes.pop()).toMatch(/still shows "Your yes" as waiting for the person/)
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
