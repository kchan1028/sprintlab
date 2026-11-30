export type BuiltInStatus = 'backlog' | 'ready' | 'in_progress' | 'review' | 'done'
export type CustomStatusId = `custom:${number}`
export type Status = BuiltInStatus | CustomStatusId

export interface CustomStatus {
  id: CustomStatusId
  name: string
  category: BuiltInStatus
}

export type Priority = 'low' | 'medium' | 'high' | 'critical'
export type WorkItemType = 'story' | 'bug'
export type SprintState = 'planned' | 'active' | 'completed'

/** ISO 8601 timestamp, e.g. 2026-11-14T10:00:00.000Z */
export type Timestamp = string
/** Calendar date, YYYY-MM-DD */
export type DateString = string

export interface Project {
  customStatuses?: CustomStatus[]
  boardStatusOrder?: Status[]
  id: string
  name: string
  description: string
  createdAt: Timestamp
  updatedAt: Timestamp
}

export interface Assignee {
  id: string
  name: string
}

export interface JiraField {
  name: string
  value: string
}

export interface WorkItem {
  id: string
  projectId: string
  type: WorkItemType
  title: string
  jiraIssueKey?: string
  /** Original CSV headers and values, including repeated columns. */
  jiraFields?: JiraField[]
  jiraAssignee?: string | null
  /** Replaced when a Jira CSV includes Comment columns. Omitted when that column is absent. */
  jiraComments?: string[]
  assigneeId?: string | null
  description: string
  priority: Priority
  acceptanceCriteria: string[]
  status: Status
  /** null means the item is in the backlog, not in a sprint */
  sprintId: string | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export interface Retro {
  wentWell: string
  toImprove: string
  actions: string
}

export interface Sprint {
  id: string
  projectId: string
  name: string
  goal: string
  startDate: DateString
  endDate: DateString
  state: SprintState
  review: string
  retro: Retro
}

export interface AppData {
  schemaVersion: number
  projects: Project[]
  assignees?: Assignee[]
  workItems: WorkItem[]
  sprints: Sprint[]
}
