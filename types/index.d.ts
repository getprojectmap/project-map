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
}
/** What Claude does at this moment, as the map sees it by itself: the words, since when in ms (0: no time beside it), and whose turn it is. */
export type Live = { text: string; since: number; state: 'now' | 'you' }
/** What an empty map says: that it waits for work, or that it takes in a chat that is under way. */
export type Hint = 'new' | 'talk'

declare module 'claude-code' {
  interface PluginState {
    'project-map': { tree: Board | null; live: Live | null; minute: number; open: Record<string, boolean>; closed: boolean; hint: Hint; told: boolean }
  }
}
