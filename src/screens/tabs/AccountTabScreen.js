import BankSettings from '../../components/BankSettings'
import {publicNameError,PUBLIC_NAME_MAX,businessNameError,cleanBusinessName,BUSINESS_NAME_MAX,BUSINESS_NAME_HELP} from '../../../shared/profileName'
import { markRestartingForUpdate } from '../../lib/restartFlag'
import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import DateChips from '../../components/DateChips'
import NativeDateTimePicker, { openDateTimePicker } from '../../components/NativeDateTimePicker'
import Constants from 'expo-constants'
import * as Updates from 'expo-updates'
import { registerForPushNotifications, testPhoneAlert } from '../../lib/push'
import { dismissPushPrompt, loadPushPrompt } from '../../lib/pushPrompt'
import { PUSH_PROMPT } from '../../../shared/pushPrompt'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { pickAndUploadAvatar, removeAvatar as removeAvatarRecord } from '../../lib/uploadAvatar'
import { useUser } from '../../context/UserContext'
import { supabase } from '../../lib/supabase'
import { showConnectedAssistants } from '../../../shared/connectedAssistants'
import { localityFromAddress } from '../../../shared/locality'
import { colors } from '../../theme/tokens'
import { useModeTheme } from '../../theme/modeTheme'
import Icon from '../../components/Icon'
import Loading from '../../components/Loading'
import Button from '../../components/Button'
import { canProvide } from '../../lib/roles'
import { loadUserPreferences, updateUserPreferences } from '../../lib/preferences'
import { availabilityDisplay, PROVIDER_AVAILABILITY_OPTIONS } from '../../lib/providerAvailability'
import AddressAutocomplete from '../../components/AddressAutocomplete'
import CapabilityPicker, { CapabilitySummary } from '../../components/CapabilityPicker'
import {
  authenticate,
  clearSession,
  clearSessionTokens,
  getBiometricType,
  isBiometricAvailable,
  isBiometricEnabled,
  saveSession,
} from '../../lib/biometrics'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function localDay(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const SECTION_TITLES = {
  hub:           'Account',
  profile:       'Profile details',
  account:       'Contact & login',
  privacy:       'Privacy & security',
  availability:  'Availability',
  notifications: 'Notifications',
  about:         'About',
  skills:        'Skills',
}

// Where Back goes from each section (Skills sits under Profile details).
const PARENT_SECTION = { skills: 'profile' }

// Town only, never the street or postcode (shared/locality, the same rule as
// the database's public locality); the profile region when no town is safe.
function getDisplayLocation(addr, region) {
  return localityFromAddress(addr) || String(region || '').trim()
}

function MenuRow({ icon, label, sub, value, onPress, last, danger }) {
  return (
    <TouchableOpacity
      style={[styles.row, !last && styles.rowBorder]}
      onPress={onPress}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={`${label}${value ? `, ${value}` : ''}`}
      accessibilityHint="Double tap to open">
      <View style={styles.rowLeft}>
        <Icon name={icon} size={18} color={danger ? colors.danger : colors.textSecondary} style={styles.rowIcon} />
        <View style={styles.rowLabelWrap}>
          <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>{label}</Text>
          {!!sub && <Text style={styles.rowSub} numberOfLines={2}>{sub}</Text>}
        </View>
      </View>
      <View style={styles.rowRight}>
        {!!value && (
          <Text style={styles.rowValue} numberOfLines={1}>{value}</Text>
        )}
        <Icon name="chevron-forward" size={16} color={danger ? colors.danger : colors.textMuted} style={styles.rowChevron} />
      </View>
    </TouchableOpacity>
  )
}

function Stat({ number, label }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statNum}>{number}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  )
}

function SettingSwitchRow({ icon, label, sub, value, onChange, last }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <View style={styles.rowLeft}>
        <Icon name={icon} size={18} color={colors.textSecondary} style={styles.rowIcon} />
        <View style={styles.rowLabelWrap}>
          <Text style={styles.rowLabel}>{label}</Text>
          {!!sub && <Text style={styles.rowSub}>{sub}</Text>}
        </View>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.primary }}
        thumbColor={colors.white}
        ios_backgroundColor={colors.border}
        accessibilityLabel={label}
      />
    </View>
  )
}

export default function AccountTabScreen({ navigation, route }) {
  const insets = useSafeAreaInsets()
  // Root background follows the Home mode (MODE layer); nothing else here does.
  const modePage = { backgroundColor: useModeTheme().page }
  const { refreshProfile } = useUser()

  const [section, setSection]               = useState('hub')
  const [skillQuery, setSkillQuery]         = useState('')
  const parentSection = PARENT_SECTION[section] || 'hub'
  const [openingFeedback, setOpeningFeedback] = useState(false)
  const [testingPhoneAlert, setTestingPhoneAlert] = useState(false)

  async function handleTestPhoneAlert() {
    if (testingPhoneAlert) return
    setTestingPhoneAlert(true)
    try {
      await testPhoneAlert()
      Alert.alert('Test alert scheduled', 'An alert should appear in 5 seconds. Dismiss this message, then go to Home or lock your phone. This tests your phone’s alert display and sound; it does not send a message to anyone.')
    } catch (error) {
      Alert.alert('Phone alert test unavailable', error.message || 'Please check your phone notification settings and try again.')
    } finally {
      setTestingPhoneAlert(false)
    }
  }
  const feedbackAddress = 'hello@ruralconnections.nz'
  const appVersion = Constants.expoConfig?.version || 'Unknown'
  const buildVersion = Platform.OS === 'ios'
    ? Constants.platform?.ios?.buildNumber || Constants.expoConfig?.ios?.buildNumber
    : Constants.platform?.android?.versionCode ?? Constants.expoConfig?.android?.versionCode
  const versionDetails = `App version: ${appVersion}\nBuild: ${buildVersion ?? 'Development'}\nPlatform: ${Platform.OS} ${Platform.Version}\nUpdate: ${Updates.updateId || 'Bundled version'}`

  async function sendFeedback() {
    if (openingFeedback) return
    setOpeningFeedback(true)
    const subject = `Rural Connections feedback — ${appVersion}`
    const body = `Screen:\n\nWhat I was trying to do:\n\nSteps to reproduce:\n\nWhat I expected:\n\nWhat happened:\n\n${versionDetails}`
    try {
      await Linking.openURL(`mailto:${feedbackAddress}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`)
    } catch {
      Alert.alert('Email app unavailable',
        `Send feedback to ${feedbackAddress} using your preferred email service. The address and version details are under Account → About, where you can press and hold to copy them.`)
    } finally {
      setOpeningFeedback(false)
    }
  }

  // OTA update check — only meaningful in a real build with updates enabled.
  const canCheckUpdates = !__DEV__ && Updates.isEnabled
  async function handleCheckForUpdates() {
    if (checkingUpdate) return
    setCheckingUpdate(true)
    try {
      const result = await Updates.checkForUpdateAsync()
      if (result.isAvailable) {
        await Updates.fetchUpdateAsync()
        Alert.alert('Update downloaded', 'A new version is ready to use.', [
          { text: 'Later', style: 'cancel' },
          { text: 'Restart now', onPress: async () => { await markRestartingForUpdate(); await Updates.reloadAsync() } },
        ])
      } else {
        Alert.alert('Up to date', "You're on the latest version.")
      }
    } catch (e) {
      Alert.alert('Could not check for updates', e?.message || 'Please try again.')
    } finally {
      setCheckingUpdate(false)
    }
  }

  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [loading, setLoading]               = useState(true)
  const [saving, setSaving]                 = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [avatarUrl, setAvatarUrl]           = useState(null)
  const [userId, setUserId]                 = useState(null)
  const [email, setEmail]                   = useState('')
  const [memberSince, setMemberSince]       = useState('')
  const [monthsOnboard, setMonthsOnboard]   = useState(0)
  const [jobsAndServices, setJobsAndServices] = useState(0)
  const [profile, setProfile]               = useState({
    full_name: '', phone: '', region: '', avatar_url: '', primary_role: 'requester',
    display_name: '', business_name: null, bio: '', skills: [], qualifications: [],
    address: '', latitude: null, longitude: null,
  })
  const [skills, setSkills]                 = useState([])
  const [qualifications, setQualifications] = useState([])
  const [showQualInput, setShowQualInput]   = useState(false)
  const [qualInput, setQualInput]           = useState('')
  const [savingSkills, setSavingSkills]     = useState(false)
  const [ratingSummary, setRatingSummary]       = useState({ average: 0, count: 0 })
  const [biometricEnabled,   setBiometricEnabled]   = useState(false)
  const [biometricAvailable, setBiometricAvailable] = useState(false)
  const [dailyDigest,        setDailyDigest]        = useState(true)
  const [emailTransactional, setEmailTransactional] = useState(true)
  const [emailMessages,      setEmailMessages]      = useState(true)
  const [emailPostTips,      setEmailPostTips]      = useState(true)
  const [emailSeasonal,      setEmailSeasonal]      = useState(false)
  const [seasonalCards,      setSeasonalCards]      = useState(true)
  const [opportunityMode,    setOpportunityMode]    = useState('instant')
  const [opportunityRadius,  setOpportunityRadius]  = useState(30)
  const [opportunityPush,    setOpportunityPush]    = useState(true)
  const [opportunityEmail,   setOpportunityEmail]   = useState(false)
  const [availabilityStatus, setAvailabilityStatus] = useState('unknown')
  const [availabilityUntil, setAvailabilityUntil]   = useState(null)
  const [availabilityUpdatedAt, setAvailabilityUpdatedAt] = useState(null)
  const [availabilityDateVisible, setAvailabilityDateVisible] = useState(false)
  const [showAvailabilityPicker, setShowAvailabilityPicker] = useState(false)
  const [availabilityDate, setAvailabilityDate] = useState(() => {
    const date = new Date()
    date.setDate(date.getDate() + 7)
    return date
  })
  const [locationModalVisible, setLocationModalVisible] = useState(false)
  const [editModal, setEditModal]           = useState({
    visible: false, field: '', label: '', value: '', keyboardType: 'default',
  })

  useFocusEffect(useCallback(() => { loadProfile() }, []))
  // Hidden beta: Connected assistants shows only for beta members or members
  // who already have an assistant connected.
  const [showAssistants, setShowAssistants] = useState(false)
  useFocusEffect(useCallback(() => {
    supabase.rpc('ai_connector_status').then(({ data }) => setShowAssistants(showConnectedAssistants(data)), () => {})
  }, []))

  // One-time "Turn on notifications" (shared/pushPrompt): no push token yet.
  const [pushPrompt, setPushPrompt] = useState(false)
  useEffect(() => {
    if (section !== 'notifications' || !userId) return
    let live = true
    loadPushPrompt(userId).then(show => { if (live) setPushPrompt(show) })
    return () => { live = false }
  }, [section, userId])
  async function handleTurnOnPush() {
    const token = await registerForPushNotifications()
    if (token) {
      setPushPrompt(false)
      Alert.alert(PUSH_PROMPT.onTitle, PUSH_PROMPT.onBody)
    } else {
      // Already refused once: the phone won't ask again, so point to settings.
      Alert.alert(PUSH_PROMPT.offTitle, PUSH_PROMPT.offBody, [
        { text: PUSH_PROMPT.dismiss, style: 'cancel' },
        { text: PUSH_PROMPT.openSettings, onPress: () => Linking.openSettings() },
      ])
    }
  }
  function handleDismissPush() {
    setPushPrompt(false)
    dismissPushPrompt(userId)
  }

  useEffect(() => {
    if (!route?.params?.openAvailability) return
    setSection('availability')
    navigation.setParams({ openAvailability: undefined })
  }, [route?.params?.openAvailability])

  // Home's "Your patch this week" card: the footer opens Notifications (travel
  // area), the "Tell us what work you do" prompt opens Skills.
  useEffect(() => {
    const target = route?.params?.openSection
    if (!target || loading) return
    setSection(target === 'skills' && !canProvide(profile) ? 'profile' : target)
    navigation.setParams({ openSection: undefined })
  }, [route?.params?.openSection, loading])

  // "Add your business name" from the create-listing prompt.
  useEffect(() => {
    if (!route?.params?.editBusinessName || loading) return
    setSection('profile')
    openEdit('business_name', 'Business name (optional)', profile.business_name)
    // Saved from here: go back to the listing being created.
    setEditModal(m => ({ ...m, returnAfterSave: true }))
    navigation.setParams({ editBusinessName: undefined })
  }, [route?.params?.editBusinessName, loading])

  // Hardware back returns to the hub before leaving the tab.
  useEffect(() => {
    const onBack = () => {
      if (section !== 'hub') { setSection(PARENT_SECTION[section] || 'hub'); return true }
      return false
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', onBack)
    return () => sub.remove()
  }, [section])

  async function loadProfile() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }

    setUserId(user.id)
    setEmail(user.email || '')
    const created = new Date(user.created_at)
    setMemberSince(`${MONTHS[created.getMonth()]} ${created.getFullYear()}`)
    setMonthsOnboard(Math.max(0, Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24 * 30.44))))

    const [{ data: profileData }, { data: reviewsData }, { count: jobCount }, { count: serviceCount }] = await Promise.all([
      supabase.from('profiles')
        .select('full_name, business_name, allow_recommendations, phone, region, avatar_url, primary_role, role, display_name, bio, skills, qualifications, address, latitude, longitude, availability_status, availability_until, availability_updated_at')
        .eq('id', user.id)
        .single(),
      supabase.from('reviews').select('rating').eq('reviewee_id', user.id),
      supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('requester_id', user.id),
      supabase.from('services').select('id', { count: 'exact', head: true }).eq('provider_id', user.id),
    ])

    if (profileData) {
      setProfile(profileData)
      setAvatarUrl(profileData.avatar_url || null)
      setSkills(profileData.skills || [])
      setQualifications(profileData.qualifications || [])
      setAvailabilityStatus(profileData.availability_status || 'unknown')
      setAvailabilityUntil(profileData.availability_until || null)
      setAvailabilityUpdatedAt(profileData.availability_updated_at || null)
    }
    setJobsAndServices((jobCount || 0) + (serviceCount || 0))

    const ratings = reviewsData || []
    if (ratings.length > 0) {
      const total = ratings.reduce((s, r) => s + (r.rating || 0), 0)
      setRatingSummary({ average: total / ratings.length, count: ratings.length })
    } else {
      setRatingSummary({ average: 0, count: 0 })
    }

    const [available, enabled] = await Promise.all([isBiometricAvailable(), isBiometricEnabled()])
    setBiometricAvailable(available)
    setBiometricEnabled(enabled)

    const prefs = await loadUserPreferences()
    // On by default (20261129090000_notification_defaults_on); seasonal emails stay opt-in.
    setDailyDigest(prefs?.daily_digest !== false)
    setEmailTransactional(prefs?.email_transactional !== false)
    setEmailMessages(prefs?.email_messages !== false)
    setEmailPostTips(prefs?.email_post_tips !== false)
    setEmailSeasonal(!!prefs?.email_seasonal)
    setSeasonalCards(prefs?.seasonal_cards !== false)
    setOpportunityMode(prefs?.opportunity_alert_mode || 'instant')
    setOpportunityRadius(prefs?.opportunity_radius_km || 30)
    setOpportunityPush(prefs?.opportunity_push !== false)
    setOpportunityEmail(!!prefs?.opportunity_email)

    setLoading(false)
  }

  // ─── Daily summary toggle ──────────────────────────────────────────────────
  async function handleDailyDigestToggle() {
    const next = !dailyDigest
    setDailyDigest(next)                              // optimistic
    await updateUserPreferences({ daily_digest: next })
  }

  async function handleEmailTransactionalToggle() {
    const next = !emailTransactional
    setEmailTransactional(next)
    await updateUserPreferences({ email_transactional: next })
  }

  async function handleEmailMessagesToggle() {
    const next = !emailMessages
    setEmailMessages(next)
    await updateUserPreferences({ email_messages: next })
  }

  async function handleEmailPostTipsToggle() {
    const next = !emailPostTips
    setEmailPostTips(next)
    await updateUserPreferences({ email_post_tips: next })
  }

  async function handleSeasonalCardsToggle() {
    const next = !seasonalCards
    setSeasonalCards(next)
    await updateUserPreferences({ seasonal_cards: next })
  }

  async function handleEmailSeasonalToggle() {
    const next = !emailSeasonal
    setEmailSeasonal(next)
    await updateUserPreferences({ email_seasonal: next })
  }

  async function saveOpportunityPreference(field, value) {
    await updateUserPreferences({ [field]: value })
  }

  function handleOpportunityMode(mode) {
    setOpportunityMode(mode)
    saveOpportunityPreference('opportunity_alert_mode', mode)
  }

  function handleOpportunityRadius(radius) {
    setOpportunityRadius(radius)
    saveOpportunityPreference('opportunity_radius_km', radius)
  }

  async function saveAvailability(status, until = null) {
    if (!userId) return
    const updatedAt = new Date().toISOString()
    const previous = { status: availabilityStatus, until: availabilityUntil, updatedAt: availabilityUpdatedAt }
    setAvailabilityStatus(status)
    setAvailabilityUntil(until)
    setAvailabilityUpdatedAt(updatedAt)
    const { error } = await supabase
      .from('profiles')
      .update({
        availability_status: status,
        availability_until: until,
        availability_updated_at: updatedAt,
      })
      .eq('id', userId)
    if (error) {
      setAvailabilityStatus(previous.status)
      setAvailabilityUntil(previous.until)
      setAvailabilityUpdatedAt(previous.updatedAt)
      Alert.alert('Could not update availability', error.message)
      return
    }
    refreshProfile()
  }

  function chooseAvailability(status) {
    if (status === 'unavailable_until') {
      const date = new Date()
      date.setDate(date.getDate() + 7)
      setAvailabilityDate(date)
      setShowAvailabilityPicker(false)
      setAvailabilityDateVisible(true)
      return
    }
    saveAvailability(status)
  }

  function availabilityPickerOptions() {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(0, 0, 0, 0)
    return { value: availabilityDate, minimumDate: tomorrow, onSelect: setAvailabilityDate }
  }

  function openAvailabilityDatePicker() {
    openDateTimePicker({ ...availabilityPickerOptions(), onShow: () => setShowAvailabilityPicker(true) })
  }

  function confirmUnavailableUntil() {
    const day = localDay(availabilityDate)
    setAvailabilityDateVisible(false)
    saveAvailability('unavailable_until', day)
  }

  function handleOpportunityPush(value) {
    setOpportunityPush(value)
    saveOpportunityPreference('opportunity_push', value)
  }

  function handleOpportunityEmail(value) {
    setOpportunityEmail(value)
    saveOpportunityPreference('opportunity_email', value)
  }

  // ─── Biometric toggle ──────────────────────────────────────────────────────

  async function handleBiometricToggle() {
    if (biometricEnabled) {
      Alert.alert(
        'Disable biometric login?',
        'You will need to use your email code to sign in next time.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Disable',
            style: 'destructive',
            onPress: async () => {
              await clearSession()
              setBiometricEnabled(false)
            },
          },
        ]
      )
    } else {
      const success = await authenticate()
      if (!success) return

      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        Alert.alert('Error', 'No active session found. Please sign out and back in.')
        return
      }

      await saveSession(session.access_token, session.refresh_token)
      setBiometricEnabled(true)

      const type  = await getBiometricType()
      const label = type === 'face' ? 'Face ID' : 'fingerprint'
      Alert.alert('Enabled', `${label} login is now active.`)
    }
  }

  // ─── Edit field modal ──────────────────────────────────────────────────────

  const [editError,setEditError]=useState('')
  function openEdit(field, label, value, keyboardType = 'default') {
    setEditError('')
    setEditModal({ visible: true, field, label, value: value || '', keyboardType })
  }

  // Referrals: whether members can recommend you for jobs (profiles.allow_recommendations).
  async function handleAllowRecommendations(value) {
    if (!userId) return
    setProfile(p => ({ ...p, allow_recommendations: value }))
    const { error } = await supabase.from('profiles').update({ allow_recommendations: value }).eq('id', userId)
    if (error) {
      setProfile(p => ({ ...p, allow_recommendations: !value }))
      Alert.alert('Could not save', 'Check your connection and try again.')
    }
  }

  async function saveEdit() {
    if(saving)return
    const {field,value}=editModal
    const nameIssue=field==='full_name'?publicNameError(value):field==='business_name'?businessNameError(value):''
    if(nameIssue){setEditError(nameIssue);return}
    setEditError('')
    const patch=field==='full_name'?{full_name:value.trim(),display_name:value.trim()}
      :field==='business_name'?{business_name:cleanBusinessName(value)}:{[field]:value}
    if (!userId) return
    setSaving(true)
    const { error } = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', userId)
    setSaving(false)
    if (error) {
      Alert.alert('Error', error.message)
    } else {
      setProfile(p => ({ ...p, ...patch }))
      setEditModal(m => ({ ...m, visible: false, returnAfterSave: false }))
      if (editModal.returnAfterSave && navigation.canGoBack()) navigation.goBack()
    }
  }

  // ─── Location ──────────────────────────────────────────────────────────────

  function openLocationModal() {
    setLocationModalVisible(true)
  }

  async function saveLocation(addr, lat, lng) {
    if (!userId) return
    const { error } = await supabase
      .from('profiles')
      .update({ address: addr, latitude: lat, longitude: lng })
      .eq('id', userId)
    if (error) {
      Alert.alert('Error', error.message)
    } else {
      setProfile(p => ({ ...p, address: addr, latitude: lat, longitude: lng }))
      setLocationModalVisible(false)
    }
  }

  // ─── Skills & qualifications ──────────────────────────────────────────────

  async function toggleSkill(skill) {
    if (!userId) return
    const next = skills.includes(skill)
      ? skills.filter(s => s !== skill)
      : [...skills, skill]
    setSkills(next)
    setSavingSkills(true)
    await supabase.from('profiles').update({ skills: next }).eq('id', userId)
    setSavingSkills(false)
  }

  async function saveQualifications(next) {
    if (!userId) return
    setQualifications(next)
    await supabase.from('profiles').update({ qualifications: next }).eq('id', userId)
  }

  function removeQual(idx) {
    const next = qualifications.filter((_, i) => i !== idx)
    saveQualifications(next)
  }

  async function confirmAddQual() {
    const text = qualInput.trim()
    if (!text) return
    const next = [...qualifications, text]
    setQualInput('')
    setShowQualInput(false)
    await saveQualifications(next)
  }

  // ─── Avatar ────────────────────────────────────────────────────────────────

  function handleAvatarPress() {
    Alert.alert('Profile photo', 'Choose an option', [
      { text: 'Take a photo',        onPress: () => doUpload(true) },
      { text: 'Choose from library', onPress: () => doUpload(false) },
      avatarUrl
        ? { text: 'Remove photo', style: 'destructive', onPress: doRemove }
        : null,
      { text: 'Cancel', style: 'cancel' },
    ].filter(Boolean))
  }

  async function doUpload(useCamera) {
    if (!userId) return
    setUploadingAvatar(true)
    const url = await pickAndUploadAvatar(userId, useCamera)
    if (url) { setAvatarUrl(url); refreshProfile() }
    setUploadingAvatar(false)
  }

  async function doRemove() {
    if (!userId) return
    setUploadingAvatar(true)
    await removeAvatarRecord(userId)
    setAvatarUrl(null)
    refreshProfile()
    setUploadingAvatar(false)
  }

  // ─── Sign out ──────────────────────────────────────────────────────────────

  function handleSignOut() {
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          // Keep the enabled flag so biometric is re-activated after next OTP login
          await clearSessionTokens()
          supabase.auth.signOut()
        },
      },
    ])
  }

  // ─── Derived ──────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <View style={[styles.screen, modePage]}>
        <View style={[styles.header, modePage, { paddingTop: insets.top + 12 }]}>
          <Text style={styles.brandLabel}>Rural Connections</Text>
          <Text style={styles.headerLabel} accessibilityRole="header">Account</Text>
        </View>
        <Loading label="Loading account…" />
      </View>
    )
  }

  const initials   = (profile.full_name || 'U')
    .split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const hasPhoto   = !!avatarUrl
  // Header rating stat (average and review count).
  const ratingNumber = ratingSummary.count > 0 ? `${Number(ratingSummary.average || 0).toFixed(1)} ★` : '—'
  const ratingLabel  = ratingSummary.count > 0
    ? `${ratingSummary.count} review${ratingSummary.count === 1 ? '' : 's'}`
    : 'No reviews yet'
  const isProvider = canProvide(profile)
  const availability = availabilityDisplay(
    availabilityStatus,
    availabilityUntil,
    availabilityUpdatedAt,
  )
  const locationDisplay = getDisplayLocation(profile.address, profile.region) || '—'

  const onboardYears = Math.floor(monthsOnboard / 12)
  const onboardValue = onboardYears >= 1 ? onboardYears : monthsOnboard
  const onboardLabel = onboardYears >= 1
    ? (onboardYears === 1 ? 'Year onboard' : 'Years onboard')
    : (monthsOnboard === 1 ? 'Month onboard' : 'Months onboard')

  // ─── Avatar element (shared by hub) ─────────────────────────────────────────
  const avatarEl = (
    <TouchableOpacity
      style={styles.avatarWrap}
      onPress={handleAvatarPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel="Change profile photo">
      <View style={[styles.avatarCircle, !hasPhoto && styles.avatarBg]}>
        {uploadingAvatar ? (
          <ActivityIndicator color={colors.primary} size="large" />
        ) : hasPhoto ? (
          <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
        ) : (
          <Text style={styles.avatarInitials}>{initials}</Text>
        )}
      </View>
      <View style={styles.cameraBtn}>
        <Icon name="camera" size={14} color={colors.white} />
      </View>
    </TouchableOpacity>
  )

  // ─── Hub ────────────────────────────────────────────────────────────────────
  const hubContent = (
    <>
      <View style={styles.summaryCard}>
        <View style={styles.summaryLeft}>
          {avatarEl}
          <TouchableOpacity onPress={() => setSection('profile')} style={styles.summaryTap}
            accessibilityRole="button" accessibilityLabel={`${profile.full_name || 'User'}, ${locationDisplay}. Edit profile details`}>
            <Text style={styles.summaryName} numberOfLines={1}>{profile.full_name || 'User'}</Text>
            <Text style={styles.summaryLocation} numberOfLines={1}>{locationDisplay}</Text>
          </TouchableOpacity>
          {isProvider && (
            <TouchableOpacity onPress={() => setSection('availability')} style={styles.summaryAvailability}
              accessibilityRole="button" accessibilityLabel={`${availability.label}. Change availability`}>
              <Text style={[styles.summaryAvailabilityText, availability.tone === 'positive' && styles.summaryAvailabilityPositive]} numberOfLines={2}>
                {availability.label} · <Text style={styles.summaryChange}>Change</Text>
              </Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryRight}>
          <Stat number={jobsAndServices} label="Jobs and Offerings" />
          <Stat number={ratingNumber} label={ratingLabel} />
          <Stat number={onboardValue} label={onboardLabel} />
        </View>
      </View>

      <View style={styles.hubGroups}>
        <Text style={styles.sectionLabel}>Your marketplace</Text>
        <View style={styles.card}>
          {isProvider && <MenuRow icon="construct-outline" label="My offerings" sub="What you advertise"
            onPress={() => navigation.navigate('MyServices')} />}
          {isProvider && <MenuRow icon="time-outline" label="Availability" value={availability.label}
            onPress={() => setSection('availability')} />}
          <MenuRow icon="bookmark-outline" label="Saved searches & alerts" sub="Searches, follows and alert frequency" last
            onPress={() => navigation.navigate('SavedInterests')} />
        </View>

        <Text style={styles.sectionLabel}>Notifications</Text>
        <View style={styles.card}>
          <MenuRow icon="notifications-outline" label="Notifications" sub={isProvider ? 'Emails, Home cards, job alerts and phone test' : 'Emails, Home cards and phone test'} last
            onPress={() => setSection('notifications')} />
        </View>

        <Text style={styles.sectionLabel}>Account</Text>
        <View style={styles.card}>
          <MenuRow icon="person-outline" label="Profile details" sub="Photo, name, bio, skills"
            onPress={() => setSection('profile')} />
          <MenuRow icon="call-outline" label="Contact & login" sub="Email and phone"
            onPress={() => setSection('account')} />
          <BankSettings/>
          <MenuRow icon="lock-closed-outline" label="Privacy & security" sub="Biometric login, terms and privacy" last={!showAssistants}
            onPress={() => setSection('privacy')} />
          {showAssistants && <MenuRow icon="sparkles-outline" label="Connected assistants" sub="Connect, check permissions and review AI activity" last
            onPress={() => navigation.navigate('ConnectedAssistants')} />}
        </View>

        <Text style={styles.sectionLabel}>Support</Text>
        <View style={styles.card}>
          <MenuRow icon="help-circle-outline" label="How it works"
            onPress={() => navigation.navigate('HowItWorks')} />
          <MenuRow icon="mail-outline" label="Send feedback" sub={openingFeedback ? 'Opening your email…' : 'Tell us what worked and what didn’t'}
            onPress={sendFeedback} />
          <MenuRow icon="information-circle-outline" label="About" sub="App version, terms, check for updates" last
            onPress={() => setSection('about')} />
        </View>
      </View>

      <TouchableOpacity onPress={handleSignOut} style={styles.logout} accessibilityRole="button" accessibilityLabel="Log out">
        <Text style={styles.logoutText}>Log out</Text>
      </TouchableOpacity>
      <Text style={styles.logoutVersion}>Version {appVersion}</Text>
    </>
  )

  // ─── Profile section ────────────────────────────────────────────────────────
  const profileContent = (
    <View style={styles.body}>
      {/* A preview of the profile, as it reads to other members. */}
      <View style={styles.previewCard}>
        <View style={styles.previewTop}>
          {avatarEl}
          <View style={styles.previewText}>
            <Text style={styles.previewName} numberOfLines={1}>{profile.full_name || profile.display_name || 'Your name'}</Text>
            <Text style={styles.previewMeta} numberOfLines={1}>{locationDisplay}</Text>
            <Text style={styles.previewMeta} numberOfLines={1}>
              {ratingSummary.count > 0 ? `${ratingNumber} · ${ratingLabel}` : 'No reviews yet'}
            </Text>
          </View>
        </View>
        {profile.bio ? (
          <Text style={styles.previewBio}>{profile.bio}</Text>
        ) : (
          <TouchableOpacity onPress={() => openEdit('bio', 'Short bio', profile.bio)} style={styles.previewBioPrompt}
            accessibilityRole="button" accessibilityLabel="Add a short bio">
            <Icon name="create-outline" size={16} color={colors.primary} />
            <Text style={styles.previewBioPromptText}>Add a short bio – members trust profiles with one</Text>
          </TouchableOpacity>
        )}
        {isProvider && !!userId && (
          <TouchableOpacity onPress={() => navigation.navigate('ProviderProfile', { providerId: userId })} style={styles.previewLink}
            accessibilityRole="button" accessibilityLabel="See how others see you">
            <Icon name="eye-outline" size={16} color={colors.primary} />
            <Text style={styles.previewLinkText}>See how others see you</Text>
            <Icon name="chevron-forward" size={14} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      <Text style={styles.sectionLabel}>About you</Text>
      <View style={styles.card}>
        <MenuRow
          icon="person-outline" label="Full name" value={profile.full_name || '—'}
          sub="Shown on your profile; the app shortens it to first name and initial"
          onPress={() => openEdit('full_name', 'Full name', profile.full_name)}
        />
        <MenuRow
          icon="pricetag-outline" label="Display name" value={profile.display_name || '—'}
          sub="Used if your full name is missing. Saving your full name updates it too"
          onPress={() => openEdit('display_name', 'Display name', profile.display_name)}
        />
        <MenuRow
          icon="briefcase-outline" label="Business name (optional)" value={profile.business_name || 'Add'}
          sub={BUSINESS_NAME_HELP}
          onPress={() => openEdit('business_name', 'Business name (optional)', profile.business_name)}
        />
        <MenuRow
          icon="location-outline" label="Location" value={locationDisplay}
          sub="Members see your town only"
          onPress={openLocationModal}
        />
        <MenuRow
          icon="document-text-outline" label="Bio" value={profile.bio ? '' : 'Add'}
          sub={profile.bio || 'A sentence or two about you and your work'}
          onPress={() => openEdit('bio', 'Short bio', profile.bio)}
        />
        <SettingSwitchRow
          icon="people-outline" label="Let people recommend me"
          sub="Members can suggest you for jobs they see. You'll get a notification."
          value={profile.allow_recommendations !== false}
          onChange={handleAllowRecommendations} last
        />
      </View>

      {isProvider && (
        <>
          <Text style={styles.sectionLabel}>Skills</Text>
          <View style={styles.card}>
            <View style={styles.skillsSummary}>
              {skills.length
                ? <CapabilitySummary selected={skills} />
                : <Text style={styles.skillsEmpty}>Add skills so people nearby can find you</Text>}
            </View>
            <MenuRow icon="construct-outline" label={skills.length ? `Edit skills (${skills.length})` : 'Add skills'} last
              onPress={() => { setSkillQuery(''); setSection('skills') }} />
          </View>

          <Text style={styles.sectionLabel}>Qualifications</Text>
          <View style={styles.card}>
            {qualifications.length === 0 && !showQualInput && (
              <View style={[styles.row, styles.rowBorder]}>
                <Text style={{ fontSize: 13, color: colors.textMuted, paddingVertical: 4 }}>
                  No qualifications added yet
                </Text>
              </View>
            )}
            {qualifications.map((q, i) => (
              <View key={i} style={[styles.row, styles.rowBorder]}>
                <View style={styles.rowLeft}>
                  <Icon name="school-outline" size={18} color={colors.textSecondary} style={styles.rowIcon} />
                  <Text style={[styles.rowLabel, { flex: 1 }]} numberOfLines={2}>{q}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => removeQual(i)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${q}`}>
                  <Icon name="close" size={14} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))}
            {showQualInput && (
              <View style={[styles.row, styles.rowBorder, { gap: 8 }]}>
                <TextInput
                  style={styles.qualInlineInput}
                  value={qualInput}
                  onChangeText={setQualInput}
                  placeholder="e.g. Growsafe certified"
                  placeholderTextColor={colors.textMuted}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={confirmAddQual}
                  accessibilityLabel="Qualification"
                />
                <TouchableOpacity
                  style={styles.qualConfirmBtn}
                  onPress={confirmAddQual}
                  accessibilityRole="button"
                  accessibilityLabel="Add">
                  <Text style={styles.qualConfirmText}>Add</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => { setShowQualInput(false); setQualInput('') }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Icon name="close" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
            )}
            <MenuRow icon="add" label="Add a qualification" last onPress={() => setShowQualInput(true)} />
          </View>

        </>
      )}
    </View>
  )

  // ─── Skills section (from Profile details) ──────────────────────────────────
  const skillsContent = (
    <View style={styles.body}>
      <View style={styles.skillSearch}>
        <Icon name="search-outline" size={18} color={colors.textMuted} />
        <TextInput
          style={styles.skillSearchInput}
          value={skillQuery}
          onChangeText={setSkillQuery}
          placeholder="Search skills, e.g. fencing or drone"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Search skills"
        />
        {!!skillQuery && (
          <TouchableOpacity onPress={() => setSkillQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button" accessibilityLabel="Clear search">
            <Icon name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
      <Text style={styles.skillsCount}>{savingSkills ? 'Saving…' : `${skills.length} selected · changes save as you tap`}</Text>
      <View style={[styles.card, { padding: 14 }]}>
        <CapabilityPicker selected={skills} onToggle={toggleSkill} collapsible query={skillQuery} />
      </View>
    </View>
  )

  // ─── Contact & login section ───────────────────────────────────────────────
  const accountContent = (
    <View style={styles.body}>
      <Text style={styles.sectionLabel}>Contact</Text>
      <View style={styles.card}>
        <MenuRow
          icon="mail-outline" label="Email" value={email}
          onPress={() => Alert.alert('Email', 'To change your email, please contact support.')}
        />
        <MenuRow
          icon="call-outline" label="Phone" value={profile.phone || '—'} last
          onPress={() => openEdit('phone', 'Phone number', profile.phone, 'phone-pad')}
        />
      </View>
      <Text style={styles.rowSubPadded}>You sign in with a code sent to your email. Biometric login is under Privacy & security.</Text>
    </View>
  )

  // ─── Availability section (providers) ───────────────────────────────────────
  const availabilityContent = (
    <View style={styles.body}>
      <Text style={styles.sectionLabel}>Availability</Text>
      <View style={[styles.card, styles.availabilityCard]}>
        <View style={styles.availabilityHeading}>
          <View style={[
            styles.availabilityCurrentIcon,
            availability.tone === 'positive' && styles.availabilityCurrentIconPositive,
            availability.tone === 'limited' && styles.availabilityCurrentIconLimited,
          ]}>
            <Icon
              name={availability.active ? 'checkmark-circle-outline' : 'time-outline'}
              size={20}
              color={availability.tone === 'positive' ? colors.primary : availability.tone === 'limited' ? colors.warning : colors.textMuted}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.availabilityTitle}>Your work availability</Text>
            <Text style={styles.availabilityCurrent}>{availability.label}</Text>
          </View>
        </View>
        <Text style={styles.availabilityIntro}>
          This is shown to requesters and used to avoid sending you unsuitable leads.
        </Text>
        <View style={styles.availabilityOptions}>
          {PROVIDER_AVAILABILITY_OPTIONS.map(option => {
            const selected = availabilityStatus === option.value && !availability.stale
            return (
              <TouchableOpacity
                key={option.value}
                style={[styles.availabilityOption, selected && styles.availabilityOptionSelected]}
                onPress={() => chooseAvailability(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}>
                <Icon name={option.icon} size={19} color={selected ? colors.primary : colors.textSecondary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.availabilityOptionLabel, selected && styles.availabilityOptionLabelSelected]}>
                    {option.label}
                  </Text>
                  <Text style={styles.availabilityOptionSub}>{option.description}</Text>
                </View>
                {selected && <Icon name="checkmark-circle" size={20} color={colors.primary} />}
              </TouchableOpacity>
            )
          })}
        </View>
        <Text style={styles.availabilityFreshness}>
          Short-term availability expires automatically. We’ll ask you to confirm it each week.
        </Text>
      </View>

    </View>
  )

  // ─── Notifications section ──────────────────────────────────────────────────
  const notificationsContent = (
    <View style={styles.body}>
      {pushPrompt && <>
        <Text style={styles.sectionLabel}>{PUSH_PROMPT.section}</Text>
        <View style={styles.card}>
          <MenuRow icon="notifications-outline" label={PUSH_PROMPT.title} sub={PUSH_PROMPT.body} onPress={handleTurnOnPush} />
          <MenuRow icon="close-outline" label={PUSH_PROMPT.dismiss} last onPress={handleDismissPush} />
        </View>
      </>}
      <Text style={styles.sectionLabel}>Email and Home</Text>
      <View style={styles.card}>
        <MenuRow
          icon="mail-outline"
          label="Email activity updates"
          sub="Offers, questions, bookings and important status changes"
          value={emailTransactional ? 'On' : 'Off'}
          onPress={handleEmailTransactionalToggle}
        />
        <MenuRow
          icon="chatbubble-ellipses-outline"
          label="Unread message emails"
          sub="Email me when a message is still unread after 20 minutes"
          value={emailMessages ? 'On' : 'Off'}
          onPress={handleEmailMessagesToggle}
        />
        <MenuRow
          icon="bulb-outline"
          label="Tips on my posts"
          sub="The morning after you post a job or offering: how it's going and ideas to improve it"
          value={emailPostTips ? 'On' : 'Off'}
          onPress={handleEmailPostTipsToggle}
        />
        <MenuRow
          icon="leaf-outline"
          label="Seasonal reminder cards"
          sub="Timely reminders on Home. Dismissed cards come back after 60 days"
          value={seasonalCards ? 'On' : 'Off'}
          onPress={handleSeasonalCardsToggle}
        />
        <MenuRow
          icon="mail-outline"
          label="Seasonal reminder emails"
          sub="Occasional, relevant reminders for your region"
          value={emailSeasonal ? 'On' : 'Off'}
          onPress={handleEmailSeasonalToggle}
        />
        <MenuRow
          icon="notifications-outline"
          label="Daily push summary"
          sub="A morning push notification about work in flight"
          value={dailyDigest ? 'On' : 'Off'}
          last
          onPress={handleDailyDigestToggle}
        />
      </View>

      {isProvider && (
        <>
          <Text style={styles.sectionLabel}>Job opportunities</Text>
          <View style={[styles.card, styles.opportunityCard]}>
            <Text style={styles.opportunityTitle}>Personalised opportunity alerts</Text>
            <Text style={styles.opportunityIntro}>
              Only hear about public jobs that match your capabilities and travel area.
            </Text>

            <View style={styles.modeOptions}>
              {[
                { id: 'instant', label: 'Strong matches', sub: 'As they are posted' },
                { id: 'daily', label: 'Daily summary', sub: 'One morning update' },
                { id: 'off', label: 'No alerts', sub: 'Browse jobs yourself' },
              ].map(option => {
                const selected = opportunityMode === option.id
                return (
                  <TouchableOpacity
                    key={option.id}
                    style={[styles.modeOption, selected && styles.modeOptionSelected]}
                    onPress={() => handleOpportunityMode(option.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}>
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected && <View style={styles.radioDot} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.modeLabel, selected && styles.modeLabelSelected]}>{option.label}</Text>
                      <Text style={styles.modeSub}>{option.sub}</Text>
                    </View>
                  </TouchableOpacity>
                )
              })}
            </View>

            {/* Travel area shows even with alerts off: it also sets "Your patch this week" on Home. */}
                <View style={styles.opportunityDivider} />
                <Text style={styles.opportunityFieldLabel}>Travel area</Text>
                <View style={styles.radiusOptions}>
                  {[15, 30, 50, 100].map(radius => (
                    <TouchableOpacity
                      key={radius}
                      style={[styles.radiusChip, opportunityRadius === radius && styles.radiusChipSelected]}
                      onPress={() => handleOpportunityRadius(radius)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: opportunityRadius === radius }}>
                      <Text style={[
                        styles.radiusChipText,
                        opportunityRadius === radius && styles.radiusChipTextSelected,
                      ]}>
                        {radius} km
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
            {opportunityMode !== 'off' && (
              <>
                {!profile.latitude && (
                  <TouchableOpacity style={styles.locationWarning} onPress={openLocationModal}>
                    <Icon name="location-outline" size={17} color="#9a6700" />
                    <Text style={styles.locationWarningText}>
                      Add your profile location before alerts can be matched.
                    </Text>
                    <Icon name="chevron-forward" size={15} color="#9a6700" />
                  </TouchableOpacity>
                )}
                {skills.length === 0 && (
                  <TouchableOpacity style={styles.locationWarning} onPress={() => setSection('profile')}>
                    <Icon name="construct-outline" size={17} color="#9a6700" />
                    <Text style={styles.locationWarningText}>
                      Select your capabilities before alerts can be matched.
                    </Text>
                    <Icon name="chevron-forward" size={15} color="#9a6700" />
                  </TouchableOpacity>
                )}

                {!availability.active && (
                  <TouchableOpacity style={styles.locationWarning} onPress={() => setSection('availability')}>
                    <Icon name="time-outline" size={17} color="#9a6700" />
                    <Text style={styles.locationWarningText}>
                      Update your availability before matching can begin.
                    </Text>
                    <Icon name="chevron-forward" size={15} color="#9a6700" />
                  </TouchableOpacity>
                )}

                <View style={styles.opportunitySwitches}>
                  <SettingSwitchRow
                    icon="phone-portrait-outline"
                    label="Push notifications"
                    value={opportunityPush}
                    onChange={handleOpportunityPush}
                  />
                  <SettingSwitchRow
                    icon="mail-outline"
                    label="Email alerts"
                    value={opportunityEmail}
                    onChange={handleOpportunityEmail}
                    last
                  />
                </View>
              </>
            )}
          </View>
        </>
      )}

      <Text style={styles.sectionLabel}>Phone notifications</Text>
      <View style={[styles.card, { padding: 16 }]}>
        <Text style={[styles.rowSub, { marginBottom: 12 }]}>Check whether this phone can show and sound an alert. This local test works without receiving a message.</Text>
        <Button title="Test phone alert" icon="notifications-outline" onPress={handleTestPhoneAlert} loading={testingPhoneAlert} />
      </View>
    </View>
  )

  // ─── Privacy section ────────────────────────────────────────────────────────
  const privacyContent = (
    <View style={styles.body}>
      <Text style={styles.sectionLabel}>Security</Text>
      <View style={styles.card}>
        {biometricAvailable && (
          <MenuRow
            icon="shield-checkmark-outline"
            label="Biometric login"
            value={biometricEnabled ? 'Enabled' : 'Disabled'}
            onPress={handleBiometricToggle}
          />
        )}
        <MenuRow
          icon="document-text-outline" label="Terms & privacy" last
          onPress={() => Linking.openURL('https://ruralconnections.nz/privacy')}
        />
      </View>

    </View>
  )

  // ─── About section ──────────────────────────────────────────────────────────
  const aboutContent = (
    <View style={styles.body}>
      <Text style={styles.sectionLabel}>App version</Text>
      <View style={[styles.card, { padding: 16 }]}>
        <Text selectable style={styles.rowLabel}>{versionDetails}</Text>
        <Text style={[styles.rowSub, { marginTop: 8 }]}>Press and hold to copy these details into a feedback email.</Text>
        {canCheckUpdates && (
          <Button title="Check for updates" icon="cloud-download-outline" variant="secondary"
            onPress={handleCheckForUpdates} loading={checkingUpdate} style={{ marginTop: 14 }} />
        )}
      </View>
      <Text style={styles.sectionLabel}>Feedback</Text>
      <View style={[styles.card, { padding: 16 }]}>
        <Text style={styles.rowSub}>No email app? Press and hold this address to copy it, then use your preferred email service.</Text>
        <Text selectable style={[styles.rowLabel, { marginTop: 8 }]}>{feedbackAddress}</Text>
      </View>
      <View style={styles.card}>
        <MenuRow
          icon="document-text-outline" label="Terms & privacy" last
          onPress={() => Linking.openURL('https://ruralconnections.nz/privacy')}
        />
      </View>
    </View>
  )

  return (
    <View style={[styles.screen, modePage]}>
      {/* ── Fixed header ────────────────────────────────────────────────────── */}
      <View style={[styles.header, modePage, { paddingTop: insets.top + 12 }]}>
        {/* The hub is the tab's root: no Back there, only in its sections. */}
        {section === 'hub' ? (
          <Text style={styles.brandLabel}>Rural Connections</Text>
        ) : (
          <TouchableOpacity
            onPress={() => setSection(parentSection)}
            style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
            accessibilityRole="button"
            accessibilityLabel={parentSection === 'profile' ? 'Back to profile details' : 'Back to account'}>
            <Text style={styles.headerBack}><Icon name="chevron-back" size={14} color={colors.primary} /> {parentSection === 'profile' ? 'Back to Profile details' : 'Back to Account'}</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.headerLabel} accessibilityRole="header">{SECTION_TITLES[section]}</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + 80 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {section === 'hub'           && hubContent}
        {section === 'profile'       && profileContent}
        {section === 'account'       && accountContent}
        {section === 'privacy'       && privacyContent}
        {section === 'availability'  && isProvider && availabilityContent}
        {section === 'notifications' && notificationsContent}
        {section === 'about'         && aboutContent}
        {section === 'skills'        && isProvider && skillsContent}
      </ScrollView>

      <Modal
        visible={availabilityDateVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAvailabilityDateVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Unavailable until</Text>
            <Text style={styles.availabilityDateHint}>
              You won’t be matched with new work before this date.
            </Text>
            <DateChips value={availabilityDate} minimumDate={availabilityPickerOptions().minimumDate}
              onSelect={setAvailabilityDate} onOpen={openAvailabilityDatePicker} />
            <TouchableOpacity onPress={openAvailabilityDatePicker} accessibilityRole="button"
              accessibilityLabel="Select unavailable until date" style={styles.availabilityDateField}>
              <Text style={styles.availabilityDateValue}>
                {availabilityDate.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' })}
              </Text>
            </TouchableOpacity>
            <NativeDateTimePicker
              visible={showAvailabilityPicker}
              {...availabilityPickerOptions()}
              onDone={() => setShowAvailabilityPicker(false)}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setAvailabilityDateVisible(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSave} onPress={confirmUnavailableUntil}>
                <Text style={styles.modalSaveText}>Set availability</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={locationModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setLocationModalVisible(false)}>
        <View style={styles.locationOverlay}>
          <View style={styles.locationBox}>
            <View style={styles.locationHeader}>
              <Text style={styles.locationTitle}>Update location</Text>
              <TouchableOpacity
                onPress={() => setLocationModalVisible(false)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel="Close">
                <Icon name="close" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={styles.locationHint}>
              Search for your suburb, town, or region in New Zealand
            </Text>
            <View style={{ zIndex: 999, elevation: 999, marginBottom: 12 }}>
              <AddressAutocomplete
                defaultValue={profile.address}
                placeholder="Search suburb or town..."
                autoFocus
                onSelect={({ address: addr, latitude: lat, longitude: lng }) => {
                  saveLocation(addr || '', lat, lng)
                }}
              />
            </View>
            <TouchableOpacity
              style={styles.locationCancelBtn}
              onPress={() => setLocationModalVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Cancel">
              <Text style={styles.locationCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Edit modal ─────────────────────────────────────────────────────── */}
      <Modal
        visible={editModal.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditModal(m => ({ ...m, visible: false, returnAfterSave: false }))}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>{editModal.label}</Text>
            <TextInput
              style={[styles.modalInput, !!editError && {borderColor:colors.danger,borderWidth:2}]}
              maxLength={editModal.field==='full_name'?PUBLIC_NAME_MAX:editModal.field==='business_name'?BUSINESS_NAME_MAX:undefined}
              value={editModal.value}
              onChangeText={v => {setEditError('');setEditModal(m => ({ ...m, value: v }))}}
              keyboardType={editModal.keyboardType}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={saveEdit}
              placeholder={`Enter ${editModal.label.toLowerCase()}`}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={editModal.label}
            />
            {!!editError && <Text accessibilityRole="alert" style={{color:colors.danger,marginBottom:12}}>{editError}</Text>}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={() => setEditModal(m => ({ ...m, visible: false }))}
                accessibilityRole="button"
                accessibilityLabel="Cancel">
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSave, saving && { opacity: 0.6 }]}
                onPress={saveEdit}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel="Save changes">
                <Text style={styles.modalSaveText}>{saving ? 'Saving…' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f0f0f0' },
  center: { justifyContent: 'center', alignItems: 'center' },

  // ─── Fixed green header ───────────────────────────────────────────────────
  header: {
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  brandLabel:  { fontSize: 12, fontWeight: '700', color: colors.accent, letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 6 },
  headerBack:  { fontSize: 15, fontWeight: '600', color: colors.primary, marginBottom: 6 },
  headerLabel: {
    fontSize: 28,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },

  // ─── Hub summary card ──────────────────────────────────────────────────────
  summaryCard: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ececec',
    marginHorizontal: 16,
    padding: 18,
    alignItems: 'center',
  },
  summaryLeft:    { flex: 1, alignItems: 'center', paddingRight: 12 },
  summaryDivider: { width: 1, alignSelf: 'stretch', backgroundColor: '#ececec', marginVertical: 4 },
  summaryRight:   { flex: 1, paddingLeft: 18, gap: 14 },
  summaryName:     { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginTop: 10, textAlign: 'center' },
  summaryLocation: { fontSize: 12, color: colors.textMuted, marginTop: 2, textAlign: 'center' },
  summaryTap:      { alignItems: 'center', alignSelf: 'stretch', minHeight: 44, justifyContent: 'center' },
  summaryAvailability:         { marginTop: 6, minHeight: 32, justifyContent: 'center' },
  summaryAvailabilityText:     { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
  summaryAvailabilityPositive: { color: colors.primary, fontWeight: '600' },
  summaryChange:               { color: colors.primary, fontWeight: '700', textDecorationLine: 'underline' },
  stat:      {},
  statNum:   { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  statLabel: { fontSize: 12, color: colors.textMuted, marginTop: 1 },

  // ─── Profile details preview / skills ───────────────────────────────────────
  previewCard:          { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: '#ececec', padding: 16, marginBottom: 22 },
  previewTop:           { flexDirection: 'row', alignItems: 'center', gap: 14 },
  previewText:          { flex: 1 },
  previewName:          { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  previewMeta:          { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  previewBio:           { fontSize: 14, lineHeight: 20, color: colors.textPrimary, marginTop: 14 },
  previewBioPrompt:     { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginTop: 10 },
  previewBioPromptText: { flex: 1, fontSize: 14, color: colors.primary, fontWeight: '600' },
  previewLink:          { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, marginTop: 6, borderTopWidth: 1, borderTopColor: '#f2f2f2', paddingTop: 8 },
  previewLinkText:      { flex: 1, fontSize: 14, fontWeight: '600', color: colors.primary },
  skillsSummary:        { padding: 14, borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  skillsEmpty:          { fontSize: 14, color: colors.textMuted },
  skillSearch:          { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, minHeight: 46 },
  skillSearchInput:     { flex: 1, fontSize: 15, color: colors.textPrimary, paddingVertical: 10 },
  skillsCount:          { fontSize: 12, color: colors.textMuted, marginTop: 8, marginBottom: 10, marginLeft: 4 },

  // ─── Hub groups / log out ──────────────────────────────────────────────────
  hubGroups:     { paddingHorizontal: 16, marginTop: 20 },
  logout:        { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 24, marginTop: 4 },
  logoutText:    { fontSize: 15, fontWeight: '600', color: colors.danger },
  logoutVersion: { textAlign: 'center', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  rowSubPadded:  { fontSize: 12, color: colors.textMuted, marginTop: -12, marginHorizontal: 4 },

  // ─── Avatar ────────────────────────────────────────────────────────────────
  avatarWrap: { position: 'relative' },
  avatarCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3,
    borderColor: colors.primary,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBg:       { backgroundColor: colors.primaryLight },
  avatarImg:      { width: '100%', height: '100%' },
  avatarInitials: { fontSize: 28, fontWeight: 'bold', color: colors.primary },
  cameraBtn: {
    position: 'absolute',
    bottom: 0,
    right: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    // Brand green with a white ring so the white camera icon shows.
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    elevation: 4,
  },
  cameraBtnText: { fontSize: 12 },

  // ─── Body / sections ───────────────────────────────────────────────────────
  body: { padding: 16, paddingTop: 4 },

  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
    marginTop: 4,
  },

  // ─── Card / rows ──────────────────────────────────────────────────────────
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 22,
    borderWidth: 1,
    borderColor: '#ececec',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 54,
  },
  rowBorder:      { borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  rowLeft:        { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 },
  rowLabelWrap:   { flex: 1 },
  rowSub:         { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  rowIcon:        { fontSize: 16, marginRight: 12, width: 22, textAlign: 'center' },
  rowLabel:       { fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  rowLabelDanger: { color: colors.danger, fontWeight: '600' },
  rowRight:       { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0, maxWidth: '55%' },
  rowValue:       { fontSize: 13, color: colors.textMuted, textAlign: 'right', flexShrink: 1 },
  rowChevron:     { fontSize: 20, color: colors.textMuted, lineHeight: 24 },
  rowChevronDanger: { color: '#e57373' },

  availabilityCard: { padding: 14 },
  availabilityHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  availabilityCurrentIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  availabilityCurrentIconPositive: { backgroundColor: colors.primaryLight },
  availabilityCurrentIconLimited: { backgroundColor: colors.warningLight },
  availabilityTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  availabilityCurrent: { fontSize: 12.5, color: colors.textSecondary, marginTop: 2 },
  availabilityIntro: { fontSize: 12.5, lineHeight: 18, color: colors.textSecondary, marginTop: 12, marginBottom: 10 },
  availabilityOptions: { gap: 7 },
  availabilityOption: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10 },
  availabilityOptionSelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  availabilityOptionLabel: { fontSize: 13.5, fontWeight: '600', color: colors.textPrimary },
  availabilityOptionLabelSelected: { color: colors.primary },
  availabilityOptionSub: { fontSize: 11.5, lineHeight: 16, color: colors.textMuted, marginTop: 1 },
  availabilityFreshness: { fontSize: 11.5, lineHeight: 16, color: colors.textMuted, marginTop: 10 },
  availabilityDateHint: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginBottom: 12 },
  availabilityDateField: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, marginBottom: 10 },
  availabilityDateValue: { color: colors.textPrimary, fontWeight: '600' },

  opportunityCard: { padding: 14 },
  opportunityTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  opportunityIntro: { fontSize: 12.5, lineHeight: 18, color: colors.textSecondary, marginTop: 4, marginBottom: 12 },
  modeOptions: { gap: 8 },
  modeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modeOptionSelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.primary },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary },
  modeLabel: { fontSize: 13.5, fontWeight: '600', color: colors.textPrimary },
  modeLabelSelected: { color: colors.primary },
  modeSub: { fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
  opportunityDivider: { height: 1, backgroundColor: '#ecefec', marginVertical: 16 },
  opportunityFieldLabel: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginBottom: 8 },
  radiusOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  radiusChip: {
    flex: 1,
    minWidth: 62,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingVertical: 8,
  },
  radiusChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  radiusChipText: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary },
  radiusChipTextSelected: { color: colors.white },
  locationWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: 9,
    backgroundColor: '#fff8df',
  },
  locationWarningText: { flex: 1, fontSize: 12, lineHeight: 17, color: '#765300' },
  opportunitySwitches: {
    borderWidth: 1,
    borderColor: '#ececec',
    borderRadius: 10,
    overflow: 'hidden',
    marginTop: 14,
  },

  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: colors.background,
    borderWidth: 1.5, borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  chipText:         { fontSize: 12, fontWeight: '500', color: colors.textSecondary },
  chipTextSelected: { color: colors.primary, fontWeight: '700' },
  savingText: { fontSize: 12, color: colors.textMuted, marginBottom: 8 },
  qualInlineInput: {
    flex: 1, borderWidth: 1.5, borderColor: colors.primary, borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, color: colors.textPrimary,
  },
  qualConfirmBtn: {
    backgroundColor: colors.primary, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center',
  },
  qualConfirmText: { color: colors.white, fontWeight: '700', fontSize: 13 },

  // "I also provide" toggle card on the main Account screen
  provideCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginHorizontal: 16,
    marginTop: 16,
  },
  provideTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  provideSub:   { fontSize: 12.5, color: colors.textSecondary, marginTop: 2 },

  // ─── Location modal ───────────────────────────────────────────────────────
  locationOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  locationBox: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 40,
    minHeight: 380,
  },
  locationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  locationTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  locationClose: { fontSize: 16, color: colors.textMuted, fontWeight: '600', padding: 4 },
  locationHint:  { fontSize: 13, color: colors.textSecondary, marginBottom: 16 },
  locationCancelBtn: {
    marginTop: 16,
    paddingVertical: 14,
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  locationCancelText: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },

  // ─── Edit modal ───────────────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalBox: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 24,
    width: '100%',
    maxWidth: 380,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 },
  modalInput: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 13,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 20,
    backgroundColor: '#fafafa',
  },
  modalActions:     { flexDirection: 'row', gap: 10 },
  modalCancel: {
    flex: 1, borderRadius: 10, paddingVertical: 14, alignItems: 'center',
    borderWidth: 1.5, borderColor: colors.border, minHeight: 52, justifyContent: 'center',
  },
  modalCancelText: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  modalSave: {
    flex: 1, borderRadius: 10, paddingVertical: 14, alignItems: 'center',
    backgroundColor: colors.primary, minHeight: 52, justifyContent: 'center',
  },
  modalSaveText: { fontSize: 14, fontWeight: '700', color: colors.white },
})
