import { afterEach, describe, expect, it } from 'vitest'
import {
  alertDialog,
  closeSharedDialog,
  openInputDialog,
  setSharedDialogSavingState
} from '../../src/components/profile-heading/editor/ui/dialog'

afterEach(() => {
  closeSharedDialog()
  document.body.replaceChildren()
  document.documentElement.style.overflow = ''
  document.body.style.overflow = ''
})

describe('shared dialog lifecycle', () => {
  it('settles a programmatically closed dialog and restores scrolling', async () => {
    const result = alertDialog('Message', 'Title', document)

    expect(document.documentElement.style.overflow).toBe('hidden')
    closeSharedDialog()

    await expect(result).resolves.toBeNull()
    expect(document.documentElement.style.overflow).toBe('')
    expect(document.body.style.overflow).toBe('')
  })

  it('settles the previous caller when a dialog is reopened', async () => {
    const first = alertDialog('First', 'First', document)
    const second = alertDialog('Second', 'Second', document)

    await expect(first).resolves.toBeNull()
    closeSharedDialog()
    await expect(second).resolves.toBeNull()
  })

  it('does not let an old input dialog cleanup reset its replacement', async () => {
    const firstForm = document.createElement('form')
    const first = openInputDialog({
      title: 'First',
      dom: document,
      form: firstForm
    })
    const secondForm = document.createElement('form')
    const second = openInputDialog({
      title: 'Second',
      dom: document,
      form: secondForm,
      hideFooterButtons: true
    })

    setSharedDialogSavingState(document, true)
    await expect(first).resolves.toBeNull()

    const dialog = document.querySelector<HTMLDialogElement>('#profile-modal')!
    const buttons = document.querySelector<HTMLElement>('#modal-buttons')!
    expect(buttons.hidden).toBe(true)
    expect(dialog.getAttribute('aria-busy')).toBe('true')

    closeSharedDialog()
    await expect(second).resolves.toBeNull()
  })
})
