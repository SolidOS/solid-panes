/*   Playlist Pane
 **
 **  This pane allows playlists and playlists slots to be viewed
 **  seeAlso: http://smiy.sourceforge.net/pbo/spec/playbackontology.html
 */
import { icons, ns, widgets } from 'solid-ui'
import { sym } from 'rdflib'
import type { DataBrowserContext } from 'pane-registry'
import type { NamedNode } from 'rdflib'
import './playlistPane.css'

type PlaylistPane = {
  icon: string
  name: string
  audience: NamedNode[]
  label: (subject: NamedNode, context: DataBrowserContext) => string | null
  render: (subject: NamedNode, context: DataBrowserContext) => HTMLDivElement
}

type VideoSource = {
  youtube?: RegExpMatchArray
  vimeo?: RegExpMatchArray
  dailymotion?: RegExpMatchArray
  vk?: RegExpMatchArray
  html5?: boolean
} | undefined

const playlistPane: PlaylistPane = {
  icon: icons.iconBase + 'noun_1619.svg',

  name: 'playlistSlot',

  audience: [ns.solid('PowerUser')],

  label: function (subject: NamedNode, context: DataBrowserContext) {
    const kb = context.session.store

    if (
      !kb.anyStatementMatching(
        subject,
        ns.rdf('type'),
        kb.sym('http://purl.org/ontology/pbo/core#PlaylistSlot')
      )
    ) {
      return null
    }

    return 'Playlist Slot'
  },

  render: function (subject: NamedNode, context: DataBrowserContext) {
    const myDocument = context.dom
    function isVideo (src: string | null): VideoSource {
      if (!src) {
        return {
          html5: true
        }
      }

      const youtube = src.match(
        /\/\/(?:www\.)?youtu(?:\.be|be\.com)\/(?:watch\?v=|embed\/)?([a-z0-9\-_%]+)/i
      )
      const vimeo = src.match(/\/\/(?:www\.)?vimeo.com\/([0-9a-z\-_]+)/i)
      const dailymotion = src.match(/\/\/(?:www\.)?dai.ly\/([0-9a-z\-_]+)/i)
      const vk = src.match(
        /\/\/(?:www\.)?(?:vk\.com|vkontakte\.ru)\/(?:video_ext\.php\?)(.*)/i
      )

      if (youtube) {
        return {
          youtube
        }
      } else if (vimeo) {
        return {
          vimeo
        }
      } else if (dailymotion) {
        return {
          dailymotion
        }
      } else if (vk) {
        return {
          vk
        }
      }
    }

    const link = function (contents: Node, uri: string): HTMLAnchorElement {
      const a = myDocument.createElement('a')
      a.setAttribute('href', uri)
      a.appendChild(contents)
      a.addEventListener('click', widgets.openHrefInOutlineMode, true)
      return a
    }

    const text = function (str: string) {
      return myDocument.createTextNode(str)
    }

    const kb = context.session.store
    const obj = kb.any(
      subject,
      sym('http://purl.org/ontology/pbo/core#playlist_item')
    )
    if (!obj || obj.termType !== 'NamedNode') {
      return myDocument.createElement('div')
    }
    const item = obj as NamedNode
    const indexNode = kb.any(
      subject,
      sym('http://purl.org/ontology/olo/core#index')
    )

    let uri = item.uri
    const video = isVideo(uri)

    const div = myDocument.createElement('div')
    let img
    if (video && video.youtube) {
      uri = uri.replace('watch?v=', 'embed/')
      div.setAttribute('class', 'imageView')
      img = myDocument.createElement('IFRAME')
      img.setAttribute('src', uri)
      img.setAttribute('title', 'Playlist video')
      img.setAttribute('frameborder', 0)
      img.setAttribute('class', 'playlist-pane__video')
      img.setAttribute('allowfullscreen', 'true')
    } else {
      div.setAttribute('class', 'imageView')
      img = myDocument.createElement('IMG')
      img.setAttribute('src', item.value)
      img.setAttribute('alt', 'Playlist image')
      img.setAttribute('class', 'playlist-pane__image')
    }

    let descDiv
    if (indexNode) {
      const sl = kb.statementsMatching(
        null,
        sym('http://purl.org/ontology/olo/core#index')
      )
      const slots: number[] = []
      for (let i = 0; i < sl.length; i++) {
        if (sl[i]) {
          slots.push(parseInt(sl[i].object.value, 10))
        }
      }

      const index = parseInt(indexNode.value, 10)
      descDiv = myDocument.createElement('div')

      const pIndex =
        slots[(slots.indexOf(index) - 1 + slots.length) % slots.length]
      const nIndex =
        slots[(slots.indexOf(index) + 1 + slots.length) % slots.length]

      const prev = link(text('<<'), subject.uri.split('#')[0] + '#' + pIndex)
      prev.setAttribute('aria-label', 'Previous playlist item')

      descDiv.appendChild(prev)

      const indexDiv = myDocument.createElement('span')
      indexDiv.innerHTML = ' Playlist slot : ' + index + ' '

      descDiv.appendChild(indexDiv)

      const next = link(text('>>'), subject.uri.split('#')[0] + '#' + nIndex)
      next.setAttribute('aria-label', 'Next playlist item')
      descDiv.appendChild(next)
    }

    const tr = myDocument.createElement('TR') // why need tr?
    tr.appendChild(img)
    if (descDiv) {
      tr.appendChild(descDiv)
    }
    div.appendChild(tr)
    return div
  }
}

export default playlistPane

// ends
