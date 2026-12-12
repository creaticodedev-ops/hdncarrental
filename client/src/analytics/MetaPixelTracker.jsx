import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { initMetaPixel, trackPageView } from './metaPixel'

/**
 * Meta Pixel SPA tracker. Mount once inside <BrowserRouter> (see App.jsx).
 * - Subscribes to the marketing-consent store and binds tel / mailto / WhatsApp click capture.
 * - Sends one PageView per pathname change (query-string-only changes are ignored).
 * Renders nothing and loads nothing from Meta until consent is granted.
 */
const MetaPixelTracker = () => {
  const { pathname } = useLocation()

  useEffect(() => initMetaPixel(), [])

  useEffect(() => {
    trackPageView(pathname)
  }, [pathname])

  return null
}

export default MetaPixelTracker
