import React from 'react'
import {useNavigation} from '@react-navigation/native'
import WizardHeader from '../../components/WizardHeader'
import { usePostJobCancel } from './usePostJobCancel'

// Step 1 is really title + timing — the category is inferred later, so "Basics"
// rather than "Job type" (which implies a category picker that isn't there).
export const STEPS = ['Basics', 'Location', 'Details', 'Budget', 'Review']

// Post a job is a My Property flow: the shared WizardHeader in the property
// palette. Back from Step 2; Cancel always (asks first if anything changed);
// completed steps can be tapped to jump back.
export default function PostJobHeader({ currentStep, title, onBack, busy = false, extraChanges = false }) {
  const navigation=useNavigation()
  const cancel=usePostJobCancel({currentStep,busy,extraChanges})
  const routes=[navigation.getState().routeNames.includes('GuestPostJob')?'GuestPostJob':'PostJob','PostJobStep2Location','PostJobStep3Details','PostJobStep4Budget','PostJobStep5Review']
  return (
    <WizardHeader
      mode="property"
      flow="Post a job"
      title={title || 'Post a job'}
      step={currentStep}
      steps={STEPS}
      onBack={currentStep === 1 ? undefined : onBack}
      onCancel={cancel}
      onStepPress={i=>navigation.popTo(routes[i])}
      busy={busy}
      cancelHint={cancel.draft?'Save a private draft or discard it.':'Leaves without posting or saving. Asks first if you have made changes.'}
      draftStatus={cancel.draft?.active && (cancel.draft.conflict||cancel.draft.status?.startsWith('Draft not saved')) ? cancel.draft.status : null}
      onRetryDraft={()=>cancel.draft?.save('save',true)}
      onSaveExit={extraChanges?cancel:cancel.saveExit}
    />
  )
}
