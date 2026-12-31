export type State = 'done' | 'now' | 'next' | 'you'
export type Step = { name: string; state: State; note: string }
export type Stage = Step & { pct: number; min: number; steps: Step[] }
export type Part = { part: string; tech: string }
export type Times = Record<string, { start: number; end: number }>
export type Board = {
  title: string
  until: number
  stages: Stage[]
  /** One line: what is being built and for whom. */
  goal?: string
  /** The project's life cycle (plan, design, build, test, release...), one phase "now". */
  flow?: Step[]
  /** A small box-and-arrow drawing of the parts, one string per line. */
  arch?: string[]
  /** Which technology each part uses. */
  stack?: Part[]
  /** When each stage started and ended, in ms of work, kept by the map itself. */
  times?: Times
  /** When the work stopped to wait for the person, in ms; 0 while it runs. */
  rest?: number
  /** When the map last changed, in ms: of two copies the newer one is the true one. */
  at?: number
  /** The call of Claude's that last moved it: it stands in the conversation, so a chat that goes on under another id finds its map. */
  call?: string
  /** The step Claude moved to last: of two that run it is its own, and the other one waits for its job in the background. */
  here?: string
}
/** One line under a step, as the map sees it by itself: what Claude does at this moment, or a job in the background and the step it was
 *  started for. The words, since when in ms (0: no time beside it), and whose turn it is. */
export type Live = { text: string; since: number; state: 'now' | 'you'; step?: string; isJob?: boolean }
/** A job that runs in the background: its id, the words it was given, since when in ms, and the step it was started for (none: nobody's).
 *  A helper the engine lists by that id is told as such: the engine then says when it is over. */
export type Job = { id: string; text: string; since: number; step: string; isAgent?: boolean }
/** What an empty map says: that it waits for work, or that it takes in a chat that is under way. */
export type Hint = 'new' | 'talk'

declare module 'claude-code' {
  interface PluginState {
    'project-map': { tree: Board | null; lines: Live[]; jobs: Job[]; minute: number; open: Record<string, boolean>; closed: boolean; hint: Hint; told: boolean }
  }
}
