import { describe, expect, it } from 'vitest'
import { graph, literal, namedNode } from 'rdflib'
import playlistPane from '../../src/playlist/playlistPane'

const playlistItem = namedNode('http://purl.org/ontology/pbo/core#playlist_item')
const indexPredicate = namedNode('http://purl.org/ontology/olo/core#index')

function renderPlaylist (mediaUri: string) {
  const store = graph()
  const subject = namedNode('https://pod.example/playlist#1')
  store.add(subject, playlistItem, namedNode(mediaUri))
  store.add(subject, indexPredicate, literal('1'))
  store.add(namedNode('https://pod.example/playlist#2'), indexPredicate, literal('2'))

  return playlistPane.render(subject, {
    dom: document,
    session: { store }
  } as any)
}

describe('playlist pane', () => {
  it('labels playlist images and navigation links', () => {
    const pane = renderPlaylist('https://pod.example/image.png')

    expect(pane.querySelector('img')).toHaveAttribute('alt', 'Playlist image')
    expect(pane.querySelector('a')).toHaveAttribute('aria-label', 'Previous playlist item')
    expect(pane.querySelectorAll('a')[1]).toHaveAttribute('aria-label', 'Next playlist item')
  })

  it('titles embedded playlist videos', () => {
    const pane = renderPlaylist('https://www.youtube.com/watch?v=abc123')

    expect(pane.querySelector('iframe')).toHaveAttribute('title', 'Playlist video')
  })
})
