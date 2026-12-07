import { describe, expect, it } from 'vitest'
import { graph, namedNode } from 'rdflib'
import { RDFXMLPane } from '../../src/RDFXMLPane'
import { n3Pane } from '../../src/n3Pane'
import EditorCard from '../../src/components/editor-card/EditorCard'

function renderPane (pane: typeof RDFXMLPane | typeof n3Pane) {
  const store = graph()
  const subject = namedNode('https://pod.example/card')
  store.add(subject, namedNode('https://pod.example/name'), namedNode('https://pod.example/name'))
  const context = {
    dom: document,
    session: { store }
  } as any

  return pane.render(subject, context).querySelector('solid-panes-editor-card') as HTMLElement & {
    contentType?: string
    accessibilityLabel?: string
    accessibilityDescription?: string
  }
}

describe('RDF serialization panes', () => {
  it('labels generated RDF/XML as a read-only serialization for the resource', () => {
    const source = renderPane(RDFXMLPane)

    expect(source.contentType).toBe('application/rdf+xml')
    expect(source.accessibilityLabel).toBe('Generated RDF/XML for https://pod.example/card')
    expect(source.accessibilityDescription)
      .toBe('Generated RDF/XML serialization. This content is read-only.')
  })

  it('labels generated N3 as a read-only serialization for the resource', () => {
    const source = renderPane(n3Pane)

    expect(source.contentType).toBe('text/n3')
    expect(source.accessibilityLabel).toBe('Generated N3 for https://pod.example/card')
    expect(source.accessibilityDescription)
      .toBe('Generated N3 serialization. This content is read-only.')
  })

  it('associates editor initialization errors with the editor region', async () => {
    const card = document.createElement('solid-panes-editor-card') as EditorCard & HTMLElement
    card.accessibilityLabel = 'Generated N3 for the resource'
    document.body.appendChild(card)
    ;(card as EditorCard & { _editorError: string })._editorError = 'Initialization failed'
    await card.updateComplete

    const region = card.shadowRoot?.querySelector('section')
    const error = card.shadowRoot?.querySelector('solid-ui-error-state')
    expect(region).toHaveAttribute('aria-describedby', error?.id)
  })
})
