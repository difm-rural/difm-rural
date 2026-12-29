import {quoteRequests} from '../../shared/offers'
import React, { useCallback, useRef, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  AppState,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as ImagePicker from 'expo-image-picker'
import { uploadPhoto } from '../lib/photoThumbs'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'
import Icon from '../components/Icon'
import { KindTag } from '../components/SideHeader'
import EnquiryPersonCard from '../components/EnquiryPersonCard'
import { getCurrentLocation, reverseGeocode } from '../lib/location'
import { markNotificationsReadFor } from '../lib/notifications'
import { chatEventText } from '../../shared/chatEvents'
import { BOOKING_CHAT_CLOSED_TEXT, CHAT_CLOSED_TEXT, bookingChatClosed, bookingPaymentMarkedAt, jobChatClosed } from '../../shared/chatWindow'

function parseSpecialMessage(content) {
  try {
    const parsed = JSON.parse(content)
    if (parsed.type === 'location' || parsed.type === 'photo') return parsed
    return null
  } catch {
    return null
  }
}

export default function ChatScreen({ route, navigation }) {
  const insets = useSafeAreaInsets()
  const { jobId, bookingId, serviceId, jobTitle, otherUserId, otherUserName } = route.params
  const isServiceBookingChat = !!bookingId
  const isListingChat = !bookingId && !!serviceId
  const chatId = bookingId || serviceId || jobId
  const messageTable = isServiceBookingChat ? 'service_booking_messages' : 'messages'
  const idColumn = isServiceBookingChat ? 'booking_id' : isListingChat ? 'service_id' : 'job_id'
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [currentUserId, setCurrentUserId] = useState(null)
  const [jobStatus, setJobStatus] = useState(null)
  // Job chats stay open after completion (shared/chatWindow): these say when it ends.
  const [chatWindow, setChatWindow] = useState({ paymentReceivedAt: null, completedAt: null })
  const [jobInfo, setJobInfo] = useState(null)
  const flatListRef = useRef(null)
  const composer = useRef(null)
  const quoteHelp=route.params.quoteHelp && jobId && !isServiceBookingChat && !isListingChat &&
    jobStatus==='open' && currentUserId && currentUserId!==otherUserId && jobInfo?.requester_id===otherUserId

  const markChatNotificationsRead = through => through && AppState.currentState === 'active' && markNotificationsReadFor({
    through,
    bookingId,
    jobId,
    serviceId,
    senderId: otherUserId,
    type: 'new_message',
  })

  // A loaded list may still be in the background or scrolled to older messages.
  const visibleThrough = useRef(null)
  const acknowledge = useRef(null)
  const onVisible = useRef(({viewableItems}) => {
    const incoming = viewableItems.map(v => v.item).filter(m => m.sender_id === otherUserId)
    visibleThrough.current = incoming.map(m => m.created_at).sort().pop()
    acknowledge.current?.()
  }).current

  useFocusEffect(useCallback(() => {
    let channel
    let active = true

    let lastRead
    const foreground = AppState.addEventListener('change', state => {
      if (active && state === 'active') acknowledge.current?.()
    })

    async function setup() {
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (!active) return
      if (authError) throw authError
      if (!user || !chatId || !otherUserId) throw new Error('Please reopen this conversation after signing in.')
      setCurrentUserId(user.id)

      if (isServiceBookingChat) {
        const { data: bookingData } = await supabase
          .from('bookings')
          .select('status, requester_paid_at, payment_received_at, completed_at')
          .eq('id', bookingId)
          .single()
        setJobStatus(bookingData?.status || null)
        setChatWindow({ paymentReceivedAt: bookingPaymentMarkedAt(bookingData), completedAt: bookingData?.completed_at || null })
      } else if (!isListingChat) {
        // jobs_public masks location_name for anyone who isn't the owner or the
        // accepted provider — the requester still gets it for the share-address bar.
        const [{ data: jobData }, chatTimes] = await Promise.all([
          supabase
            .from('jobs_public')
            .select('status, requester_id, hide_exact_location, location_name, location_area, visibility')
            .eq('id', jobId)
            .single(),
          fetchJobChatWindow(),
        ])
        setJobStatus(jobData?.status || null)
        setJobInfo(jobData || null)
        setChatWindow(chatTimes)
      }
      if (!active) return
      // A listing (enquiry) chat has no job/booking lifecycle — nothing to fetch.

      // Stored newest-first to match the inverted FlatList (no per-render copy).
      // Jobs and listings can have several private threads. The subject alone isn't
      // the thread identity — constrain to the (me, otherUserId) participant pair.
      let query = supabase
        .from(messageTable)
        .select('*')
        .eq(idColumn, chatId)
      if (!isServiceBookingChat) {
        query = query.or(
          `and(sender_id.eq.${user.id},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${user.id})`
        )
      }
      const { data, error } = await query.order('created_at', { ascending: false })
      if (!active) return
      if (error) throw error

      setMessages((data || []).filter(m =>
        (m.sender_id === user.id && m.receiver_id === otherUserId) ||
        (m.sender_id === otherUserId && m.receiver_id === user.id)
      ))
      acknowledge.current = () => {
        const through = visibleThrough.current
        if (!active || !through || AppState.currentState !== 'active' || (lastRead && through <= lastRead)) return
        lastRead = through
        markChatNotificationsRead(through)
      }
      acknowledge.current()

      channel = supabase
        .channel(`${messageTable}-${chatId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: messageTable, filter: `${idColumn}=eq.${chatId}` },
          payload => {
            if (!active) return
            const m = payload.new
            if (!(
              (m.sender_id === user.id && m.receiver_id === otherUserId) ||
              (m.sender_id === otherUserId && m.receiver_id === user.id)
            )) return
            setMessages(prev => {
              if (prev.some(x => x.id === m.id)) return prev
              return [m, ...prev]
            })
          }
        )
      if (isServiceBookingChat) {
        channel.on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'bookings', filter: `id=eq.${bookingId}` },
            payload => {
              if (!active) return
              setJobStatus(payload.new?.status || null)
              setChatWindow({ paymentReceivedAt: bookingPaymentMarkedAt(payload.new), completedAt: payload.new?.completed_at || null })
            }
          )
      } else if (!isListingChat) {
        channel.on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'jobs', filter: `id=eq.${jobId}` },
            payload => {
              if (!active) return
              setJobStatus(payload.new?.status || null)
              fetchJobChatWindow().then(chatTimes => { if (active) setChatWindow(chatTimes) })
            }
          )
      }
      channel
        .subscribe()
    }

    setup().catch(error => {
      if (active) Alert.alert('Could not load messages', error.message || 'Check your connection and reopen the conversation.')
    })

    return () => {
      active = false
      acknowledge.current = null
      foreground.remove()
      if (channel) supabase.removeChannel(channel)
    }
  }, [chatId, messageTable, idColumn, isServiceBookingChat, isListingChat, otherUserId]))

  // When payment was marked received (accepted offer) and when the job was
  // completed: both participants can read these (base jobs is participants-only).
  async function fetchJobChatWindow() {
    const [{ data: bid }, { data: base }] = await Promise.all([
      supabase.from('bids').select('payment_sorted_at').eq('job_id', jobId).eq('status', 'accepted').maybeSingle(),
      supabase.from('jobs').select('completed_at').eq('id', jobId).maybeSingle(),
    ])
    return { paymentReceivedAt: bid?.payment_sorted_at || null, completedAt: base?.completed_at || null }
  }

  async function sendMessage() {
    const content = text.trim()
    if (!content) return

    if (isServiceBookingChat) {
      // Same window as job chats (shared/chatWindow): open after completion
      // until "I've paid" + CHAT_DAYS_AFTER_PAYMENT days.
      const { data: latestRecord } = await supabase
        .from('bookings')
        .select('status, requester_paid_at, payment_received_at, completed_at')
        .eq('id', chatId)
        .single()
      const bookingTimes = { paymentReceivedAt: bookingPaymentMarkedAt(latestRecord), completedAt: latestRecord?.completed_at || null }
      if (latestRecord?.status) setJobStatus(latestRecord.status)
      setChatWindow(bookingTimes)
      if (bookingChatClosed({ status: latestRecord?.status, ...bookingTimes })) {
        Alert.alert('Chat closed', BOOKING_CHAT_CLOSED_TEXT)
        return
      }
    } else if (!isListingChat) {
      // Completing a job doesn't close its chat; only the window after payment does.
      const [{ data: latestRecord }, chatTimes] = await Promise.all([
        supabase.from('jobs_public').select('status').eq('id', chatId).single(),
        fetchJobChatWindow(),
      ])
      if (latestRecord?.status) setJobStatus(latestRecord.status)
      setChatWindow(chatTimes)
      if (jobChatClosed({ status: latestRecord?.status, ...chatTimes })) {
        Alert.alert('Chat closed', CHAT_CLOSED_TEXT)
        return
      }
    }

    setText('')

    const { data, error } = await supabase
      .from(messageTable)
      .insert({ [idColumn]: chatId, sender_id: currentUserId, receiver_id: otherUserId, content })
      .select()
      .single()

    if (error) {
      Alert.alert('Something went wrong', error.message || 'Please try again', [{ text: 'OK' }])
      setText(content)
      return
    }

    if (data) {
      setMessages(prev => {
        if (prev.some(m => m.id === data.id)) return prev
        return [data, ...prev]
      })
    }
  }

  // Bookings: read-only once complete (unchanged). Jobs: open after completion
  // until payment received + CHAT_DAYS_AFTER_PAYMENT days (shared/chatWindow).
  const isChatClosed = isServiceBookingChat
    ? bookingChatClosed({ status: jobStatus, ...chatWindow })
    : !isListingChat && jobChatClosed({ status: jobStatus, ...chatWindow })

  // Inserts a message, appends the returned row to local state so the sender
  // sees it immediately (not just via realtime), and surfaces any error.
  async function insertChatMessage(content) {
    const { data, error } = await supabase
      .from(messageTable)
      .insert({ [idColumn]: chatId, sender_id: currentUserId, receiver_id: otherUserId, content })
      .select()
      .single()
    if (error) {
      Alert.alert('Could not send', error.message || 'Please try again', [{ text: 'OK' }])
      return false
    }
    if (data) {
      setMessages(prev => (prev.some(m => m.id === data.id) ? prev : [data, ...prev]))
    }
    return true
  }

  async function sendProgressPhoto() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow camera access to take photos.')
      return
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
    if (result.canceled) return

    if (jobInfo?.visibility === 'invite_only') {
      Alert.alert('Private job photos', 'The requester can add photos in the job gallery.')
      return
    }
    const coords  = await getCurrentLocation()
    // Under the sender's own folder — storage only allows uploads there.
    // 1600px JPEG + 400px thumbnail (shared/photos.ts).
    const path    = `${currentUserId}/${chatId}/progress_${Date.now()}.jpg`
    const { publicUrl } = await uploadPhoto(supabase, 'job-photos', path, result.assets[0])
    const photoUrl = publicUrl || ''

    // Don't send a local file:// uri the recipient can never load — fail clearly.
    if (!photoUrl) {
      Alert.alert('Photo not sent', 'The photo could not be uploaded. Please check your connection and try again.')
      return
    }

    let caption = '📷 Progress photo'
    if (coords) {
      const addr = await reverseGeocode(coords.latitude, coords.longitude)
      caption = `📍 Taken at ${addr}`

      const { data: { user } } = await supabase.auth.getUser()
      if (user && !isServiceBookingChat) {
        await supabase.from('job_checkins').insert({
          job_id:       jobId,
          user_id:      user.id,
          latitude:     coords.latitude,
          longitude:    coords.longitude,
          checkin_type: 'progress_photo',
          photo_url:    photoUrl,
        })
      }
    }

    const content = JSON.stringify({ type: 'photo', url: photoUrl, caption })
    await insertChatMessage(content)
  }

  function renderMessage({ item }) {
    const isMine   = item.sender_id === currentUserId
    const special  = parseSpecialMessage(item.content)
    const ts = new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const event = chatEventText(item.content, isMine, otherUserName, item.created_at)

    // Automatic note (e.g. payment marked sorted) — not something either person typed.
    if (event) {
      return (
        <View style={styles.eventRow} accessible accessibilityLabel={`${event}, ${ts}`}>
          <Text style={styles.eventText}>{event} · {ts}</Text>
        </View>
      )
    }

    if (special?.type === 'location') {
      return (
        <View style={[styles.bubbleWrapper, isMine ? styles.myWrapper : styles.theirWrapper]}>
          <View style={[styles.bubble, isMine ? styles.myBubble : styles.theirBubble]}>
            <Text style={[styles.bubbleText, isMine ? styles.myText : styles.theirText]}>
              {special.text || 'Shared location'}
            </Text>
            <Text style={[styles.timestamp, isMine ? styles.myTimestamp : styles.theirTimestamp]}>
              {ts}
            </Text>
          </View>
        </View>
      )
    }

    if (special?.type === 'photo') {
      return (
        <View style={[styles.bubbleWrapper, isMine ? styles.myWrapper : styles.theirWrapper]}>
          <View style={[styles.bubble, styles.photoBubble, isMine ? styles.myBubble : styles.theirBubble]}>
            {special.url ? (
              <Image source={{ uri: special.url }} style={styles.photoMsgImg} resizeMode="cover" />
            ) : null}
            <View style={styles.mapBubbleFooter}>
              <Text style={[styles.bubbleText, { fontSize: 12 }, isMine ? styles.myText : styles.theirText]} numberOfLines={2}>
                {special.caption}
              </Text>
              <Text style={[styles.timestamp, isMine ? styles.myTimestamp : styles.theirTimestamp]}>
                {ts}
              </Text>
            </View>
          </View>
        </View>
      )
    }

    return (
      <View style={[styles.bubbleWrapper, isMine ? styles.myWrapper : styles.theirWrapper]}>
        <View style={[styles.bubble, isMine ? styles.myBubble : styles.theirBubble]}>
          <Text style={[styles.bubbleText, isMine ? styles.myText : styles.theirText]}>
            {item.content}
          </Text>
          <Text style={[styles.timestamp, isMine ? styles.myTimestamp : styles.theirTimestamp]}>
            {ts}
          </Text>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.screen}>

      {/* ── Header ───────────────────────────────────────────────── */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Text style={styles.backText}><Icon name="chevron-back" size={16} color={colors.primary} /> Back</Text>
        </TouchableOpacity>
        <Text style={styles.kicker}>Chat</Text>
        <Text style={styles.headerName} accessibilityRole="header">{otherUserName}</Text>
        <View style={styles.headerSubjectRow}>
          <KindTag kind={(bookingId || serviceId) ? 'listing' : 'job'} />
          {jobTitle ? <Text style={styles.headerJob} numberOfLines={1}>{jobTitle}</Text> : null}
        </View>
      </View>

      {/* ── Message list + input, avoid keyboard ─────────────────── */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}>

        <FlatList
          ref={flatListRef}
          style={{ flex: 1 }}
          data={messages}
          onViewableItemsChanged={onVisible}
          renderItem={renderMessage}
          keyExtractor={item => item.id}
          inverted
          contentContainerStyle={styles.messageList}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListFooterComponent={isListingChat && otherUserId ? (
            <EnquiryPersonCard serviceId={serviceId} personId={otherUserId} />
          ) : null}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No messages yet</Text>
              <Text style={styles.emptyBody}>
                {isChatClosed
                  ? 'No messages were sent before this work was completed.'
                  : 'Send a message to get started'}
              </Text>
            </View>
          }
        />

        {/* ── Input bar or closed notice ──────────────────────────── */}
        {isChatClosed ? (
          <View style={[styles.closedBox, { paddingBottom: insets.bottom + 12 }]}>
            <Text style={styles.closedTitle}>Chat closed</Text>
            <Text style={styles.closedText}>
              {isServiceBookingChat ? BOOKING_CHAT_CLOSED_TEXT : CHAT_CLOSED_TEXT}
            </Text>
          </View>
        ) : (
          <>
          {quoteHelp&&!text&&<View style={{paddingHorizontal:14,paddingVertical:6}}>
            <Text style={{color:colors.textMuted,fontSize:13}}>Start a private draft. Edit it before sending.</Text>
            <View style={{flexDirection:'row',flexWrap:'wrap',columnGap:14}}>
              {quoteRequests.map(request=><TouchableOpacity key={request.label} accessibilityRole="button"
                style={{paddingVertical:12}} onPress={()=>{setText(current=>current||request.draft);composer.current?.focus()}}>
                <Text style={{color:colors.primary,fontWeight:'600'}}>{request.label}</Text>
              </TouchableOpacity>)}
            </View>
          </View>}
          {/* No "share your address" bar: accepting an offer already reveals the exact
              address to that provider, and posting it to anyone else would leak it. */}
          <View style={[styles.inputBar, { paddingBottom: insets.bottom + 10 }]}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={sendProgressPhoto}
              accessibilityRole="button"
              accessibilityLabel="Send progress photo">
              <Icon name="camera-outline" size={20} color={colors.primary} />
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              ref={composer}
              placeholder="Type a message..."
              placeholderTextColor={colors.textMuted}
              value={text}
              onChangeText={setText}
              multiline
              maxLength={1000}
              autoCorrect
              autoCapitalize="sentences"
              accessibilityLabel="Message input"
            />
            <TouchableOpacity
              style={[styles.sendButton, !text.trim() && styles.sendButtonDisabled]}
              onPress={sendMessage}
              disabled={!text.trim()}
              accessibilityRole="button"
              accessibilityLabel="Send message"
              accessibilityHint="Double tap to send your message">
              <Text style={styles.sendText}>Send</Text>
            </TouchableOpacity>
          </View>
          </>
        )}

      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  // ─── Header ────────────────────────────────────────────────────────
  header: {
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 12 },
  backText:   { color: colors.primary, fontSize: 15, fontWeight: '600' },
  kicker:     { fontSize: 13, fontWeight: '700', color: colors.accent, marginBottom: 8 },
  headerName: { fontSize: 34, lineHeight: 38, fontWeight: '700', color: colors.textPrimary },
  headerSubjectRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  headerJob:  { flexShrink: 1, fontSize: 15, lineHeight: 22, color: colors.textSecondary },

  // ─── Message list ──────────────────────────────────────────────────
  messageList: { padding: 16, flexGrow: 1 },

  // ─── Bubbles ───────────────────────────────────────────────────────
  bubbleWrapper: { marginBottom: 10, flexDirection: 'row' },
  eventRow:      { alignItems: 'center', marginBottom: 10, paddingHorizontal: 16 },
  eventText:     { fontSize: 13, color: colors.textSecondary, textAlign: 'center' },
  myWrapper:     { justifyContent: 'flex-end' },
  theirWrapper:  { justifyContent: 'flex-start' },

  bubble: {
    maxWidth: '75%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  myBubble: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  theirBubble: {
    backgroundColor: colors.white,
    borderBottomLeftRadius: 4,
    borderWidth: 0.5,
    borderColor: colors.border,
  },

  bubbleText:    { fontSize: 15, lineHeight: 22 },
  myText:        { color: colors.white },
  theirText:     { color: colors.textPrimary },
  timestamp:     { fontSize: 12, marginTop: 4 },
  myTimestamp:   { color: 'rgba(255,255,255,0.65)', textAlign: 'right' },
  theirTimestamp: { color: colors.textMuted },

  // ─── Empty state ───────────────────────────────────────────────────
  empty:      { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginBottom: 8, textAlign: 'center' },
  emptyBody:  { fontSize: 14, color: colors.textMuted, textAlign: 'center', lineHeight: 21 },

  // ─── Share address bar ─────────────────────────────────────────────
  shareAddrBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  shareAddrText: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.primary },

  // ─── Input bar ─────────────────────────────────────────────────────
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: colors.white,
    borderTopWidth: 0.5,
    borderTopColor: '#e0e0e0',
    paddingHorizontal: 10,
    paddingTop: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-end',
    marginBottom: 2,
    flexShrink: 0,
  },
  iconBtnText: { fontSize: 18, lineHeight: 22 },
  input: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 100,
    color: colors.textPrimary,
  },
  sendButton: {
    backgroundColor: colors.primary,
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-end',
  },
  sendButtonDisabled: { backgroundColor: colors.primaryMuted },
  sendText: { color: colors.white, fontWeight: '700', fontSize: 15 },

  // ─── Special message bubbles ────────────────────────────────────────
  mapBubble:     { padding: 0, overflow: 'hidden', width: 220 },
  photoBubble:   { padding: 0, overflow: 'hidden', width: 220 },
  mapThumbImg:   { width: 220, height: 130 },
  photoMsgImg:   { width: 220, height: 160 },
  mapBubbleFooter: { paddingHorizontal: 10, paddingVertical: 8 },

  // ─── Closed chat notice ────────────────────────────────────────────
  closedBox: {
    backgroundColor: colors.primaryLight,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  closedTitle: { color: colors.primary, fontSize: 15, fontWeight: '700', marginBottom: 4 },
  closedText:  { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
})
