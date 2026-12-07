import { afterEach, describe, expect, it } from 'vitest'
import { alertDialog, closeSharedDialog } from '../../src/components/profile-heading/editor/ui/dialog'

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
})
