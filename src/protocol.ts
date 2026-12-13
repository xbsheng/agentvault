export type Action =
  | 'home'
  | 'discover'
  | 'enroll'
  | 'remove'
  | 'add'
  | 'backup'
  | 'history'
  | 'preview'
  | 'confirm'
  | 'skills'
  | 'publish'
  | 'devices'
  | 'packages'
  | 'import'
  | 'detail'
export type Input = {
  action: Action
  bot?: string
  roots?: string[]
  version?: string
  repo?: string
  device?: string
  skill?: string
  token?: string
  paths?: string[]
  review?: boolean
  forget?: boolean
  index?: number
  page?: number
}
export type Item = { path: string; kind: string; memory: boolean }
export type Output = {
  candidates?: string[]
  limited?: boolean
  invalid?: boolean
  lines?: { sign: string; text: string }[]
  message: string
  roots?: string[]
  device?: string
  base?: string
  options?: string[]
  items?: Item[]
  token?: string
  text?: string
  pages?: number
  error?: boolean
}
declare module 'orca' {
  interface PluginRequests {
    vault: { input: Input; output: Output }
  }
}
