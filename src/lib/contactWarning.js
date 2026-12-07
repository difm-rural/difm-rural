import { Alert, Platform } from 'react-native'
import { CONTACT_WARNING, contactKinds, findContactDetails } from '../../shared/contactDetails'
import { trackEvent } from './analytics'

// Warn, never block: resolves true to post, false to go back and edit. Only the
// kinds found are logged, never the text or the details themselves.
export function confirmContactDetails(text, { context, jobId }) {
  const kinds = contactKinds(findContactDetails(text))
  if (!kinds.length) return Promise.resolve(true)
  const log = action => trackEvent(CONTACT_WARNING.event, { context, job_id: jobId, kinds, action, platform: Platform.OS })
  log('shown')
  return new Promise(resolve => {
    let answered = false
    const choose = post => { if (answered) return; answered = true; log(post ? 'post' : 'edit'); resolve(post) }
    Alert.alert(CONTACT_WARNING.title, CONTACT_WARNING.body, [
      { text: CONTACT_WARNING.edit, style: 'cancel', onPress: () => choose(false) },
      { text: CONTACT_WARNING.post[context], onPress: () => choose(true) },
    ], { cancelable: true, onDismiss: () => choose(false) })
  })
}
