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
