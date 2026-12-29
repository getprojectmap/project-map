export type State = 'done' | 'now' | 'next' | 'you'
export type Step = { name: string; state: State; note: string }
export type Stage = Step & { pct: number; min: number; steps: Step[] }
export type Part = { part: string; tech: string; note: string }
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
}

declare module 'claude-code' {
  interface PluginState {
    'project-map': { tree: Board | null; minute: number; open: Record<string, boolean>; closed: boolean }
  }
}
