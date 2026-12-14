import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-header'
import '~icons/lucide/x'
import { solidLogicSingleton } from 'solid-logic'
import { login, ns } from 'solid-ui'
import { sym, type NamedNode } from 'rdflib'
import './workspaceDialog.css'

type WorkspaceDialogOptions = {
  dom: HTMLDocument
  appPathSegment: string
  initializeNewInstanceAtDestination: (destination: NamedNode, noIndexHTML?: boolean) => void
}

export function showWorkspaceDialog (options: WorkspaceDialogOptions): void {
  const { dom, appPathSegment, initializeNewInstanceAtDestination } = options
  const dialog = dom.createElement('solid-ui-dialog')
  dialog.setAttribute('title', 'Make new Scheduler')

  const closeDialog = () => {
    workspaceLabelObserver?.disconnect()
    const nativeDialog = dialog.shadowRoot?.querySelector('dialog')
    if (nativeDialog?.open) nativeDialog.close()
    dialog.remove()
  }

  const header = dom.createElement('solid-ui-dialog-header')
  header.setAttribute('slot', 'header')
  const heading = dom.createElement('h2')
  heading.textContent = 'Make new Scheduler'
  const close = dom.createElement('solid-ui-button')
  close.setAttribute('variant', 'ghost')
  close.setAttribute('type', 'button')
  close.setAttribute('aria-label', 'Close Make new Scheduler dialog')
  const closeIcon = dom.createElement('icon-lucide-x')
  closeIcon.setAttribute('slot', 'icon')
  close.appendChild(closeIcon)
  close.addEventListener('click', closeDialog)
  header.append(heading, close)

  const content = dom.createElement('solid-ui-dialog-content')
  const workspacePicker = login.selectWorkspace(
    dom,
    { noun: 'scheduler', appPathSegment },
    (workspace: string | null, newBase: string) => {
      closeDialog()
      initializeNewInstanceAtDestination(sym(workspace || newBase), true)
    }
  )
  workspacePicker.classList.add('schedule-workspace-picker')
  workspacePicker
    .querySelectorAll<HTMLInputElement>('input[type="text"]')
    .forEach(input => input.classList.add('schedule-workspace-picker-input'))

  const updateWorkspaceLabels = () => {
    workspacePicker.querySelectorAll<HTMLTableRowElement>('tr').forEach(row => {
      const workspaceUri = (row as HTMLTableRowElement & { target?: string }).target
      if (!workspaceUri) return

      const workspaceCell = Array.from(row.cells).find(cell => cell.style.backgroundColor)
      workspaceCell?.classList.add('schedule-workspace-name')

      const labelCell = Array.from(row.cells).find(cell => cell.textContent?.includes('prefs.ttl#'))
      if (!labelCell) return

      const workspace = sym(workspaceUri)
      const uriPrefix = solidLogicSingleton.store.any(workspace, ns.space('uriPrefix'))
      const prefix = uriPrefix?.value || workspaceUri
      const path = prefix.split('#')[0].split('?')[0].split('/').filter(Boolean)
      const label = decodeURIComponent(path[path.length - 1] || workspaceUri.split('#').pop() || 'Workspace')
        .replace(/[-_]+/g, ' ')
        .replace(/^\w/, character => character.toUpperCase())
      labelCell.textContent = label
    })
  }

  const workspaceLabelObserver = new MutationObserver(updateWorkspaceLabels)
  workspaceLabelObserver.observe(workspacePicker, { childList: true, subtree: true })
  updateWorkspaceLabels()
  content.appendChild(workspacePicker)

  dialog.append(header, content)
  dom.body.appendChild(dialog)
  const { updateComplete } = dialog as HTMLElement & { updateComplete: Promise<unknown> }
  updateComplete.then(() => {
    dialog.shadowRoot?.querySelector('dialog')?.addEventListener('close', closeDialog, { once: true })
  })
}
