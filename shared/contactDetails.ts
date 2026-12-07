// Phone numbers and email addresses inside free text. Shared by the AI
// connector (which redacts them) and the public Q&A warning on jobs (which
// asks before posting them). Prices, dates, times, quantities and ids must not
// match; see tests/contact-details.test.mjs and tests/ai-connector.test.mjs.

export const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g
// NZ phone numbers: mobiles (02x), landlines (03-09), 0800/0508, and +64 / 0064
// forms, with optional brackets around the area code.
export const PHONE = /(?<![\w$-])(?:(?:\+64|0064)[\s.-]?\(?0?|\(?0)(?:2\d|[3-79])\)?[\s.-]?\d{3,4}[\s.-]?\d{3,5}(?![\w-])/g
export const FREEPHONE = /(?<![\w$-])0(?:800|508)[\s.-]?\d{3}[\s.-]?\d{3,4}(?![\w-])/g

// The checks below are looser and only used to warn, never to redact.

// Digits typed one or two at a time ("0 2 1 1 2 3 4 5 6 7"). A run counts only
// when, with the separators taken out, it is a whole NZ number.
const DIGIT_RUN = /(?<![\w$.,/:-])(\+\s?)?\d(?:[ .-]?\d){8,12}(?![\w/:-]|[.,]\d)/g
const NZ_NUMBER = /^0(?:2\d{7,9}|[34679]\d{7}|(?:800|508)\d{6,7})$/

// "sam at farm dot co dot nz", "sam [at] farm [dot] nz": only the whole shape of
// an address, so a stray "at" or "dot" in a sentence doesn't count.
const AT = String.raw`(?:\s*@\s*|\s*[[(]\s*at\s*[\])]\s*|\s+at\s+)`
const DOT = String.raw`(?:\.|\s*[[(]\s*dot\s*[\])]\s*|\s+dot\s+)`
const DISGUISED_EMAIL = new RegExp(String.raw`[A-Za-z0-9._%+-]+${AT}[A-Za-z0-9-]+(?:${DOT}[A-Za-z0-9-]+)*?${DOT}(?:com|co|nz|net|org)(?![\w-])`, 'i')

function spacedPhone(text: string) {
  for (const match of text.matchAll(DIGIT_RUN)) {
    let digits = match[0].replace(/\D/g, '')
    if (digits.startsWith('0064')) digits = '0' + digits.slice(4)
    else if (match[1] && digits.startsWith('64')) digits = '0' + digits.slice(2)
    if (NZ_NUMBER.test(digits)) return true
  }
  return false
}

export type ContactDetails = { phone: boolean; email: boolean }

export function findContactDetails(text: unknown): ContactDetails {
  const value = String(text ?? '')
  return {
    phone: value.search(PHONE) >= 0 || value.search(FREEPHONE) >= 0 || spacedPhone(value),
    email: value.search(EMAIL) >= 0 || DISGUISED_EMAIL.test(value),
  }
}

// What the warning logs: the kinds found, never the text or the details.
export function contactKinds(found: ContactDetails): ('phone' | 'email')[] {
  return [...(found.phone ? ['phone' as const] : []), ...(found.email ? ['email' as const] : [])]
}

export const CONTACT_WARNING = {
  title: 'This is public',
  body: "It looks like you've included a phone number or email address. Questions and answers can be seen by anyone viewing this job. To share contact details privately, use Message instead.",
  edit: 'Edit',
  post: { question: 'Post anyway', answer: 'Post answer anyway' },
  event: 'contact_details_warning',
} as const
