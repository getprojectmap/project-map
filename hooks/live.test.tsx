import { expect, test } from 'claude-code/testing'

import { isEndless, move, parse, rowsOf } from './board'
import { calls, MIN, NOW, plan, RENDER, say, SERVER, show, shows, start, stateOfStep, stop, YES } from './kit'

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
  expect(after(move(b('you', 'now', 'next'), 'a2', 'now', '', { hasAnswer: true }))).toEqual(['you', 'done', 'now'])
  expect(after(move(b('you', 'you', 'next'), 'a2', 'now', '', { hasAnswer: true }))).toEqual(['you', 'you', 'now'])
  expect(after(move(b('done', 'you', 'next'), 'a2', 'now', '', { hasAnswer: true }))).toEqual(['done', 'done', 'now'])
})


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


test('after five minutes of work without a move Claude is reminded beside a tool\'s answer, once', async ($, on) => {
  on('tool.call', () => ({ result: {} }) as any)
  const w = await start($, on, { status: 'busy' }), call = () => calls($)
  await show($, YES)
  await w.clock.advance(4 * MIN)
  expect(await call()).toBe('')
  await w.clock.advance(2 * MIN)
  expect(await call()).toMatch(/still shows "Install window" as what runs now/)
  expect(await call()).toBe('')
  await w.clock.advance(3 * MIN)
  await show($, { step: 'Remove window' })
  await w.clock.advance(3 * MIN)
  expect(await call()).toBe('')
})

test('no reminder without a map', async ($, on) => {
  on('tool.call', () => ({ result: {} }) as any)
  const w = await start($, on, { status: 'busy' })
  await w.clock.advance(6 * MIN)
  expect(await calls($)).toBe('')
})

test('the time Claude waits does not count for the reminder', async ($, on) => {
  on('tool.call', () => ({ result: {} }) as any)
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await ($ as any).session.state({ status: 'idle' })
  await w.clock.advance(6 * MIN)
  await ($ as any).session.state({ status: 'busy' })
  expect(await calls($)).toBe('')
})

test('no reminder where the person closed the panel', async ($, on) => {
  on('tool.call', () => ({ result: {} }) as any)
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await $.command.run({ command: 'map', args: '' } as any)
  await w.clock.advance(6 * MIN)
  expect(await calls($)).toBe('')
})

test('the next message brings the reminder too, when the map stood still before it', async ($, on) => {
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await say($, 'go on')
  expect(w.notes.pop()).not.toMatch(/still shows/)
  await w.clock.advance(2 * MIN)
  await say($, 'and now?')
  expect(w.notes.pop()).toMatch(/still shows "Install window"/)
  await show($, { step: 'Your yes', state: 'you' })
  await say($, 'approve')
  expect(w.notes.pop()).toMatch(/still shows "Your yes" as waiting for the person/)
})

const NOW_ON = (w: any) => JSON.parse(w.files['C:/chat/board.json']).stages.map((s: any) => `${s.name}: ${s.steps.map((x: any) => `${x.name} (${x.state})`).join(', ')}`)

test('a new step joins its stage without the plan: it runs, ahead of what is still to come', async ($, on) => {
  const w = await start($, on)
  await show($, YES)
  expect((await show($, { step: 'Change the picture', stage: 'setup', note: 'as asked' }) as any).result).toMatch(/^Added to Setup\./)
  expect(NOW_ON(w)).toEqual(['Setup: Install window (done), Change the picture (now), Remove window (next), Your yes (next)', 'Test: One big test (next), Install it (next)'])
  expect(await shows($, /Change the picture/)).toBe(true)
})

test('what is for later is on the map at once, ticks nothing, and leaves Later when it is started elsewhere', async ($, on) => {
  const w = await start($, on)
  await show($, YES)
  expect((await show($, { step: 'Send the offer', stage: 'Later', state: 'next' }) as any).result).toBe('Added to Later.')
  await show($, { step: 'Call the bank', stage: 'Later', state: 'next' })
  expect(NOW_ON(w)).toEqual(['Setup: Install window (now), Remove window (next), Your yes (next)', 'Test: One big test (next), Install it (next)', 'Later: Send the offer (next), Call the bank (next)'])
  // folded stages show no steps: this one is open, so the person sees that it is noted
  expect(await shows($, /Send the offer/)).toBe(true)
  await show($, { step: 'Send the offer', stage: 'Launch' })
  expect(NOW_ON(w)).toEqual(['Setup: Install window (done), Remove window (next), Your yes (next)', 'Launch: Send the offer (now)', 'Test: One big test (next), Install it (next)', 'Later: Call the bank (next)'])
  await show($, { step: 'call the bank', stage: 'Launch' })
  expect(NOW_ON(w).join()).not.toMatch(/Later/)
})

test('a step is told from one of the same name by its stage, and a step without a stage is not made up', async ($, on) => {
  const w = await start($, on)
  await show($, { title: 'Two', stages: [{ name: 'A', steps: [{ name: 'Check it', state: 'now' }] }, { name: 'B', steps: [{ name: 'Check it', state: 'next' }] }] })
  await show($, { step: 'Check it', stage: 'B' })
  expect(NOW_ON(w)).toEqual(['A: Check it (done)', 'B: Check it (now)'])
  const was = w.files['C:/chat/board.json']
  expect((await show($, { step: 'Paint it' }) as any).result).toMatch(/No step has that name\. The steps: Check it \| Check it\. To add one, name its stage too\./)
  expect(w.files['C:/chat/board.json']).toBe(was)
})

test('what is for later does not open a finished stage again: it waits under Later', async ($, on) => {
  const w = await start($, on)
  await show($, { title: 'Shop', stages: [{ name: 'Build', steps: [{ name: 'Form', state: 'done' }] }, { name: 'Test', steps: [{ name: 'Try it', state: 'now' }] }] })
  expect((await show($, { step: 'Small label', stage: 'Build', state: 'next' }) as any).result).toBe('Added to Later.')
  expect(NOW_ON(w)).toEqual(['Build: Form (done)', 'Test: Try it (now)', 'Later: Small label (next)'])
})

test('a finished stage is opened again by a new step, and keeps the time it took', async ($, on) => {
  const w = await start($, on, { status: 'busy' })
  await show($, { title: 'Shop', stages: [{ name: 'Build', minutes: 9, steps: [{ name: 'Form', state: 'now' }] }, { name: 'Test', steps: [{ name: 'Try it', state: 'next' }] }] })
  await w.clock.advance(4 * MIN)
  await show($, { step: 'Try it' })
  await w.clock.advance(2 * MIN)
  await show($, { step: 'Colour the button', stage: 'Build' })
  await w.clock.advance(2 * MIN)
  await show($, { step: 'Colour the button', state: 'done' })
  expect(NOW_ON(w)).toEqual(['Build: Form (done), Colour the button (done)', 'Test: Try it (done)'])
  expect(await shows($, /took 6 min/)).toBe(true)
})

/** A call of Claude's that leaves a job running in the background. */
const leaves = async ($: any, w: any, result: any, input: any) => { w.result = result; return (await $.tool.call({ tool_use_id: `u${Math.random()}`, ...input })) as any }
const engine = (on: any) => { const w = { result: {} as any }; on('tool.call', () => ({ result: w.result })); on('classic.Stop', () => ({})); return w }
const FILM = { tool: 'Bash', command: 'node render.mjs', description: 'Draw the film', run_in_background: true }
const ends = ($: any, id: string, status = 'completed') => $.prompt.submit({ text: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>x</summary>\n</task-notification>`, origin: { kind: 'task-notification' } })

test('a job in the background is seen from its start, under its own step, while Claude goes on with the next one', async ($, on) => {
  const engineOf = engine(on), w = await start($, on, { status: 'busy' })
  await show($, YES)
  await leaves($, engineOf, { backgroundTaskId: 'b1' }, FILM)
  await w.clock.advance(3 * MIN)
  expect(await shows($, /^In the background: Draw the film · 3 min$/)).toBe(true)
  expect(await shows($, /^Thinking/)).toBe(true)
  const moved = await show($, { step: 'One big test' }) as any
  // the film is still being drawn: its step is not over because the next one starts
  expect(moved.result).toMatch(/^Moved\. Still open while its job runs in the background: Install window\. These come before it and are not ticked: Remove window \| Your yes\. End each one that is finished with state "done"\.$/)
  expect([stateOfStep(w, 'Install window'), stateOfStep(w, 'One big test')]).toEqual(['now', 'now'])
  await w.clock.advance(2000)
  const under = JSON.stringify(rowsOf(JSON.parse(w.files['C:/chat/board.json']!), {}, 0, [{ text: 'Thinking', since: 0, state: 'now' }, { text: 'In the background: Draw the film', since: 0, state: 'now', step: 'Install window', isJob: true }]).map(r => r.name || r.note))
  expect(under).toBe(JSON.stringify(['Setup', 'Install window', 'In the background: Draw the film', 'Remove window', 'Your yes', 'Test', 'One big test', 'Thinking', 'Install it']))
  // its end is told, and Claude is asked to end the step it was for
  await ends($, 'b1')
  expect(w.notes.pop()).toBe('The job that ran in the background for "Install window" is over. If that finishes the step, end it on the Project map: call mcp__project-map__show with that step and state "done".')
  await w.clock.advance(2000)
  expect(await shows($, /In the background/)).toBe(false)
  await show($, { step: 'Install window', state: 'done' })
  expect([stateOfStep(w, 'Install window'), stateOfStep(w, 'One big test')]).toEqual(['done', 'now'])
})

test('every way a job begins and ends is seen; a watch that only tells something goes on', async ($, on) => {
  const engineOf = engine(on), w = await start($, on, { status: 'busy' }), sees = async (re: RegExp) => { await w.clock.advance(2000); return shows($, re) }
  await show($, YES)
  await leaves($, engineOf, { status: 'async_launched', agentId: 'a1' }, { tool: 'Agent', description: 'Look for faults', prompt: 'x' })
  expect(await sees(/In the background: Look for faults/)).toBe(true)
  await ends($, 'a1', 'failed')
  expect(await sees(/In the background/)).toBe(false)
  await leaves($, engineOf, { taskId: 'm1', timeoutMs: 1000, persistent: false }, { tool: 'Monitor', description: 'Wait for the upload', command: 'x' })
  await $.prompt.submit({ text: '<task-notification>\n<task-id>m1</task-id>\n<event>half way</event>\n</task-notification>', origin: { kind: 'task-notification' } } as any)
  expect(await sees(/In the background: Wait for the upload/)).toBe(true)
  await leaves($, engineOf, { task_id: 'm1', message: 'stopped' }, { tool: 'TaskStop', task_id: 'm1' })
  expect(await sees(/In the background/)).toBe(false)
  await leaves($, engineOf, { backgroundTaskId: 'b2' }, FILM)
  await leaves($, engineOf, { taskId: 'b2', status: 'working' }, { tool: 'GetTask', taskId: 'b2' })
  expect(await sees(/In the background: Draw the film/)).toBe(true)
  await leaves($, engineOf, { taskId: 'b2', status: 'completed' }, { tool: 'GetTask', taskId: 'b2' })
  expect(await sees(/In the background/)).toBe(false)
  // nobody told of its end: when Claude stops, it is not in the engine's list
  await leaves($, engineOf, { backgroundTaskId: 'b3' }, FILM)
  await stop($)
  expect(await sees(/In the background/)).toBe(false)
})

test('once Claude has stopped, a step without a job says so, and another one\'s job goes on beside it', async ($, on) => {
  const engineOf = engine(on), w = await start($, on, { status: 'busy' })
  await show($, YES)
  await leaves($, engineOf, { backgroundTaskId: 'r' }, { ...FILM, description: 'Install window' })
  await w.clock.advance(3 * MIN)
  // a job with the name of its step says it once
  expect(await shows($, /^In the background · 3 min$/)).toBe(true)
  await show($, { step: 'One big test' })
  await stop($, { ...RENDER, description: 'Install window' })
  await ($ as any).session.state({ status: 'idle' })
  await w.clock.advance(2000)
  expect([await shows($, /^Claude has stopped, your turn$/), await shows($, /^In the background/)]).toEqual([true, true])
  // the clock goes on: work is under way
  expect(await shows($, /waiting for you/)).toBe(false)
  await show($, { step: 'One big test', state: 'you' })
  await stop($, { ...RENDER, description: 'Install window' })
  await w.clock.advance(2000)
  expect([await shows($, /^Claude has stopped, your turn$/), await shows($, /^In the background/)]).toEqual([false, true])
})

test('a helper the person starts beside the chat is seen while it works, in a few words, and goes when it ends', async ($, on) => {
  engine(on)
  const w = await start($, on), fork = (description: string) => ($ as any).agent.spawn({ tool_use_id: '', description, prompt: description, subagentType: 'fork', background: true, fork: true })
  await show($, YES)
  await stop($)
  await ($ as any).session.state({ status: 'idle' })
  // a fork of a question asked beside the chat: the session is busy with it, Claude itself has stopped
  await fork('what does a salon in Kanpur pay for a year of rent, power and three chairs')
  await ($ as any).session.state({ status: 'busy' })
  await w.clock.advance(2 * MIN)
  expect(await shows($, /^In the background: what does a salon in Kanpur pay for a… · 2 min$/)).toBe(true)
  expect(await shows($, /Thinking|Claude has stopped/)).toBe(false)
  expect(await shows($, /waiting for you/)).toBe(false)
  await ($ as any).turn.complete({ turnId: 'f', agentId: 'a1', answer: 'About 4 lakh.', durationMs: 1, isAborted: false, reason: 'answer' })
  await ($ as any).session.state({ status: 'idle' })
  await w.clock.advance(2000)
  expect(await shows($, /In the background/)).toBe(false)
  // one that is stopped tells nobody: the engine's own list knows
  await fork('count the files')
  await w.clock.advance(2000)
  expect(await shows($, /^In the background: count the files$/)).toBe(true)
  w.agents[1].taskStatus = 'killed'
  await w.clock.advance(2000)
  expect(await shows($, /In the background/)).toBe(false)
  // a helper of Claude's own that runs in front is the call that runs: no second line
  await ($ as any).agent.spawn({ tool_use_id: 'toolu_1', description: 'Look for faults', prompt: 'x', subagentType: 'Explore', background: false, fork: false })
  await w.clock.advance(2000)
  expect(await shows($, /In the background/)).toBe(false)
})

test('a server and a watch without an end are no work under way', async ($, on) => {
  const engineOf = engine(on), w = await start($, on, { status: 'busy' })
  await show($, YES)
  await leaves($, engineOf, { backgroundTaskId: 's1' }, { tool: 'Bash', command: 'npm run dev', description: 'Start the site' })
  await leaves($, engineOf, { taskId: 'm9', timeoutMs: 0, persistent: true }, { tool: 'Monitor', description: 'Watch the log', command: 'x' })
  await stop($, { ...SERVER, id: 's1' }, { id: 'm9', type: 'monitor', status: 'running', description: 'Watch the log' })
  await w.clock.advance(2000)
  expect(await shows($, /In the background/)).toBe(false)
})

test('of many jobs the newest three are shown, and how many more there are', async ($, on) => {
  const engineOf = engine(on), w = await start($, on, { status: 'busy' })
  await show($, YES)
  for (const n of [1, 2, 3, 4, 5]) await leaves($, engineOf, { backgroundTaskId: `b${n}` }, { ...FILM, description: `Part ${n}` })
  await w.clock.advance(2000)
  expect([await shows($, /Part 2/), await shows($, /Part 3/), await shows($, /Part 5/), await shows($, /^and 2 more in the background$/)]).toEqual([false, true, true, true])
})

test('a reload of the plugin keeps the jobs; another chat has none', async ($, on) => {
  const w = await start($, on, { isTalk: true, status: 'busy', kept: plan('Pay', { at: NOW }), left: [{ id: 'b1', text: 'Draw the film', since: NOW - 5 * MIN, step: 'Pay' }] })
  expect(await shows($, /^In the background: Draw the film · 5 min$/)).toBe(true)
  w.id = 'chat-2'; w.put = { tree: plan('Pay', { at: NOW }) }
  await w.clock.advance(2000)
  expect(await shows($, /In the background/)).toBe(false)
})

test('with every message Claude is asked to put new work on the map first, but not where there is none or it is closed', async ($, on) => {
  const w = await start($, on)
  await say($, 'hello')
  expect(w.notes.pop()).toBe('')
  await show($, YES)
  await say($, 'also send the offer later')
  expect(w.notes.pop()).toMatch(/^If this message brings new work, put it on the Project map before you start on it/)
  await $.command.run({ command: 'map', args: '' } as any)
  await say($, 'and now?')
  expect(w.notes.pop()).toBe('')
})
