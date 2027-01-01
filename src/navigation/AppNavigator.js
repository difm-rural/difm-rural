import {GUEST_INTENT_KEY, parseGuestIntent, guestIntentDestination} from '../lib/guestIntent'
import PropertyMapScreen from '../screens/PropertyMapScreen'
import MyBusinessScreen from '../screens/MyBusinessScreen'
import MyPropertyScreen from '../screens/MyPropertyScreen'
import PropertyNetworkScreen from '../screens/PropertyNetworkScreen'
import { setCurrentScreen } from '../lib/currentScreen'
import { NavigationContainer, useNavigationContainerRef, getFocusedRouteNameFromRoute } from '@react-navigation/native'
import { tabRootAction } from '../../shared/stackNavigation'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, AppState, Image, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from '../lib/supabase'
import { loadOwnProfile } from '../lib/ownProfile'
import { colors } from '../theme/tokens'
import { updateLastSeen } from '../lib/preferences'
import { clearSessionTokens, isBiometricEnabled, saveSession } from '../lib/biometrics'
import { registerForPushNotifications, pendingMaintenanceNotice, addPushResponseListener } from '../lib/push'

// ─── Tab screens ──────────────────────────────────────────────────────────────
import HomeTabScreen     from '../screens/tabs/HomeTabScreen'
import JobsTabScreen     from '../screens/tabs/JobsTabScreen'
import BrowseTabScreen   from '../screens/tabs/BrowseTabScreen'
import ActivityTabScreen from '../screens/tabs/ActivityTabScreen'
import AccountTabScreen  from '../screens/tabs/AccountTabScreen'
import ConnectedAssistantsScreen from '../screens/ConnectedAssistantsScreen'
import NotificationsScreen from '../screens/NotificationsScreen'
import HowItWorksScreen from '../screens/HowItWorksScreen'
import { onBadgeRefresh, requestBadgeRefresh } from '../lib/badgeEvents'
import { watchNotifications } from '../lib/liveNotifications'
import { canResumeGuestAction, listingEnquiryNavigationState, parsePendingListingEnquiry, PENDING_LISTING_ENQUIRY_KEY } from '../lib/listingEnquiry'
import { ONBOARDING_DESTINATIONS } from '../lib/onboarding'
import { claimReferralInvite, clearPendingReferral, readPendingReferral, savePendingReferral } from '../lib/referrals'
import { referralErrorMessage, referralTokenFromUrl } from '../../shared/referrals'

// ─── Post job wizard screens ──────────────────────────────────────────────────
import PostJobStep1JobType  from '../screens/postjob/PostJobStep1JobType'
import PostJobStep2Location from '../screens/postjob/PostJobStep2Location'
import PostJobStep3Details  from '../screens/postjob/PostJobStep3Details'
import PostJobStep4Budget   from '../screens/postjob/PostJobStep4Budget'
import PostJobStep5Review   from '../screens/postjob/PostJobStep5Review'
import JobPostedScreen      from '../screens/postjob/JobPostedScreen'
import { PostJobProvider }  from '../context/PostJobContext'
import { useUser }          from '../context/UserContext'
import { useModeTheme }     from '../theme/modeTheme'
import { useMode }          from '../context/ModeContext'
import { ensureMode }       from '../lib/modeSwitch'

// ─── Shared screens pushed within tab stacks ──────────────────────────────────
import ManageTaskScreen     from '../screens/ManageTaskScreen'
import JobDetailScreen      from '../screens/JobDetailScreen'
import PrivateChat from '../screens/ChatScreen'
import MessagesScreen from '../screens/MessagesScreen'
import ServiceDetailScreen  from '../screens/ServiceDetailScreen'
import ServiceBookingDetailScreen from '../screens/ServiceBookingDetailScreen'
import BookingConfirmScreen from '../screens/BookingConfirmScreen'
import CreateServiceScreen  from '../screens/CreateServiceScreen'
import MyServicesScreen     from '../screens/MyServicesScreen'
import ProfileScreen        from '../screens/ProfileScreen'

import JobFeedScreen           from '../screens/JobFeedScreen'
import MyJobsScreen            from '../screens/MyJobsScreen'
import RequesterProfileScreen  from '../screens/RequesterProfileScreen'
import ProviderProfileScreen   from '../screens/ProviderProfileScreen'
import ReviewsListScreen       from '../screens/ReviewsListScreen'
import ConnectionsScreen       from '../screens/ConnectionsScreen'
import ConnectionDetailScreen  from '../screens/ConnectionDetailScreen'
import SavedInterestsScreen    from '../screens/SavedInterestsScreen'
import InvitedJobsScreen       from '../screens/InvitedJobsScreen'
import OnboardingScreen        from '../screens/OnboardingScreen'

import LocationPickerScreen from '../components/LocationPickerScreen'
import AreaTracerScreen     from '../components/AreaTracerScreen'
import JobMapScreen         from '../components/JobMapScreen'
import Icon                 from '../components/Icon'

// ─── Guest / unauthenticated screens ─────────────────────────────────────────
import LandingScreen          from '../screens/LandingScreen'
import LoginScreen            from '../screens/LoginScreen'
import GuestJobFeedScreen     from '../screens/GuestJobFeedScreen'
import GuestJobDetailScreen   from '../screens/GuestJobDetailScreen'
import { JOB_PUBLIC_COLUMNS } from '../../shared/selectColumns'

const GuestStack     = createNativeStackNavigator()
const OnboardingNav  = createNativeStackNavigator()
const Tab            = createBottomTabNavigator()
const HomeNav        = createNativeStackNavigator()
const JobsNav        = createNativeStackNavigator()
const BrowseNav      = createNativeStackNavigator()
const ActivityNav    = createNativeStackNavigator()
const AccountNav     = createNativeStackNavigator()

const STACK_OPTS = { headerShown: false, animation: 'slide_from_right', animationDuration: 220 }

// ─── Per-tab stack navigators ─────────────────────────────────────────────────
function HomeStackNav() {
  return (
    <HomeNav.Navigator screenOptions={STACK_OPTS}>
      <HomeNav.Screen name="Dashboard"          component={HomeTabScreen}        />
      <HomeNav.Screen name="PostJob"              component={PostJobStep1JobType}  />
      <HomeNav.Screen name="PostJobStep2Location" component={PostJobStep2Location} />
      <HomeNav.Screen name="PostJobStep3Details"  component={PostJobStep3Details}  />
      <HomeNav.Screen name="PostJobStep4Budget"   component={PostJobStep4Budget}   />
      <HomeNav.Screen name="PostJobStep5Review"   component={PostJobStep5Review}   />
      <HomeNav.Screen name="JobPosted"            component={JobPostedScreen}      />
      <HomeNav.Screen name="JobFeed"             component={JobFeedScreen}        />
      <HomeNav.Screen name="ManageTask"         component={ManageTaskScreen}     />
      <HomeNav.Screen name="JobDetail"     component={JobDetailScreen}     />
      <HomeNav.Screen name="Chat"          component={ChatScreen}          />
      <HomeNav.Screen name="CreateService"       component={CreateServiceScreen}      />
      <HomeNav.Screen name="MyServices"          component={MyServicesScreen}         />
      <HomeNav.Screen name="ServiceDetail"       component={ServiceDetailScreen}      />
      <HomeNav.Screen name="ServiceBookingDetail" component={ServiceBookingDetailScreen} />
      <HomeNav.Screen name="BookingConfirm"      component={BookingConfirmScreen}     />
      <HomeNav.Screen name="RequesterProfile"    component={RequesterProfileScreen}   />
      <HomeNav.Screen name="ProviderProfile"     component={ProviderProfileScreen}    />
      <HomeNav.Screen name="ReviewsList"         component={ReviewsListScreen}        />
      <HomeNav.Screen name="LocationPicker"      component={LocationPickerScreen}     />
      <HomeNav.Screen name="AreaTracer"          component={AreaTracerScreen}         />
      <HomeNav.Screen name="JobMap"              component={JobMapScreen}             />
      <HomeNav.Screen name="Notifications"       component={NotificationsScreen}      />
      <HomeNav.Screen name="MyBusiness" component={MyBusinessScreen} />
      <HomeNav.Screen name="MyProperty" component={MyPropertyScreen} />
      <HomeNav.Screen name="PropertyMap"         component={PropertyMapScreen} />
      <HomeNav.Screen name="PropertyNetwork"     component={PropertyNetworkScreen} />
      <HomeNav.Screen name="Connections"         component={ConnectionsScreen}        />
      <HomeNav.Screen name="ConnectionDetail"    component={ConnectionDetailScreen}   />
      <HomeNav.Screen name="InvitedJobs"         component={InvitedJobsScreen}        />
    </HomeNav.Navigator>
  )
}

function JobsStackNav() {
  return (
    <JobsNav.Navigator screenOptions={STACK_OPTS}>
      <JobsNav.Screen name="JobsBoard"            component={JobsTabScreen}        />
      <JobsNav.Screen name="PostJob"              component={PostJobStep1JobType}  />
      <JobsNav.Screen name="PostJobStep2Location" component={PostJobStep2Location} />
      <JobsNav.Screen name="PostJobStep3Details"  component={PostJobStep3Details}  />
      <JobsNav.Screen name="PostJobStep4Budget"   component={PostJobStep4Budget}   />
      <JobsNav.Screen name="PostJobStep5Review"   component={PostJobStep5Review}   />
      <JobsNav.Screen name="JobPosted"            component={JobPostedScreen}      />
      <JobsNav.Screen name="JobDetail"            component={JobDetailScreen}      />
      <JobsNav.Screen name="SavedInterests"        component={SavedInterestsScreen} />
      <JobsNav.Screen name="ManageTask"           component={ManageTaskScreen}     />
      <JobsNav.Screen name="ServiceBookingDetail" component={ServiceBookingDetailScreen} />
      <JobsNav.Screen name="Chat"                 component={ChatScreen}           />
      <JobsNav.Screen name="RequesterProfile"     component={RequesterProfileScreen} />
      <JobsNav.Screen name="ProviderProfile"      component={ProviderProfileScreen}  />
      <JobsNav.Screen name="ReviewsList"          component={ReviewsListScreen}      />
      <JobsNav.Screen name="LocationPicker"       component={LocationPickerScreen}   />
      <JobsNav.Screen name="AreaTracer"           component={AreaTracerScreen}       />
      <JobsNav.Screen name="JobMap"               component={JobMapScreen}           />
      <JobsNav.Screen name="Notifications"        component={NotificationsScreen}    />
      <JobsNav.Screen name="InvitedJobs"          component={InvitedJobsScreen}      />
      <JobsNav.Screen name="HowItWorks"           component={HowItWorksScreen}       />
    </JobsNav.Navigator>
  )
}

function BrowseStackNav() {
  return (
    <BrowseNav.Navigator screenOptions={STACK_OPTS}>
      <BrowseNav.Screen name="BrowseMain"    component={BrowseTabScreen}     />
      <BrowseNav.Screen name="JobFeed"      component={JobFeedScreen}       />
      <BrowseNav.Screen name="JobDetail"     component={JobDetailScreen}     />
      <BrowseNav.Screen name="ManageTask"    component={ManageTaskScreen}    />
      <BrowseNav.Screen name="ServiceDetail" component={ServiceDetailScreen} />
      <BrowseNav.Screen name="ServiceBookingDetail" component={ServiceBookingDetailScreen} />
      <BrowseNav.Screen name="BookingConfirm" component={BookingConfirmScreen} />
      <BrowseNav.Screen name="MyServices"      component={MyServicesScreen}       />
      <BrowseNav.Screen name="CreateService"   component={CreateServiceScreen}    />
      <BrowseNav.Screen name="LocationPicker"  component={LocationPickerScreen}   />
      <BrowseNav.Screen name="Chat"            component={ChatScreen}             />
      <BrowseNav.Screen name="RequesterProfile" component={RequesterProfileScreen} />
      <BrowseNav.Screen name="ProviderProfile"  component={ProviderProfileScreen}  />
      <BrowseNav.Screen name="ReviewsList"      component={ReviewsListScreen}      />
      <BrowseNav.Screen name="JobMap"           component={JobMapScreen}           />
      <BrowseNav.Screen name="HowItWorks"       component={HowItWorksScreen}       />
    </BrowseNav.Navigator>
  )
}

function ActivityStackNav() {
  return (
    <ActivityNav.Navigator screenOptions={STACK_OPTS}>
      <ActivityNav.Screen name="ActivityMain"  component={ActivityTabScreen}   />
      <ActivityNav.Screen name="ManageTask"    component={ManageTaskScreen}    />
      <ActivityNav.Screen name="PostJob"              component={PostJobStep1JobType}  />
      <ActivityNav.Screen name="PostJobStep2Location" component={PostJobStep2Location} />
      <ActivityNav.Screen name="PostJobStep3Details"  component={PostJobStep3Details}  />
      <ActivityNav.Screen name="PostJobStep4Budget"   component={PostJobStep4Budget}   />
      <ActivityNav.Screen name="PostJobStep5Review"   component={PostJobStep5Review}   />
      <ActivityNav.Screen name="JobPosted"            component={JobPostedScreen}      />
      <ActivityNav.Screen name="MyJobs"        component={MyJobsScreen}        />
      <ActivityNav.Screen name="JobDetail"     component={JobDetailScreen}     />
      <ActivityNav.Screen name="Chat"          component={ChatScreen}          />
      <ActivityNav.Screen name="Messages"      component={MessagesScreen}      />
      <ActivityNav.Screen name="ServiceDetail"      component={ServiceDetailScreen}    />
      <ActivityNav.Screen name="ServiceBookingDetail" component={ServiceBookingDetailScreen} />
      <ActivityNav.Screen name="BookingConfirm"     component={BookingConfirmScreen}   />
      <ActivityNav.Screen name="LocationPicker"     component={LocationPickerScreen}   />
      <ActivityNav.Screen name="AreaTracer"         component={AreaTracerScreen}       />
      <ActivityNav.Screen name="RequesterProfile"   component={RequesterProfileScreen} />
      <ActivityNav.Screen name="ProviderProfile"    component={ProviderProfileScreen}  />
      <ActivityNav.Screen name="ReviewsList"        component={ReviewsListScreen}      />
      <ActivityNav.Screen name="JobMap"             component={JobMapScreen}           />
      <ActivityNav.Screen name="Notifications"      component={NotificationsScreen}   />
      <ActivityNav.Screen name="InvitedJobs"        component={InvitedJobsScreen}     />
    </ActivityNav.Navigator>
  )
}

function AccountStackNav() {
  return (
    <AccountNav.Navigator screenOptions={STACK_OPTS}>
      <AccountNav.Screen name="AccountMain"   component={AccountTabScreen}   />
      <AccountNav.Screen name="MyServices"    component={MyServicesScreen}   />
      <AccountNav.Screen name="CreateService" component={CreateServiceScreen} />
      <AccountNav.Screen name="Profile"       component={ProfileScreen}      />
      <AccountNav.Screen name="ServiceDetail"  component={ServiceDetailScreen}  />
      <AccountNav.Screen name="ServiceBookingDetail" component={ServiceBookingDetailScreen} />
      <AccountNav.Screen name="BookingConfirm" component={BookingConfirmScreen} />
      <AccountNav.Screen name="LocationPicker" component={LocationPickerScreen} />
      <AccountNav.Screen name="Chat"            component={ChatScreen}            />
      <AccountNav.Screen name="ProviderProfile" component={ProviderProfileScreen} />
      <AccountNav.Screen name="ReviewsList"     component={ReviewsListScreen}     />
      <AccountNav.Screen name="Connections"       component={ConnectionsScreen}        />
      <AccountNav.Screen name="ConnectionDetail"  component={ConnectionDetailScreen}   />
      <AccountNav.Screen name="SavedInterests"     component={SavedInterestsScreen}     />
      <AccountNav.Screen name="ConnectedAssistants" component={ConnectedAssistantsScreen} />
      <AccountNav.Screen name="HowItWorks"         component={HowItWorksScreen}         />
    </AccountNav.Navigator>
  )
}

// ─── Custom tab bar ───────────────────────────────────────────────────────────
const TAB_DEFS = [
  { name: 'Home',     label: 'Home'     },
  { name: 'Jobs',     label: 'Jobs'     },
  { name: 'Browse',   label: 'Offerings' },
  { name: 'Activity', label: 'Activity' },
  { name: 'Account',  label: 'Account'  },
]

// Root screen of each tab's stack — tapping a tab returns here.
const TAB_ROOT = {
  Home:     'Dashboard',
  Jobs:     'JobsBoard',
  Browse:   'BrowseMain',
  Activity: 'ActivityMain',
  Account:  'AccountMain',
}

// Screens that keep the bottom tab bar: every tab root, plus job management.
// Everything else (detail / workflow screens) hides it.
const TAB_BAR_ROUTES = new Set([...Object.values(TAB_ROOT), 'ManageTask', 'Notifications', 'Messages'])

const TAB_ICONS = {
  Home:     ['home-outline', 'home'],
  Jobs:     ['hammer-outline', 'hammer'],
  Browse:   ['construct-outline', 'construct'],
  Activity: ['list-outline', 'list'],
}

function TabIcon({ name, active, avatarUrl, theme }) {
  // Active Home/Activity/Account icon and the avatar ring follow the mode (useModeTheme).
  const c = active ? theme.primary : colors.textMuted
  if (name === 'Account') {
    if (avatarUrl) {
      return (
        <View style={[
          tabStyles.avatarThumb,
          active ? [tabStyles.avatarThumbActive, { borderColor: theme.primary }] : tabStyles.avatarThumbInactive,
        ]}>
          <Image source={{ uri: avatarUrl }} style={tabStyles.avatarThumbImg} />
        </View>
      )
    }
    return <Icon name={active ? 'person-circle' : 'person-circle-outline'} size={26} color={c} />
  }
  const [outline, filled] = TAB_ICONS[name] || ['ellipse-outline', 'ellipse']
  // Every tab icon is neutral grey, and the active one mode primary, like its
  // label. Type colours (amber jobs, blue listings) stay on the cards only.
  return <Icon name={active ? filled : outline} size={24} color={c} />
}

// Changing the recipient on an existing Chat route must also reset the
// message list, visible-message cursor and unsent draft.
function ChatScreen(props) {
  const { bookingId, jobId, serviceId, otherUserId } = props.route.params
  return <PrivateChat key={[bookingId,jobId,serviceId,otherUserId].join(':')} {...props}/>
}

function CustomTabBar({ state, navigation, activityBadge, messageBadge, jobsBadge, servicesBadge, clearJobsBadge, clearServicesBadge }) {
  const insets = useSafeAreaInsets()
  const { avatarUrl } = useUser()
  const theme = useModeTheme()
  const { mode } = useMode()

  // Hide tab bar on pushed detail/workflow screens, keep it on tab roots and
  // job management. getFocusedRouteNameFromRoute reliably reports the focused
  // nested screen (it returns undefined on a tab's root → keep the bar).
  const activeRoute = state.routes[state.index]
  const focusedRoute = getFocusedRouteNameFromRoute(activeRoute)
  if (focusedRoute && !TAB_BAR_ROUTES.has(focusedRoute)) return null

  return (
    <View style={[tabStyles.bar, { paddingBottom: insets.bottom, height: 60 + insets.bottom }]}>
      {state.routes.map((route, index) => {
        const tab      = TAB_DEFS[index]
        const isFocused = state.index === index
        // Activity's dot covers both modes, so nothing is missed. The new-jobs
        // dot only shows in Work and the new-listings dot only in Property:
        // in the other mode those lists are hidden, so the dot would lead nowhere.
        const badge = route.name === 'Activity' ? activityBadge
          : route.name === 'Jobs' ? (mode === 'work' ? jobsBadge : 0)
          : route.name === 'Browse' ? (mode === 'property' ? servicesBadge : 0) : 0

        return (
          <TouchableOpacity
            key={route.key}
            style={tabStyles.tab}
            onPress={() => {
              if (route.name === 'Jobs') clearJobsBadge?.()
              if (route.name === 'Browse') clearServicesBadge?.()
              // Return to the existing root rather than navigating to a new
              // root route above Notifications/Chat in the tab's stack.
              const rootAction = tabRootAction(route.state, TAB_ROOT[route.name])
              if (rootAction) navigation.dispatch(rootAction)
              navigation.navigate(route.name, { screen: TAB_ROOT[route.name], initial: false })
            }}
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityLabel={route.name === 'Activity' && messageBadge ? 'Activity, '+messageBadge+' unread messages' : tab.label}
            accessibilityState={{ selected: isFocused }}>
            <View style={tabStyles.iconWrap}>
              <TabIcon name={tab.name} active={isFocused} theme={theme} avatarUrl={tab.name === 'Account' ? avatarUrl : null} />
              {route.name === 'Activity' && messageBadge > 0
                ? <Text style={tabStyles.messageBadge}>{messageBadge > 99 ? '99+' : messageBadge}</Text>
                : badge > 0 && <View style={tabStyles.badge} />}
            </View>
            <Text style={[tabStyles.label, isFocused && [tabStyles.labelActive, { color: theme.primary }]]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

const tabStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderTopWidth: 0.5,
    borderTopColor: '#e0e0e0',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 10,
  },
  iconWrap: { position: 'relative', marginBottom: 4 },
  messageBadge: { position:'absolute', top:-5, right:-14, minWidth:18, paddingHorizontal:4,
    borderRadius:10, backgroundColor:'#ac2020', color:'white', fontWeight:'700', fontSize:12, textAlign:'center', lineHeight:18 },
  badge: {
    position: 'absolute',
    top: -2,
    right: -7,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#e53935',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  label:       { fontSize: 11, color: colors.textMuted, fontWeight: '500' },
  labelActive: { fontWeight: '700' },   // colour: mode primary, inline

  avatarThumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    overflow: 'hidden',
  },
  avatarThumbActive:   { borderWidth: 2 },   // colour: mode primary, inline
  avatarThumbInactive: { borderWidth: 1.5, borderColor: '#ccc' },
  avatarThumbImg: { width: 26, height: 26 },
})

// ─── Authenticated tab navigator ──────────────────────────────────────────────
function AuthenticatedApp({ activityBadge, messageBadge, jobsBadge, servicesBadge, clearJobsBadge, clearServicesBadge }) {
  return (
    <Tab.Navigator
      backBehavior="history"
      tabBar={(props) => (
        <CustomTabBar
          {...props}
          activityBadge={activityBadge} messageBadge={messageBadge}
          jobsBadge={jobsBadge}
          servicesBadge={servicesBadge}
          clearJobsBadge={clearJobsBadge}
          clearServicesBadge={clearServicesBadge}
        />
      )}
      screenOptions={{ headerShown: false }}>
      <Tab.Screen name="Home"     component={HomeStackNav}     />
      <Tab.Screen name="Jobs"     component={JobsStackNav}     />
      <Tab.Screen name="Browse"   component={BrowseStackNav}   />
      <Tab.Screen name="Activity" component={ActivityStackNav} />
      <Tab.Screen name="Account"  component={AccountStackNav}  />
    </Tab.Navigator>
  )
}

// ─── Onboarding navigator ─────────────────────────────────────────────────────
function OnboardingApp({ profile, onComplete }) {
  return (
    <OnboardingNav.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
      <OnboardingNav.Screen name="Onboarding">
        {() => <OnboardingScreen profile={profile} onComplete={onComplete} />}
      </OnboardingNav.Screen>
    </OnboardingNav.Navigator>
  )
}

// ─── Guest stack ──────────────────────────────────────────────────────────────
function GuestApp() {
  return (
    <GuestStack.Navigator screenOptions={STACK_OPTS}>
      <GuestStack.Screen name="Landing"         component={LandingScreen}        />
      <GuestStack.Screen name="Login"           component={LoginScreen}          />
      <GuestStack.Screen name="GuestJobFeed"    component={GuestJobFeedScreen}   />
      <GuestStack.Screen name="GuestJobDetail"  component={GuestJobDetailScreen} />
      <GuestStack.Screen name="GuestPostJob"          component={PostJobStep1JobType}  />
      <GuestStack.Screen name="PostJobStep2Location" component={PostJobStep2Location} />
      <GuestStack.Screen name="PostJobStep3Details"  component={PostJobStep3Details}  />
      <GuestStack.Screen name="PostJobStep4Budget"   component={PostJobStep4Budget}   />
      <GuestStack.Screen name="PostJobStep5Review"   component={PostJobStep5Review}   />
      <GuestStack.Screen name="ServicesList"        component={BrowseTabScreen}      />
      <GuestStack.Screen name="ServiceDetail"   component={ServiceDetailScreen}  />
      <GuestStack.Screen name="ProviderProfile" component={ProviderProfileScreen} />
      <GuestStack.Screen name="ReviewsList"     component={ReviewsListScreen}     />
      <GuestStack.Screen name="BookingConfirm"  component={BookingConfirmScreen} />
      <GuestStack.Screen name="LocationPicker"  component={LocationPickerScreen} />
      <GuestStack.Screen name="AreaTracer"      component={AreaTracerScreen}     />
    </GuestStack.Navigator>
  )
}

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function AppNavigator() {
  const [session,          setSession]          = useState(null)
  const [profile,          setProfile]          = useState(null)
  const [loading,          setLoading]          = useState(true)
  const [showOnboarding,   setShowOnboarding]   = useState(false)
  const [messageBadge, setMessageBadge] = useState(0)
  const [activityBadge,    setActivityBadge]    = useState(0)
  const [jobsBadge,        setJobsBadge]        = useState(0)
  const [servicesBadge,    setServicesBadge]    = useState(0)

  const navigationRef = useNavigationContainerRef()
  const sessionRef = useRef(null)
  const profileRef = useRef(null)
  const onboardingDestinationRef = useRef(null)
  useEffect(() => { sessionRef.current = session }, [session])
  useEffect(() => { profileRef.current = profile }, [profile])
  useEffect(() => {
    if (!session?.user?.id) return
    return watchNotifications(supabase, session.user.id, requestBadgeRefresh, AppState)
  }, [session?.user?.id])

  // Resolve the notice in the signed-in inbox, including after a cold start.
  const lastMaintenanceNotice = useRef(null)
  useEffect(() => {
    if (loading || !session?.user?.id || showOnboarding) return
    function openNotice(id) {
      if (!navigationRef.isReady() || (id && lastMaintenanceNotice.current === id)) return
      if (id) lastMaintenanceNotice.current = id
      navigationRef.navigate('Activity', {
        screen: 'Notifications', params: { openNotificationId: id },
      })
    }
    const sub = addPushResponseListener(response => {
      const id = response.notification.request.content.data?.maintenanceNotice
      if (id) pendingMaintenanceNotice()
      openNotice(id)
    })
    const pending = pendingMaintenanceNotice()
    if (pending) openNotice(pending)
    return () => sub.remove()
  }, [loading, session?.user?.id, showOnboarding, navigationRef])

  // Email deep links: difmrural://notification/<id>. We hand the id to the
  // Notifications screen rather than routing here, because the eventual targets
  // (Chat, JobDetail, ServiceBookingDetail) are nested inside that stack and
  // need a screen-level navigation object.
  useEffect(() => {
    let cancelled = false

    async function handleUrl(url) {
      if (!url) return
      const match = url.match(/notification\/([0-9a-fA-F-]{8,})/)
      if (!match) return
      const openNotificationId = match[1]

      // Cold start: wait briefly for navigation and the restored session.
      for (let i = 0; i < 40; i++) {
        if (cancelled) return
        if (navigationRef.isReady() && sessionRef.current) break
        await new Promise(resolve => setTimeout(resolve, 250))
      }
      if (cancelled || !navigationRef.isReady() || !sessionRef.current) return

      navigationRef.navigate('Activity', {
        screen: 'Notifications',
        params: { openNotificationId },
      })
    }

    Linking.getInitialURL().then(handleUrl).catch(() => {})
    const sub = Linking.addEventListener('url', event => handleUrl(event.url))
    return () => { cancelled = true; sub.remove() }
  }, [])

  useEffect(() => {
    // onAuthStateChange fires INITIAL_SESSION on subscribe with the restored
    // session, so it covers cold start — no separate getSession() needed.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      // Token refresh: just keep biometric tokens current, nothing else.
      if (event === 'TOKEN_REFRESHED') {
        if (session) {
          const enabled = await isBiometricEnabled()
          if (enabled) await saveSession(session.access_token, session.refresh_token)
        }
        return
      }

      // Clear only tokens on sign-out — keep the enabled flag so the next
      // OTP login silently refreshes them and biometric works on cold start.
      if (event === 'SIGNED_OUT') {
        await clearSessionTokens()
        setSession(null)
        setProfile(null)
        setMessageBadge(0)
        setActivityBadge(0)
        setJobsBadge(0)
        setServicesBadge(0)
        setLoading(false)
        return
      }

      // INITIAL_SESSION (cold start), SIGNED_IN (just logged in), USER_UPDATED
      setSession(session)
      if (session) {
        registerForPushNotifications() // fire-and-forget; reassigns this device to the current user
        fetchProfile(session.user.id)
      } else {
        setProfile(null)
        setLoading(false)
      }
    })

    const appStateSub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active' && sessionRef.current?.user?.id) {
        fetchBadgeCounts(sessionRef.current.user.id, profileRef.current)
      }
    })
    // Screens (e.g. the notifications inbox after mark-read) can ask for a refresh
    const unsubscribeBadges = onBadgeRefresh(() => {
      if (sessionRef.current?.user?.id) {
        fetchBadgeCounts(sessionRef.current.user.id, profileRef.current)
      }
    })
    return () => {
      subscription?.unsubscribe()
      appStateSub.remove()
      unsubscribeBadges()
    }
  }, [])

  // Resume a guest enquiry or job action only once the authenticated tabs are
  // mounted (after onboarding for new accounts). Enquiries restore a listing
  // beneath Chat so Back returns to the listing instead of the login screen.
  const authedTabsActive = canResumeGuestAction(session, profile, loading, showOnboarding)
  useEffect(() => {
    if (!authedTabsActive) return
    let cancelled = false
    async function openOnboardingDestination() {
      const destination = ONBOARDING_DESTINATIONS[onboardingDestinationRef.current]
      if (!destination) return
      for (let attempt = 0; attempt < 40; attempt++) {
        if (cancelled) return
        const root = navigationRef.isReady() ? navigationRef.getRootState() : null
        if (root?.routeNames?.includes(destination.tab)) {
          navigationRef.navigate(destination.tab, { screen: destination.screen, params: destination.params })
          onboardingDestinationRef.current = null
          return
        }
        await new Promise(resolve => setTimeout(resolve, 100))
      }
    }
    ;(async () => {
      try {
        const intentRaw = await AsyncStorage.getItem(GUEST_INTENT_KEY)
        if (cancelled) return
        if (intentRaw) {
          const intent = parseGuestIntent(intentRaw)
          if (!intent) await AsyncStorage.removeItem(GUEST_INTENT_KEY)
          else {
            const destination = await guestIntentDestination(supabase, intent)
            for (let attempt=0;attempt<40;attempt++) {
              if (cancelled) return
              const root = navigationRef.isReady() ? navigationRef.getRootState() : null
              if (root?.routeNames?.includes('Browse')) {
                if (destination) navigationRef.navigate(...destination)
                else Alert.alert('No longer available', 'Please look for another job or offering.')
                onboardingDestinationRef.current = null
                await AsyncStorage.removeItem(GUEST_INTENT_KEY)
                return
              }
              await new Promise(resolve=>setTimeout(resolve,100))
            }
            return
          }
        }
        const enquiryRaw = await AsyncStorage.getItem(PENDING_LISTING_ENQUIRY_KEY)
        if (cancelled) return
        if (enquiryRaw) {
          const pending = parsePendingListingEnquiry(enquiryRaw)
          if (!pending) {
            await AsyncStorage.removeItem(PENDING_LISTING_ENQUIRY_KEY)
          } else {
            // Wait for the authenticated tab tree, not just a ready guest or
            // onboarding navigator. Keep the intent until navigation succeeds.
            for (let attempt = 0; attempt < 40; attempt++) {
              if (cancelled) return
              const root = navigationRef.isReady() ? navigationRef.getRootState() : null
              if (root?.routeNames?.includes('Browse')) {
                navigationRef.resetRoot(listingEnquiryNavigationState(pending))
                onboardingDestinationRef.current = null
                await AsyncStorage.removeItem(PENDING_LISTING_ENQUIRY_KEY)
                return
              }
              await new Promise(resolve => setTimeout(resolve, 100))
            }
            return
          }
        }
        if (cancelled) return
        const raw = await AsyncStorage.getItem('pendingJobView')
        if (!raw) { await openOnboardingDestination(); return }
        await AsyncStorage.removeItem('pendingJobView')
        const parsed = JSON.parse(raw)
        const job = parsed?.job
        const fresh = parsed?.savedAt && Date.now() - parsed.savedAt < 60 * 60 * 1000
        if (!job || !fresh) { await openOnboardingDestination(); return }
        onboardingDestinationRef.current = null
        // The tab tree may still be mounting — retry until the ref is ready.
        const go = (attempt = 0) => {
          if (cancelled) return
          if (navigationRef.isReady()) {
            navigationRef.navigate('Jobs', { screen: 'JobDetail', params: { job } })
          } else if (attempt < 20) {
            setTimeout(() => go(attempt + 1), 100)
          }
        }
        go()
      } catch (e) {
        console.log('Error resuming pending guest action:', e)
      }
    })()
    return () => { cancelled = true }
  }, [authedTabsActive])

  // Recommendation links (difmrural://r/<token>, Referrals Phase 1). The token
  // is kept until they're signed in (and through onboarding), then claimed and
  // the job opened in the Jobs tab.
  const [referralLink, setReferralLink] = useState(0)
  useEffect(() => {
    async function handleUrl(url) {
      const token = referralTokenFromUrl(url)
      if (!token) return
      await savePendingReferral(token).catch(() => {})
      setReferralLink(value => value + 1)
      // Signed out (allowing a moment for a saved session to restore on cold start).
      setTimeout(() => {
        if (!sessionRef.current) Alert.alert('Sign in to see the job', 'Someone recommended you for a job. Sign in or create an account to see it.')
      }, 2500)
    }
    Linking.getInitialURL().then(handleUrl).catch(() => {})
    const sub = Linking.addEventListener('url', event => handleUrl(event.url))
    return () => sub.remove()
  }, [])
  useEffect(() => {
    if (!authedTabsActive) return undefined
    let cancelled = false
    ;(async () => {
      const token = await readPendingReferral().catch(() => null)
      if (!token || cancelled) return
      const { data: jobId, error } = await claimReferralInvite(token)
      await clearPendingReferral().catch(() => {})
      if (cancelled) return
      if (error || !jobId) {
        Alert.alert('Recommendation link', referralErrorMessage(error, 'This link couldn’t be opened. Ask the person who sent it for a new one.'))
        return
      }
      const { data: job } = await supabase.from('jobs_public').select(JOB_PUBLIC_COLUMNS).eq('id', jobId).maybeSingle()
      if (cancelled) return
      if (!job || job.status !== 'open') { Alert.alert('No longer available', 'This job has been filled or closed.'); return }
      for (let attempt = 0; attempt < 40; attempt++) {
        const root = navigationRef.isReady() ? navigationRef.getRootState() : null
        if (root?.routeNames?.includes('Jobs')) {
          // Recommended for a job = you'd be doing it: switch to My Work first.
          ensureMode('work')
          navigationRef.navigate('Jobs', { screen: 'JobDetail', params: { job } }); return
        }
        await new Promise(resolve => setTimeout(resolve, 100))
        if (cancelled) return
      }
    })()
    return () => { cancelled = true }
  }, [authedTabsActive, referralLink])

  function handleOnboardingComplete(destination = 'home') {
    onboardingDestinationRef.current = destination
    setShowOnboarding(false)
    if (profile?.id) fetchBadgeCounts(profile.id, profile)
  }

  async function fetchProfile(userId) {
    const { data } = await loadOwnProfile(supabase, userId)
    setProfile(data)
    setShowOnboarding(data?.onboarding_completed === false)
    setLoading(false)
    updateLastSeen()
    fetchBadgeCounts(userId, data)
  }

  async function fetchBadgeCounts(userId, prof) {
    try {
      // Everyone can both request and provide now, so run both branches
      // unconditionally — each contributes 0 when the user has nothing on that side.
      let activityCount = 0

      // Requester side: pending bids on my open jobs.
      const { data: jobs } = await supabase
        .from('jobs').select('id').eq('requester_id', userId).eq('status', 'open')
      if (jobs?.length > 0) {
        const { count: c } = await supabase
          .from('bids')
          .select('id', { count: 'exact', head: true })
          .in('job_id', jobs.map(j => j.id))
          .eq('status', 'pending')
        activityCount += (c || 0)
      }

      // Provider side: pending bookings on my services.
      const { count: bookingCount } = await supabase
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('provider_id', userId)
        .eq('status', 'pending')
      activityCount += (bookingCount || 0)

      // Unread notifications (Q&A replies, etc.)
      try {
        const { count: notifCount } = await supabase
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('read', false)
        activityCount += (notifCount || 0)
        const {count,error} = await supabase.from('notifications').select('id',{count:'exact',head:true})
          .eq('user_id',userId).eq('read',false).eq('type','new_message')
        if (!error && sessionRef.current?.user.id === userId) setMessageBadge(count || 0)
      } catch { /* notifications table may not exist yet */ }

      if (sessionRef.current?.user.id !== userId) return
      setActivityBadge(activityCount)

      // Tab badges: jobs and services posted in the last 24 hours by others
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      const [{ count: newJobs }, { count: newServices }] = await Promise.all([
        supabase.from('jobs_public').select('id', { count: 'exact', head: true })
          .eq('status', 'open').gte('created_at', yesterday).neq('requester_id', userId),
        supabase.from('services_public').select('id', { count: 'exact', head: true })
          .eq('is_active', true).is('closed_at', null).gte('created_at', yesterday).neq('provider_id', userId),
      ])
      setJobsBadge(newJobs || 0)
      setServicesBadge(newServices || 0)
    } catch (error) {
      console.log('Error fetching badge counts:', error)
    }
  }

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    )
  }

  return (
    <PostJobProvider key={session?.user?.id||'guest'} memberId={session?.user?.id}>
      <NavigationContainer ref={navigationRef}
        onReady={() => setCurrentScreen(navigationRef.getCurrentRoute()?.name)}
        onStateChange={() => setCurrentScreen(navigationRef.getCurrentRoute()?.name)}>
        {session && showOnboarding
          ? <OnboardingApp profile={profile} onComplete={handleOnboardingComplete} />
          : session
            ? <AuthenticatedApp
                activityBadge={activityBadge} messageBadge={messageBadge}
                jobsBadge={jobsBadge}
                servicesBadge={servicesBadge}
                clearJobsBadge={() => setJobsBadge(0)}
                clearServicesBadge={() => setServicesBadge(0)}
              />
            : <GuestApp />
        }
      </NavigationContainer>
    </PostJobProvider>
  )
}
