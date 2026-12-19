import * as UI from 'solid-ui'
import { resolvePaneIcon, type PaneMenuPane } from 'solid-ui'
import type { DataBrowserContext } from 'pane-registry'
import type { NamedNode } from 'rdflib'
import personIcon from '../icons/person.svg'
import friendsIcon from '../icons/friends.svg'

type ExplorerPane = PaneMenuPane

export function getPaneIcon (
  pane: ExplorerPane | undefined,
  subject: NamedNode,
  context: DataBrowserContext
) {
  if (!pane) return undefined

  return resolvePaneIcon(pane, subject, context)
}

export async function getPaneItems (
  subject: NamedNode,
  context: DataBrowserContext,
  relevantPanes: ExplorerPane[],
  dispatchOpenPane: ((subject: NamedNode, paneName: string) => void) | undefined
) {
  if (typeof dispatchOpenPane !== 'function') return []

  return UI.preparePaneMenuItems({
    subject,
    context,
    panes: relevantPanes,
    iconOverrides: {
      profile: () => personIcon,
      social: () => friendsIcon
    },
    openPane: (paneSubject, paneName) => dispatchOpenPane(paneSubject, paneName)
  })
}
