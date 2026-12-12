import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Fetcher, graph, literal, sym, UpdateManager } from 'rdflib'
import type { DataBrowserContext } from 'pane-registry'
import internalPane from '../../src/internal/internalPane'

vi.mock('solid-ui', async () => {
  const actual = await vi.importActual<typeof import('solid-ui')>('solid-ui')
  return {
    ...actual,
    showDialog: vi.fn((_component, config) => {
      queueMicrotask(() => config?.onClose?.(TestMessageDialog.confirmed))
      return {}
    })
  }
})

class TestMessageDialog extends HTMLElement {
  static confirmed = true

  title = ''
  message = ''
  confirmation = false

  open () {
    return Promise.resolve(this.confirmation ? TestMessageDialog.confirmed : false)
  }
}

function confirmDeletion (event: Event) {
  const dialog = (event as Event & { dialog: { closed: (result: boolean) => void } }).dialog
  queueMicrotask(() => dialog.closed(TestMessageDialog.confirmed))
}

beforeEach(() => {
  TestMessageDialog.confirmed = true
  document.body.replaceChildren()
  document.addEventListener('solid-ui:show-dialog', confirmDeletion)
})

afterEach(() => document.removeEventListener('solid-ui:show-dialog', confirmDeletion))

async function flushPromises () {
  await new Promise(resolve => setTimeout(resolve, 0))
}

describe('Under The Hood RDF bookkeeping', () => {
  it('keeps display-only statements out of the live store so the document can be unloaded', () => {
    const store = graph()
    const fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://example.test/file.ttl')
    const predicate = sym('https://example.test/title')
    store.add(subject, predicate, literal('A real file'), subject)
    const originalStatements = store.statementsMatching(subject).slice()
    const appendPropertyTRs = vi.fn()
    const context = {
      dom: document,
      session: {
        store,
        logic: { resource: { isProtectedResource: vi.fn().mockResolvedValue(false) } },
        paneRegistry: { byName: () => internalPane }
      },
      getOutliner: () => ({ appendPropertyTRs })
    } as unknown as DataBrowserContext

    internalPane.render(subject, context)
    internalPane.render(subject, context)

    const displayedStatements = appendPropertyTRs.mock.calls[0][1]
    expect(displayedStatements).toEqual(expect.arrayContaining([
      expect.objectContaining({
        predicate: sym('http://www.w3.org/2007/ont/link#uri'),
        object: subject
      })
    ]))
    const fragment = sym('https://example.test/file.ttl#part')
    internalPane.render(fragment, context)
    expect(appendPropertyTRs.mock.calls[4][1]).toEqual(expect.arrayContaining([
      expect.objectContaining({
        predicate: sym('http://www.w3.org/2007/ont/link#documentURI'),
        object: sym('https://example.test/file.ttl')
      })
    ]))
    expect(store.statementsMatching(subject)).toEqual(originalStatements)
    expect(store.statements).toEqual(originalStatements)
    expect(() => fetcher.unload(subject)).not.toThrow()
    expect(store.statementsMatching(subject)).toEqual([])
    expect(store.statements).toEqual([])
  })
})

describe('Under The Hood deletion', () => {
  async function renderDeletionPane (protectedResource: boolean | Promise<boolean> = false, waitForCheck = true) {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://example.test/file.ttl')
    const recursiveDelete = vi.fn(() => Promise.resolve())
    const appendPropertyTRs = vi.fn()
    const context = {
      dom: document,
      session: {
        store,
        logic: {
          resource: {
            isProtectedResource: vi.fn().mockReturnValue(Promise.resolve(protectedResource)),
            recursiveDelete
          }
        },
        paneRegistry: { byName: () => internalPane }
      },
      getOutliner: () => ({ appendPropertyTRs })
    } as unknown as DataBrowserContext

    const pane = internalPane.render(subject, context)
    document.body.appendChild(pane)
    if (waitForCheck) await flushPromises()
    const deleteButton = pane.querySelector('.internalPaneDeleteButton') as HTMLButtonElement
    return { subject, recursiveDelete, deleteButton, pane }
  }

  it('does not show deletion until the protection check completes', async () => {
    let resolveProtection: (value: boolean) => void = () => {}
    const protection = new Promise<boolean>(resolve => { resolveProtection = resolve })
    const { pane } = await renderDeletionPane(protection, false)
    expect(pane.querySelector('.internalPaneDeleteButton')).toBeNull()

    resolveProtection(false)
    await flushPromises()
    expect(pane.querySelector('.internalPaneDeleteButton')).not.toBeNull()
  })

  it('does not offer deletion for a protected resource', async () => {
    const { deleteButton } = await renderDeletionPane(true)

    expect(deleteButton).toBeNull()
  })

  it('deletes the resource once and emits the success event after confirmation', async () => {
    const { subject, recursiveDelete, deleteButton } = await renderDeletionPane()
    const deleted = vi.fn()
    document.addEventListener('solid-resource-deleted', deleted)

    deleteButton.click()
    await flushPromises()
    expect(recursiveDelete).toHaveBeenCalledOnce()
    expect(recursiveDelete).toHaveBeenCalledWith(subject)
    expect(deleted).toHaveBeenCalledOnce()
    expect(deleted).toHaveBeenCalledWith(expect.objectContaining({
      detail: { resource: subject }
    }))
    expect(deleteButton.disabled).toBe(false)

    document.removeEventListener('solid-resource-deleted', deleted)
  })

  it('does not delete when cancellation is selected', async () => {
    TestMessageDialog.confirmed = false
    const { recursiveDelete, deleteButton } = await renderDeletionPane()

    deleteButton.click()
    await flushPromises()

    expect(recursiveDelete).not.toHaveBeenCalled()
    expect(deleteButton.disabled).toBe(false)
  })

  it('shows an error dialog without emitting success when deletion fails', async () => {
    const { recursiveDelete, deleteButton } = await renderDeletionPane()
    const error = new Error('delete failed')
    recursiveDelete.mockRejectedValueOnce(error)
    const deleted = vi.fn()
    document.addEventListener('solid-resource-deleted', deleted)

    deleteButton.click()
    await flushPromises()

    expect(recursiveDelete).toHaveBeenCalledOnce()
    expect(deleted).not.toHaveBeenCalled()
    const { showDialog } = await import('solid-ui')
    const { default: MessageDialog } = await import('solid-ui/components/message-dialog')
    expect(showDialog).toHaveBeenCalledWith(MessageDialog, expect.objectContaining({
      props: expect.objectContaining({
        title: 'Unable to delete resource',
        message: expect.stringContaining('delete failed')
      })
    }))
    expect(deleteButton.disabled).toBe(false)

    document.removeEventListener('solid-resource-deleted', deleted)
  })

  it('prevents a second deletion request while the first is pending', async () => {
    let resolveDelete: (() => void) | undefined
    const deletion = new Promise<void>(resolve => {
      resolveDelete = resolve
    })
    const { recursiveDelete, deleteButton } = await renderDeletionPane()
    recursiveDelete.mockReturnValueOnce(deletion)

    deleteButton.click()
    await flushPromises()
    expect(deleteButton.disabled).toBe(true)

    deleteButton.click()
    expect(recursiveDelete).toHaveBeenCalledOnce()

    resolveDelete!()
    await deletion
    await flushPromises()
    expect(deleteButton.disabled).toBe(false)
  })
})
