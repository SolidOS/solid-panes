import { afterEach, describe, expect, it, vi } from 'vitest'
import { sym } from 'rdflib'
import audioPane from '../../src/audio/audioPane'

describe('audio pane', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('shows an accessible error when the audio resource cannot be fetched', async () => {
    const pane = audioPane.render(
      sym('https://pod.example/audio/song.mp3'),
      {
        dom: document,
        session: {
          store: {
            findTypeURIs: () => ({ 'http://www.w3.org/2001/XMLSchema#audio': true }),
            any: () => null,
            each: () => [],
            holds: () => true,
            fetcher: {
              _fetch: vi.fn().mockRejectedValue(new Error('network failure')),
              load: vi.fn()
            }
          }
        }
      } as any
    )

    document.body.appendChild(pane)

    await vi.waitFor(() => {
      expect(pane.querySelector('solid-ui-error-state')).not.toBeNull()
    })
  })

  it('revokes audio object URLs when the pane is removed', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:https://pod.example/audio')
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL')
    const pane = audioPane.render(
      sym('https://pod.example/audio/song.mp3'),
      {
        dom: document,
        session: {
          store: {
            findTypeURIs: () => ({}),
            any: () => null,
            each: () => [],
            holds: () => true,
            fetcher: {
              _fetch: vi.fn().mockResolvedValue({
                blob: () => Promise.resolve(new Blob(['audio']))
              }),
              load: vi.fn()
            }
          }
        }
      } as any
    )

    document.body.appendChild(pane)
    await vi.waitFor(() => {
      expect(pane.querySelector('audio')).toHaveAttribute('src', 'blob:https://pod.example/audio')
    })
    expect(pane.querySelector('audio')).toHaveAttribute(
      'data-source-uri',
      'https://pod.example/audio/song.mp3'
    )

    pane.remove()
    await vi.waitFor(() => {
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:https://pod.example/audio')
    })
  })
})
