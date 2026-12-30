// Notification type → semantic icon key. Shared by the Expo app and
// provider-web so both pick the same picture for the same notice; each
// platform maps the key onto its own icon set (Ionicons in the app via
// src/lib/notifications.js, lucide in provider-web).

export type NotificationIconKey =
  | 'briefcase' | 'cash' | 'invite' | 'trophy' | 'declined' | 'alert' | 'bell'
  | 'done' | 'done-all' | 'star' | 'question' | 'chat' | 'document'
  | 'bookmark' | 'calendar' | 'car' | 'card' | 'pricetag'

export const NOTIFICATION_ICON_KEYS: Record<string, NotificationIconKey> = {
  new_booking:                     'briefcase',
  new_bid:                         'cash',
  bid_updated:                     'cash',
  bid_withdrawn:                   'alert',
  new_job_invite:                  'invite',
  referral_received:               'invite',
  referral_suggested:              'invite',
  referral_joined:                 'invite',
  referral_hired:                  'trophy',
  bid_accepted:                    'trophy',
  bid_rejected:                    'declined',
  job_cancelled:                   'alert',
  job_reopened:                    'alert',
  job_paused: 'alert',
  job_availability_request: 'alert',
  job_ready:                       'bell',
  job_completed:                   'done',
  review_received:                 'star',
  new_question:                    'question',
  question_asked:                  'question',
  question_answered:               'chat',
  new_message:                     'chat',
  service_quote_sent:              'document',
  service_quote_accepted:          'trophy',
  booking_confirmed:               'done',
  booking_declined:                'declined',
  booking_cancelled:               'alert',
  service_booking_withdrawn:       'alert',
  booking_ready:                   'bell',
  opportunity_match:               'briefcase',
  opportunity_digest:              'briefcase',
  saved_interest_match:            'bookmark',
  saved_interest_digest:           'bookmark',
  business_daily:                  'calendar',
  property_weekly:                 'calendar',
  maintenance_reminder:            'calendar',
  property_inbox:                  'calendar',
  availability_check:              'calendar',
  arrival_window_confirmed:        'calendar',
  running_late:                    'car',
  work_completion_due:             'done-all',
  booking_completed:               'done',
  booking_cancellation_requested:  'alert',
  payment_details_sent:            'card',
  booking_payment_requested:       'card',
  booking_payment_sent:            'done-all',
  payment_marked_sent:             'done-all',
  payment_sorted:                  'done-all',
  payment_received:                'done-all',
  payment_received_undone:         'card',
  agreed_price_set:                'pricetag',
  payment_unsorted:                'card',
  job_confirmed:                   'done',
}

export function notificationIconKey(type: unknown): NotificationIconKey {
  return (typeof type === 'string' && NOTIFICATION_ICON_KEYS[type]) || 'bell'
}
