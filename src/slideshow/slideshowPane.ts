/*   slideshow Pane
 **
 */
import { ns, icons, widgets } from 'solid-ui'
import { solidLogicSingleton } from 'solid-logic'
import type { DataBrowserContext } from 'pane-registry'
import type { LiveStore, NamedNode } from 'rdflib'

import makeBSS from '@solid/better-simple-slideshow'
import './slideshowPane.css'

let slideshowId = 0

type SlideshowStore = LiveStore & {
  fetcher: {
    _fetch: (uri: string) => Promise<Response>
  }
}

type SlideshowPane = {
  icon: string
  name: string
  audience: NamedNode[]
  label: (subject: NamedNode, context: DataBrowserContext) => string | null
  render: (subject: NamedNode, context: DataBrowserContext) => HTMLDivElement
}

function getImageContents (subject: NamedNode, store: SlideshowStore): NamedNode[] {
  if (!solidLogicSingleton.resource.isContainer(subject)) return []

  const contents = store.each(subject, ns.ldp('contains'))
  return contents.filter((file): file is NamedNode => {
    const namedFile = file as NamedNode
    return typeof namedFile.uri === 'string' && solidLogicSingleton.resource.isImage(namedFile)
  })
}

export const slideshowPane: SlideshowPane = {
  icon: icons.iconBase + 'noun_138712.svg',

  name: 'slideshow',

  audience: [ns.solid('PowerUser')],

  // Does the subject deserve an slideshow pane?
  label: function (subject: NamedNode, context: DataBrowserContext): string | null {
    const store = context.session.store as SlideshowStore
    if (solidLogicSingleton.resource.isContainer(subject)) {
      const images = getImageContents(subject, store)
      return images.length > 0 ? 'Slideshow' : null
    }
    return null
  },

  // See https://github.com/leemark/better-simple-slideshow
  // and follow instructions there
  render: function (subject: NamedNode, context: DataBrowserContext): HTMLDivElement {
    const dom = context.dom
    const styleSheet =
      'https://leemark.github.io/better-simple-slideshow/css/simple-slideshow-styles.css'
    widgets.addStyleSheet(dom, styleSheet)

    const store = context.session.store as SlideshowStore
    const div = dom.createElement('div')
    const id = `slideshow-${++slideshowId}`
    div.id = id
    div.setAttribute('class', 'bss-slides')

    const images = [...new Map(
      getImageContents(subject, store).map(image => [image.uri, image])
    ).values()]
    // @@ Ideally: sort by embedded time of image
    images.sort((left, right) => left.uri.localeCompare(right.uri))
    const objectUrls = new Set<string>()
    let disposed = false
    for (let i = 0; i < images.length; i++) {
      const figure = div.appendChild(dom.createElement('figure'))
      const img = figure.appendChild(dom.createElement('img'))

      // get image with authenticated fetch
      const image = images[i]
      store.fetcher._fetch(image.uri)
        .then(response => response.blob())
        .then(myBlob => {
          if (disposed) return
          const objectURL = URL.createObjectURL(myBlob)
          objectUrls.add(objectURL)
          img.setAttribute('src', objectURL)
        })
        .catch(() => {
          if (disposed) return
          const error = dom.createElement('solid-ui-error-state')
          error.setAttribute('title', 'Unable to load slideshow image')
          error.setAttribute('message', `Unable to load ${image.uri}`)
          figure.appendChild(error)
        })
      img.className = 'slideshow-pane-image'
      img.alt = image.uri
      figure.appendChild(dom.createElement('figcaption'))
    }
    const options = { dom }

    const view = dom.defaultView
    if (!view) return div

    const frame = view.requestAnimationFrame(function () {
      if (disposed) return
      makeBSS(`#${id}`, options)
    })
    const observer = new MutationObserver(records => {
      const removed = records.some(record => Array.from(record.removedNodes)
        .some(node => node === div || node.contains(div)))
      if (div.isConnected || !removed) return
      disposed = true
      view.cancelAnimationFrame?.(frame)
      objectUrls.forEach(url => URL.revokeObjectURL(url))
      objectUrls.clear()
      observer.disconnect()
    })
    const observationRoot = dom.body ?? dom.documentElement
    if (observationRoot) observer.observe(observationRoot, { childList: true, subtree: true })

    return div
  }
}

// ends
