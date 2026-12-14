import { authn } from 'solid-logic'
import { ns, pad, widgets } from 'solid-ui'
import { NamedNode, Store } from 'rdflib'

type ParticipationTable = HTMLTableElement & {
  refresh?: () => void
}

function removeDuplicateParticipantRows (
  table: ParticipationTable,
  store: Store
) {
  const seen = new Set<string>()
  for (const row of Array.from(table.children)) {
    const participation = (row as any).subject as NamedNode | undefined
    const participant = participation
      ? store.any(participation, ns.wf('participant'))
      : undefined
    if (!participant) continue
    if (seen.has(participant.value)) {
      row.remove()
    } else {
      seen.add(participant.value)
    }
  }
}

export function managePadParticipation (
  dom: Document,
  container: HTMLDivElement,
  padDoc: NamedNode,
  subject: NamedNode,
  me: NamedNode,
  options: Record<string, unknown>,
  store: Store
) {
  const table = pad.renderParticipants(
    dom,
    dom.createElement('table'),
    padDoc,
    subject,
    me,
    options
  ) as ParticipationTable
  container.appendChild(table)

  const originalRefresh = table.refresh
  table.refresh = () => {
    originalRefresh?.()
    removeDuplicateParticipantRows(table, store)
  }
  removeDuplicateParticipantRows(table, store)

  const currentUser = authn.currentUser()
  const existing = currentUser
    ? store
      .each(subject, ns.wf('participation'))
      .filter(participation =>
        store.holds(participation, ns.wf('participant'), currentUser)
      )
    : []

  if (existing.length <= 1) {
    try {
      pad.recordParticipation(subject, padDoc, table)
    } catch (error) {
      container.appendChild(
        widgets.errorMessageBlock(
          dom,
          'Error recording your participation: ' + error,
          'pink'
        )
      )
    }
  }

  return table
}
