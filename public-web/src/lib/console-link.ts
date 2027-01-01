import { consoleOrigin } from '../../../shared/consoleOrigin'

export function consoleLink(destination = '/') {
  const safe = destination.startsWith('/') && !destination.startsWith('//') && !/[\\\u0000-\u001f]/.test(destination) ? destination : '/'
  return consoleOrigin() + '/login?next=' + encodeURIComponent(safe)
}
