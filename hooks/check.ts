import type { Board, State } from '../types'
import { cells, join, list, move, STATES, stepOf, text } from './board'

/** The map in words: one line for each stage. */
const told = (b: Board) => b.stages.map(s => `${s.name}: ${(s.steps.length ? s.steps : [s]).map(x => `${x.name} (${x.state}${x.note ? `, "${x.note}"` : ''})`).join('; ')}`).join('\n')

/** What the plan says, without the notes and the clock: a check is worth as long as this is the same. */
export const planOf = (b: Board): string => JSON.stringify(b.stages.map(s => [s.name, s.state, s.steps.map(x => [x.name, x.state])]))

/** Asked beside the chat when Claude has stopped, and seen by nobody: whether the map tells what happened. */
export const question = (b: Board, jobs: string[]): string => `This is the Project map, the panel beside this chat, checking itself now that you have stopped. The person sees neither this question nor your answer. Use no tools and do not think it over: answer at once, with JSON alone.

The map says:
${told(b)}
In the background ${jobs.length ? `these still run: ${jobs.join('; ')}` : 'nothing runs'}.

Compare it with this chat. You have stopped, so a step is "now" only while its own job runs in the background. Else it is "done" when it is finished, "you" when it waits for the person, with a note of 2 to 6 words that says what they should do, or "next" when it is for later. Everything the person asked for in this chat must be there, finished or not, and what you promised for later too. Add nothing that nobody asked for.

When the map is right, answer {"steps":[]}. Else list only what is wrong or missing: {"steps":[{"stage":"Build","step":"Cancel a visit","state":"done","note":""}]}. Keep the names that are there. A new step is 2 to 5 plain everyday words, in the stage it belongs to or in a new stage of one word.`

/** The map as that answer puts it right, and what changed, in words for Claude. Known steps change their state and missing ones are added;
 *  nothing is renamed or taken away, and what waits for the person is ticked only when they have written since. */
export const correct = (b: Board, answer: string, { hasAnswer, hasJob }: { hasAnswer: boolean; hasJob: boolean }): { board: Board; said: string[]; joined: string[] } => {
  let board = b
  // what changed, and the stages where a step was added
  const said: string[] = [], joined: string[] = []
  let found: unknown
  try { found = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1))?.steps } catch { /* no answer to use: the map stays as it is */ }
  for (const x of list(found).slice(0, 12)) {
    const name = text(x?.step ?? x?.name), stage = text(x?.stage), note = text(x?.note), to = x?.state as State
    if (!name || !STATES.includes(to) || (to === 'now' && !hasJob)) continue
    const was = stepOf(board, name, stage)
    if (was ? (was.state === to && (was.note || !note)) || (was.state === 'you' && to === 'done' && !hasAnswer) : !stage || joined.length === 4 || cells(name) > 40 || cells(stage) > 20) continue
    const put = was ? undefined : join(board, stage, name, to)
    if (put) joined.push(put.stage)
    board = move(put?.board ?? board, name, to, note, { stage: put?.stage ?? stage, isAlone: true }) ?? board
    said.push(`${name} (${to}${was ? '' : ', new'})`)
  }
  return { board, said, joined }
}
