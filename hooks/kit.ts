import { mock } from 'claude-code/testing'

import { parse } from './board'

export const MIN = 60_000, NOW = 1000 * MIN
export const DATA = { title: 'Booking app', stages: [
  { name: 'Website', steps: [{ name: 'Design', state: 'done' }, { name: 'Put online', state: 'done' }] },
  { name: 'Film 9', minutes: 12, note: '8 of 27 seconds', steps: [{ name: 'Sound', state: 'done' }, { name: 'Draw the frames', state: 'now' }, { name: 'Check it', state: 'next' }] },
  { name: 'Report', state: 'next', minutes: 5 }, { name: 'Go online', state: 'you', note: 'say yes to publish' }] }
export const MAP = { ...DATA, goal: 'A film for the website',
  flow: [{ name: 'Plan', state: 'done' }, { name: 'Build', state: 'now' }, { name: 'Release', state: 'next' }],
  architecture: 'Hotkey ──► Mic\n             │\n             ▼\n           Paste',
  stack: [{ part: 'Desktop app', tech: 'Rust' }] }
export const PANE = (surface = 'terminal') => ({
  plugin: 'project-map', component: 'Pane', requestId: 'project-map', surface,
  props: { title: 'Project map', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
}) as any

const at = (p: string) => p.replace(/\\/g, '/')
type Seed = { file?: string; isWide?: boolean; isLeft?: boolean; isTalk?: boolean; status?: string; hasFolder?: boolean; calls?: string[]; kept?: any; store?: Record<string, any>; isClosed?: boolean; left?: any[]; now?: number }
/** Stands for the engine: files, the clock, the plugin's own store, and one pane that a window seats only when it is wide enough. */
export const start = async ($: any, on: any, { file = '', isWide = true, isLeft = false, isTalk = false, status = 'idle', hasFolder = true, calls = [], kept, store = {}, isClosed = false, left, now = NOW }: Seed = {}) => {
  const w = { files: { 'C:/chat/board.json': file } as Record<string, string>, opens: [] as any[], notes: [] as string[], toasts: [] as string[], gate: undefined as Promise<void> | undefined, store: store as Record<string, any>, lasts: [] as any[], id: 'chat-1', isTalk, put: { ...(kept ? { tree: kept } : {}), ...(isClosed ? { closed: true } : {}), ...(left ? { jobs: left } : {}) } as Record<string, any>, isOpen: isLeft, isBehind: false, status: undefined as string | undefined, agents: [] as any[], isWarm: true, asked: [] as { prompt: string; signal?: AbortSignal }[], reply: { steps: [] } as any, late: undefined as Promise<void> | undefined, clock: mock.clock(on, { now }) }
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
  on('session.usage', () => ({ value: { promptCache: { isWarm: w.isWarm } } }))
  // the helpers the engine knows, and the id it gives the next one
  on('agent.list', () => ({ value: w.agents }))
  on('agent.spawn', (_: any, e: any) => { const agentId = `a${w.agents.length + 1}`; w.agents.push({ id: agentId, description: e.description, taskStatus: 'running' }); return { model: 'm', agentId } })
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  // the question beside the chat: what Claude answers to it, and how late
  on('model.fork', async (_: any, e: any) => {
    w.asked.push(e)
    await w.late
    return { value: { isAnswered: true, text: typeof w.reply === 'string' ? w.reply : JSON.stringify(w.reply) } }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  return w
}
export const show = ($: any, data: any) => $.tool.run({ tool: 'mcp__project-map__show', tool_use_id: 't', ...data })
export const plan = (step: string, more = {}) => ({ ...parse(JSON.stringify({ title: 'Booking app', stages: [{ name: 'Build', minutes: 10, steps: ['Form', 'Pay', 'Mail'].map((name, i, all) => ({ name, state: i < all.indexOf(step) ? 'done' : name === step ? 'now' : 'next' })) }] }))!, ...more })
export const running = (b: any) => b?.stages.flatMap((s: any) => s.steps).find((x: any) => x.state === 'now')?.name
export const say = ($: any, text: string) => $.prompt.submit({ text })
export const has = async (ui: any, re: RegExp) => Boolean(await ui.find({ type: 'Text', text: re }))

export const YES = { title: 'Voice app', stages: [
  { name: 'Setup', minutes: 5, steps: [{ name: 'Install window', state: 'now' }, { name: 'Remove window', state: 'next' }, { name: 'Your yes', state: 'next' }] },
  { name: 'Test', minutes: 10, steps: [{ name: 'One big test', state: 'next' }, { name: 'Install it', state: 'next' }] }] }
export const stateOfStep = (w: any, name: string) => JSON.parse(w.files['C:/chat/board.json']).stages.flatMap((s: any) => s.steps).find((x: any) => x.name === name)?.state
/** A pane drawn anew, asked for some words. */
export const shows = async ($: any, re: RegExp) => { const ui = await $.ui.mount(PANE()); const is = await has(ui, re); await ui.unmount(); return is }
export const stop = ($: any, ...background_tasks: any[]) => $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, background_tasks })
export const RENDER = { id: 'r', type: 'shell', status: 'running', description: 'Render the film', command: 'node render.mjs' }
export const SERVER = { id: 's', type: 'shell', status: 'running', description: 'Start the site', command: 'npm run dev' }
export const calls = async ($: any) => ((await $.tool.call({ tool: 'Bash', command: 'ls' })) as any).context?.join() ?? ''
/** Claude's turn is over: the engine lists what still runs in the background, and rests. */
export const rest = async ($: any, jobs: any[] = [], reason = 'answer') => {
  await stop($, ...jobs)
  await $.turn.complete({ turnId: 't', answer: 'Done.', durationMs: 1000, isAborted: reason === 'aborted', reason })
  await $.session.state({ status: 'idle' })
}
/** The person writes, and Claude goes to work. */
export const go = async ($: any, text = 'go on') => {
  await say($, text)
  await $.turn.start({ turnId: 't' })
  await $.session.state({ status: 'busy' })
}
