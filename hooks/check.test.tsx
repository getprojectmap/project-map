import { expect, test } from 'claude-code/testing'

import { parse } from './board'
import { correct, question } from './check'
import { go, MIN, RENDER, rest, say, show, shows, start, stateOfStep, YES } from './kit'

const DONE = { steps: [{ stage: 'Setup', step: 'Install window', state: 'done', note: '' }] }
/** Claude changes something without a word to the map. */
const works = ($: any) => $.tool.call({ tool: 'Edit', tool_use_id: 'e', file_path: 'a.ts' })
/** The clock moves on, and what was started beside it has a moment to end. */
const later = async (w: any, ms: number) => { await w.clock.advance(ms); await new Promise(ok => (globalThis as any).setTimeout(ok, 40)) }
const engine = (on: any) => { on('tool.call', () => ({ result: {} })); on('classic.Stop', () => ({})) }

test('forgotten by Claude, the map puts itself right when Claude stops, and Claude is told with the next message', async ($, on) => {
  engine(on)
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await go($, 'install it, and send the offer later')
  await works($)
  await later(w, 3 * MIN)
  w.reply = { steps: [...DONE.steps, { stage: 'Setup', step: 'Your yes', state: 'you', note: 'look at the picture' }, { stage: 'Later', step: 'Send the offer', state: 'next' }] }
  await rest($)
  await later(w, 6000)
  expect(w.asked.length).toBe(1)
  expect(w.asked[0]!.prompt).toMatch(/Setup: Install window \(now\); Remove window \(next\); Your yes \(next\)\nTest: One big test \(next\); Install it \(next\)\nIn the background nothing runs\./)
  expect([stateOfStep(w, 'Install window'), stateOfStep(w, 'Your yes'), stateOfStep(w, 'Send the offer'), stateOfStep(w, 'One big test')]).toEqual(['done', 'you', 'next', 'next'])
  expect(await shows($, /look at the picture/)).toBe(true)
  expect(await shows($, /Send the offer/)).toBe(true)
  // it was over when Claude stopped, not when the map found out
  const { times, rest: rested } = JSON.parse(w.files['C:/chat/board.json']!)
  expect(times.Setup.end || rested).toBe(rested)
  await say($, 'looks good')
  expect(w.notes.pop()).toMatch(/still shows "Your yes" as waiting .* The Project map has put itself right since you last moved it: Install window \(done\), Your yes \(you\), Send the offer \(next, new\)\. If this message brings/)
  await say($, 'go')
  expect(w.notes.pop()).not.toMatch(/put itself right/)
})

test('it asks nothing where the map cannot be wrong, or nobody looks', async ($, on) => {
  engine(on)
  const w = await start($, on, { status: 'busy' }), after = async (reason?: string) => { await rest($, [], reason); await later(w, 30_000); return w.asked.length }
  // no map
  await go($); await works($)
  expect(await after()).toBe(0)
  // everything is where it should be: nothing runs, and nothing was done since the last move
  await show($, YES)
  await go($); await works($); await show($, { step: 'Install window', state: 'done' })
  expect(await after()).toBe(0)
  // the person stopped Claude
  await go($); await works($)
  expect(await after('aborted')).toBe(0)
  // the engine has forgotten the chat: reading it again would cost its full price
  w.isWarm = false
  await go($); await works($)
  expect(await after()).toBe(0)
  w.isWarm = true
  // closed by the person
  await $.command.run({ command: 'map', args: '' } as any)
  await go($); await works($)
  expect(await after()).toBe(0)
  await $.command.run({ command: 'map', args: '' } as any)
  await go($); await works($)
  expect(await after()).toBe(1)
})

test('it is asked after a message that moved nothing, not again for a map it found right, and never at once twice', async ($, on) => {
  engine(on)
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await rest($)
  await later(w, 6000)
  expect(w.asked.length).toBe(1)
  // woken by something else than the person, Claude changes nothing
  await $.turn.start({ turnId: 't2' } as any)
  await rest($)
  await later(w, 3 * MIN)
  expect(w.asked.length).toBe(1)
  // they may have asked for something that is not on the map
  await go($, 'send the offer later'); await rest($)
  await later(w, 6000)
  expect(w.asked.length).toBe(2)
  await go($); await works($); await rest($)
  await later(w, 10_000)
  expect(w.asked.length).toBe(2)
  await later(w, 20_000)
  expect(w.asked.length).toBe(3)
  // all is done and nothing was changed: talk about something else asks nothing
  await show($, { title: 'Voice app', stages: [{ name: 'Setup', state: 'done' }] })
  await go($, 'how are you?'); await rest($)
  await later(w, 2 * MIN)
  expect(w.asked.length).toBe(3)
})

test('a question on its way is dropped when the work goes on, and the panel does not wait for it', async ($, on) => {
  engine(on)
  const w = await start($, on, { status: 'busy' })
  let answer = () => {}
  await show($, YES)
  w.reply = DONE
  w.late = new Promise<void>(ok => { answer = ok })
  await rest($)
  await later(w, 6000)
  expect(w.asked.length).toBe(1)
  expect(await shows($, /Claude has stopped, your turn/)).toBe(true)
  await go($)
  await later(w, 4000)
  expect(await shows($, /^Thinking/)).toBe(true)
  answer()
  await later(w, 4000)
  expect(stateOfStep(w, 'Install window')).toBe('now')
})

test('a step with a job in the background runs on: that alone asks nothing', async ($, on) => {
  engine(on)
  const w = await start($, on, { status: 'busy' })
  await show($, YES)
  await rest($, [RENDER])
  await later(w, 2 * MIN)
  expect(w.asked.length).toBe(0)
  await go($); await works($); await rest($, [RENDER])
  await later(w, 6000)
  expect(w.asked[0]!.prompt).toMatch(/In the background these still run: Render the film\./)
})

const map = (...steps: [string, string][]) => parse(JSON.stringify({ title: 'x', stages: [{ name: 'Build', steps: steps.map(([name, state]) => ({ name, state })) }] }))!
const after = (b: any, steps: any[] | string, how = {}) => {
  const { board, said } = correct(b, typeof steps === 'string' ? steps : `Here it is:\n\`\`\`json\n${JSON.stringify({ steps })}\n\`\`\``, { hasAnswer: false, hasJob: false, ...how })
  return [board.stages.map(s => `${s.name}: ${s.steps.map(x => `${x.name} ${x.state}`).join(', ')}`).join('; '), said.length]
}

test('the answer may put states right and add what is missing, and nothing else', () => {
  const b = map(['Form', 'now'], ['Your yes', 'you'], ['Mail', 'next'])
  expect(after(b, [{ stage: 'build', step: 'form', state: 'done' }])).toEqual(['Build: Form done, Your yes you, Mail next', 1])
  // nothing runs once Claude has stopped, unless its job does
  expect(after(b, [{ stage: 'Build', step: 'Mail', state: 'now' }])[1]).toBe(0)
  expect(after(b, [{ stage: 'Build', step: 'Mail', state: 'now' }], { hasJob: true })[0]).toBe('Build: Form now, Your yes you, Mail now')
  // what waits for the person is theirs to end
  expect(after(b, [{ stage: 'Build', step: 'Your yes', state: 'done' }])[1]).toBe(0)
  expect(after(b, [{ stage: 'Build', step: 'Your yes', state: 'done' }], { hasAnswer: true })[0]).toBe('Build: Form now, Your yes done, Mail next')
  // no more than four new ones, none without a stage, none that is a whole sentence
  expect(after(b, [1, 2, 3, 4, 5, 6].map(n => ({ stage: 'Later', step: `Job ${n}`, state: 'next' })))[1]).toBe(4)
  expect(after(b, [{ step: 'Send it', state: 'next' }, { stage: 'Later', step: 'Send the whole offer to everybody who has ever asked for one', state: 'next' }])[1]).toBe(0)
  for (const bad of ['', 'The map is right.', '{', '{"steps":"none"}', '{"steps":[null,{"step":"Form","state":"gone"}]}', '[]']) expect(after(b, bad)).toEqual(['Build: Form now, Your yes you, Mail next', 0])
})

test('the question names every step, its note, and what still runs', () => {
  const b = parse(JSON.stringify({ title: 'x', stages: [{ name: 'Build', steps: [{ name: 'Form', state: 'you', note: 'say yes' }] }, { name: 'Launch', state: 'next' }] }))!
  expect(question(b, ['Draw the film', 'Look for faults'])).toMatch(/The map says:\nBuild: Form \(you, "say yes"\)\nLaunch: Launch \(next\)\nIn the background these still run: Draw the film; Look for faults\./)
})
