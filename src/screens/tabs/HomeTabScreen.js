import { UnreadMessages, useUnreadThreads } from '../../components/UnreadMessages'
import {rankOnTheGo} from '../../../shared/onTheGo'
import DevelopmentBadge from '../../components/DevelopmentBadge'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../../lib/supabase'
import JobDrafts from '../../components/JobDrafts'
import OfferDrafts from '../../components/OfferDrafts'
import ListingDrafts from '../../components/ListingDrafts'
import { colors, spacing } from '../../theme/tokens'
import NavRow from '../../components/NavRow'
import {fetchNotificationInbox} from '../../lib/notifications'
import Loading from '../../components/Loading'
import Icon from '../../components/Icon'
import {HOME_MODES,homeRole,workspaceHint,seasonalForMode} from '../../../shared/homeMode'
import {useMode} from '../../context/ModeContext'
import {MODE_ICONS,modeTheme,useModeTheme} from '../../theme/modeTheme'
import {assistantPending,businessHome,homeAttentionSummary} from '../../../shared/homeSummary'
import {homeMaintenance} from '../../../shared/maintenance'
import {loadPropertyNetwork} from '../../../shared/propertyNetwork'
import {loadPropertyJobs} from '../../../shared/propertyNetworkJobs'
import {attentionGroup,attentionLine,attentionRow,goLine,goStatus,rankAttention,rankRecent,unpostedNeeds,workGoRow,NEED_ROW} from '../../../shared/homeCompact'
import { onBadgeRefresh } from '../../lib/badgeEvents'
import { fetchInvitedJobsForProvider } from '../../lib/invites'
import { fetchSeasonalReminders, recordSeasonalEvent } from '../../lib/seasonalReminders'
import SeasonalReminderCard from '../../components/SeasonalReminderCard'
import FilledNearbySummary from '../../components/FilledNearbySummary'
import useNearbyBrowsing from '../../hooks/useNearbyBrowsing'
import { fetchActiveNextMoves } from '../../lib/nextMove'
import { takeRestartingFlag } from '../../lib/restartFlag'
import PatchSummaryCard, { PatchPromptCard } from '../../components/PatchSummaryCard'
import useAreaSummary from '../../hooks/useAreaSummary'

function PrimaryAction({ title, subtitle, onPress, variant = 'primary' }) {
  const isPrimary = variant === 'primary'
  const theme = useModeTheme()
  return (
    <TouchableOpacity
      style={[styles.actionCard, !subtitle && styles.actionCardCompact, isPrimary ? { backgroundColor: theme.primary } : [styles.secondaryAction, { borderColor: theme.tintBorder }]]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={title} accessibilityHint={subtitle}>
      <Text style={[styles.actionTitle, isPrimary ? { color: theme.onPrimary } : styles.secondaryActionText]}>
        {title}
      </Text>
      {!!subtitle && <Text style={[styles.actionSubtitle, isPrimary ? [styles.primaryActionSub, { color: theme.onPrimary }] : styles.secondaryActionSub]}>
        {subtitle}
      </Text>}
    </TouchableOpacity>
  )
}

export default function HomeTabScreen({ navigation }) {
  const threads = useUnreadThreads()
  const insets = useSafeAreaInsets()
  const nearby = useNearbyBrowsing()
  const {mode,setMode}=useMode()
  const theme=useModeTheme()
  // "Your patch this week" (My Work only): loads on focus while My Work is showing.
  const area=useAreaSummary({enabled:mode!=='property'})
  const [network,setNetwork]=useState(null)
  const [propertyJobs,setPropertyJobs]=useState(null)
  const [restarting,setRestarting]=useState(false)
  useEffect(()=>{takeRestartingFlag().then(setRestarting)},[])
  const loadRevision=useRef(0)
  const [unreadCount, setUnreadCount] = useState(null)
  const [invitedJobs, setInvitedJobs]   = useState(null)
  const [businessLine,setBusinessLine]=useState(null)
  const [campaigns, setSeasonalReminders] = useState([])
  const [seasonalExpanded, setSeasonalExpanded] = useState(false)
  // Everything in flight with a next move; "Needs attention" is the subset
  // that needs your action, "On the go" ranks them all.
  const [activeMoves, setActiveMoves]     = useState(null)
  const [loading, setLoading]           = useState(true)
  const [loadError,setLoadError]=useState(false)
  const [refreshing, setRefreshing]     = useState(false)
  const [fallbackCount, setUnreadMessages] = useState(0)
  const unreadMessages = threads?.reduce((sum,t)=>sum+t.count,0) ?? fallbackCount

  useFocusEffect(useCallback(() => { load() }, []))
  useFocusEffect(useCallback(() => {
    let active = true
    const unsubscribe = onBadgeRefresh(() => {
      if (active) load()
    })
    return () => { active = false; unsubscribe() }
  }, []))

  const [maintenance,setMaintenance]=useState(null)
  const [suggestions,setSuggestions]=useState(null)
  async function load() {
    const revision=++loadRevision.current
    setLoadError(false)
    try{
    const { data: { user } } = await supabase.auth.getUser()
    if (revision!==loadRevision.current)return
    if (!user){setActiveMoves(null);setUnreadCount(null);return}

    const [notifs, invited, reminders, active, propertyNetwork, business, ownJobs, maintenanceLine, pendingAI] = await Promise.all([
      fetchNotificationInbox({limit:0,countMessages:true}).catch(()=>null),
      fetchInvitedJobsForProvider(user.id,{strict:true}).catch(()=>null),
      fetchSeasonalReminders(),
      fetchActiveNextMoves(user.id,true,{strict:true}).catch(()=>null),
      loadPropertyNetwork(supabase,user.id).catch(()=>null),
      businessHome(supabase),
      loadPropertyJobs(supabase,user.id).catch(()=>null),
      homeMaintenance(supabase).catch(()=>null),
      assistantPending(supabase,user.id),
    ])
    if (revision!==loadRevision.current)return
    setUnreadCount(notifs?.unreadCount??null)
    setUnreadMessages(notifs?.unreadMessageCount||0)
    setInvitedJobs(invited)
    setSeasonalReminders(reminders)
    setActiveMoves(active)
    setMaintenance(maintenanceLine)
    setSuggestions(pendingAI)
    setNetwork(propertyNetwork)
    setPropertyJobs(ownJobs)
    setBusinessLine(business)
    }catch{if(revision===loadRevision.current)setLoadError(true)}
    finally{if(revision===loadRevision.current){setLoading(false);setRefreshing(false)}}
  }

  function onRefresh() {
    setRefreshing(true)
    load()
    if (mode!=='property') area.reload()
  }

  function dismissSeasonalReminder(campaign) {
    setSeasonalReminders(items => items.filter(item => item.id !== campaign.id))
    recordSeasonalEvent(campaign.id, 'dismiss')
  }

  function openSeasonalAction(campaign) {
    recordSeasonalEvent(campaign.id, 'action')
    if (campaign.primary_action === 'post_job') {
      navigation.getParent()?.navigate('Jobs', { screen: 'PostJob', params: { origin: 'Home' } })
    } else if (campaign.primary_action === 'browse_services') {
      navigation.getParent()?.navigate('Browse', { screen: 'BrowseMain' })
    } else if (campaign.primary_action === 'manage_profile') {
      navigation.getParent()?.navigate('Account', { screen: 'Profile' })
    }
  }

  const seasonalReminders=campaigns.filter(c=>seasonalForMode(c,mode))
  const visibleReminders=seasonalExpanded?seasonalReminders:seasonalReminders.slice(0,2)
  const seenReminders=useRef(new Set())
  useEffect(()=>{
    for(const reminder of visibleReminders){
      if(seenReminders.current.has(reminder.id))continue
      seenReminders.current.add(reminder.id)
      recordSeasonalEvent(reminder.id,'impression')
    }
  },[visibleReminders])

  const propertyMode=mode==='property'
  // The work-stage counts were removed (On the go lists that work by name, and
  // the counts overlapped); invitations keep one line, as Home's only way to them.
  const invitationCount=invitedJobs?.filter(invite=>invite.status==='pending'||invite.status==='seen').length||0
  const modeItems=(activeMoves||[]).filter(item=>item.viewerRole===homeRole(mode))
  // Keep optional reviews separate from active work and unposted needs.
  const needs=unpostedNeeds(network,propertyJobs?.jobs,propertyJobs?.links)
  const propertyAttention=rankAttention([
    ...modeItems.filter(item=>item.nextMove.needsAction).map(item=>({...item,kind:'move',group:attentionGroup(item.nextMove),line:attentionLine(item.title,item.nextMove),row:attentionRow(item.nextMove)})),
    ...needs.map(need=>({...need,kind:'need',group:'need',line:need.text,title:need.service.name,row:NEED_ROW})),
  ])
  const propertyGo=rankRecent(modeItems.filter(item=>!item.review&&!item.nextMove.needsAction).map(item=>{
    const at=item.arrivalAt||(item.entityType==='booking'?item.item?.scheduled_date:null)
    return {...item,line:goLine(item.title,item.nextMove,at),status:goStatus(item.nextMove,at)}
  }))
  // Items needing action per mode, so the mode Home didn't open on still shows them.
  const modeAttention={
    property:(activeMoves||[]).filter(item=>item.viewerRole==='requester'&&item.nextMove.needsAction).length,
    work:(activeMoves||[]).filter(item=>item.viewerRole==='provider'&&item.nextMove.needsAction).length
      +(invitedJobs?.filter(invite=>invite.status==='pending'||invite.status==='seen').length||0),
  }
  const actionSummary=homeAttentionSummary(loadError||activeMoves===null?null:modeItems.map(item=>({...item,needsAction:item.nextMove.needsAction})),
    propertyMode?0:invitedJobs?.filter(invite=>invite.status==='pending'||invite.status==='seen').length??null,unreadCount,
    propertyMode?{label:'My Work',count:modeAttention.work}:{label:'My Property',count:modeAttention.property},unreadMessages,!propertyMode&&!!(businessLine?.name||suggestions?.business||!suggestions||unreadCount===null))
  const nextMoves=actionSummary.items
  const optionalReviews=modeItems.filter(item=>item.review)
  // My Work On the go: waiting on someone else or in progress (what needs you is
  // in Needs attention), one NavRow each (shared/homeCompact workGoRow).
  const onTheGo=rankOnTheGo(modeItems.filter(item=>!item.review&&!item.nextMove.needsAction).map(item=>({...item,needsAction:false,row:workGoRow(item)})))
  const attention=nextMoves.slice(0,5)
  // Review prompts are skipped from the review itself ("Skip this review" in
  // ReviewModal); Home drops them on its next focus reload.
  function openAttentionItem(item) {
    if (item.entityType === 'job') {
      // Your question items open the job at your question, or at the answer.
      if (item.viewerRole === 'provider') navigation.navigate('JobDetail', { job: item.item,
        ...(item.kind === 'question' ? { focus: item.focus, questionId: item.questionId } : {}) })
      // "N questions" items open Manage job at the questions to answer;
      // "Review offers" items at the offers.
      else navigation.navigate('ManageTask', { job: item.item, bidCount: item.item.bidCount || 0,
        ...(item.item.unansweredQuestionCount > 0 ? { focus: 'questions' } : item.item.bidCount > 0 ? { focus: 'offers' } : {}) })
      return
    }
    navigation.navigate('ServiceBookingDetail', {
      booking: item.item,
      viewerRole: item.viewerRole,
    })
  }

  if (loading) {
    return (
      <View style={[styles.screen,{backgroundColor:theme.page}]}>
        {/* One centred block: "Restarting…" right after an update restart, else "Loading…". */}
        <View style={[styles.startup, { paddingTop: insets.top, backgroundColor: theme.page }]}>
          <Text style={styles.kicker}>Rural Connections</Text>
          <Loading label={restarting ? 'Restarting…' : 'Loading…'} style={{ flex: 0, paddingTop: 12 }} />
          {!restarting&&mode==='work'&&<TouchableOpacity accessibilityRole="button" style={{padding:16}} onPress={()=>navigation.navigate('MyBusiness')}>
            <Text style={styles.sectionLink}>Open My Business</Text>
          </TouchableOpacity>}
        </View>
      </View>
    )
  }

  return (
    <View style={[styles.screen,{backgroundColor:theme.page}]}>
      {/* Fixed header — stays put while content scrolls (matches the other tabs) */}
      <View style={[styles.header, { paddingTop: insets.top + 18, backgroundColor: theme.page }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>Rural Connections <DevelopmentBadge/></Text>
          <View style={styles.modeSwitch} accessibilityRole="radiogroup" accessibilityLabel="Home mode">
            {/* Each tab always wears its own mode's colours: solid when active, tint when not. */}
            {HOME_MODES.map(item=>{
              const own=modeTheme(item.id),active=mode===item.id,ink=active?own.onPrimary:own.ink
              return <TouchableOpacity key={item.id} style={[styles.modeButton,{backgroundColor:active?own.primary:own.tint,borderColor:active?own.primary:own.tintBorder}]}
                accessibilityRole="radio" accessibilityState={{checked:active}} onPress={()=>{setSeasonalExpanded(false);setMode(item.id)}}>
                <Icon name={MODE_ICONS[item.id]} size={18} color={ink}/>
                <Text style={[styles.modeLabel,{color:ink}]}>{item.label}{modeAttention[item.id]>0?` (${modeAttention[item.id]})`:''}</Text>
              </TouchableOpacity>
            })}
          </View>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: insets.bottom + 88 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}
        showsVerticalScrollIndicator={false}>

        <UnreadMessages threads={threads} navigation={navigation} home/>
        {!threads && unreadMessages>0&&<TouchableOpacity accessibilityRole="button" style={{paddingVertical:12}}
          onPress={()=>navigation.getParent()?.navigate('Activity',{screen:'Messages',initial:false,params:{unread:true}})}>
          <Text style={styles.sectionLink}>Messages · {unreadMessages} unread ›</Text>
        </TouchableOpacity>}
        <Text style={styles.workspaceHint}>{workspaceHint}</Text>
        <Text style={[styles.title, styles.homeHeading]} accessibilityRole="header">{HOME_MODES.find(item=>item.id===mode).heading}</Text>
        {(loadError||!activeMoves||!suggestions||unreadCount===null)&&<Text style={styles.subtitle} accessibilityRole="alert">Some activity could not be loaded. Pull down to try again.</Text>}
        {propertyMode ? <>
          <View style={styles.actionsGrid}>
            <PrimaryAction title="Post a job"
              onPress={()=>navigation.getParent()?.navigate('Jobs',{screen:'PostJob',params:{origin:'Home'}})}/>
            <PrimaryAction title="Find local help" variant="secondary"
              onPress={()=>navigation.getParent()?.navigate('Browse',{screen:'BrowseMain'})}/>
          </View>
          <NavRow theme={theme} style={{marginBottom:15}} icon="home-outline" title={maintenance?.title||'Manage my property'}
            subtitle={maintenance?.text||'Property summary unavailable. Open My Property to check.'}
            onPress={()=>maintenance?.setup?navigation.navigate('MyProperty',{seed:{openSetup:true}}):navigation.navigate('MyProperty')}/>
          <JobDrafts compact/>
          {suggestions?.property&&<NavRow theme={theme} icon="sparkles-outline" title="Property Inbox" subtitle={suggestions.property}
            onPress={()=>navigation.navigate('MyProperty',{openInbox:true})}/>}
        </> : <>
          <View style={styles.actionsGrid}>
            <PrimaryAction title="Find local jobs" subtitle="Browse jobs nearby."
              onPress={()=>navigation.getParent()?.navigate('Jobs',{screen:'JobsBoard'})}/>
            <PrimaryAction title={businessLine?.firstListing?'Add an offering':'Manage my offerings'}
              subtitle={businessLine?.offerings||'Advertise grazing, services and more'} variant="secondary"
              onPress={()=>businessLine?.firstListing?navigation.navigate('CreateService',{newListing:Date.now()}):navigation.navigate('MyServices')}/>
          </View>
          <NavRow theme={theme} style={[{marginBottom:15},!businessLine?.name&&{backgroundColor:'transparent'}]} icon="calendar-outline" title="Manage my business"
            subtitle={[businessLine?.name,businessLine?.detail||'Optional tools for regular providers'].filter(Boolean).join('\n')} onPress={()=>navigation.navigate('MyBusiness')}/>
          <OfferDrafts compact/>
          <ListingDrafts compact/>
          {suggestions?.business&&<NavRow theme={theme} icon="sparkles-outline" title="Business Inbox" subtitle={suggestions.business}
            onPress={()=>navigation.navigate('MyBusiness',{openInbox:true})}/>}
          {!unreadMessages&&!!actionSummary.text&&<Text style={styles.workEmpty}>{actionSummary.text}</Text>}
          {invitationCount>0&&<TouchableOpacity onPress={()=>navigation.navigate('InvitedJobs')} accessibilityRole="button"
            accessibilityLabel={invitationCount+' invitations to review'} style={{marginBottom:12}}>
            <Text style={styles.sectionLink}>{invitationCount} {invitationCount===1?'invitation':'invitations'} to review ›</Text>
          </TouchableOpacity>}
        </>}

        {propertyMode && <>
          {/* Needs attention: same label and rows as On the go (NavRow); the
              title is the job or listing, the subtitle the action needed. */}
          {propertyAttention.total > 0 && <View style={styles.goSection}>
            <View style={styles.seasonalHeader}>
              <Text style={[styles.activityHeading, { marginBottom: 0 }]}>Needs attention</Text>
              {propertyAttention.more > 0 && <TouchableOpacity onPress={()=>navigation.getParent()?.navigate('Activity')} accessibilityRole="button" accessibilityLabel={`See all ${propertyAttention.total} in Activity`}>
                <Text style={styles.sectionLink}>See all</Text></TouchableOpacity>}
            </View>
            <View style={styles.seasonalList}>
              {propertyAttention.shown.map(item=><NavRow theme={theme} key={item.kind==='need'?item.key:item.id} icon={item.row.icon}
                title={item.title} subtitle={item.row.subtitle} accessibilityLabel={item.line}
                onPress={()=>item.kind==='need'?navigation.navigate('PropertyNetwork',{area:item.area.id}):openAttentionItem(item)}/>)}
            </View>
          </View>}
          {/* On the go: one tappable row each. */}
          {propertyGo.total > 0 && <View style={styles.goSection}>
            <View style={styles.seasonalHeader}>
              <Text style={[styles.activityHeading, { marginBottom: 0 }]}>On the go</Text>
              {propertyGo.more > 0 && <TouchableOpacity onPress={()=>navigation.getParent()?.navigate('Jobs',{screen:'JobsBoard'})} accessibilityRole="button" accessibilityLabel={`See all ${propertyGo.total} in Jobs`}>
                <Text style={styles.sectionLink}>See all</Text></TouchableOpacity>}
            </View>
            <View style={styles.seasonalList}>
              {propertyGo.shown.map(item=><NavRow theme={theme} key={item.id} icon={item.entityType==='booking'?'calendar-outline':'hammer-outline'}
                title={item.title} subtitle={item.status} accessibilityLabel={item.line} onPress={()=>openAttentionItem(item)}/>)}
            </View>
          </View>}
        </>}

        {/* Needs attention (My Work): same label and NavRows as My Property;
            title = job or listing, subtitle = the action needed. */}
        {!propertyMode && attention.length > 0 && <View style={styles.goSection}>
          <View style={styles.seasonalHeader}>
            <Text style={[styles.activityHeading, { marginBottom: 0 }]}>Needs attention</Text>
            {nextMoves.length > attention.length && <TouchableOpacity onPress={()=>navigation.getParent()?.navigate('Activity')} accessibilityRole="button" accessibilityLabel={`See all ${nextMoves.length} in Activity`}>
              <Text style={styles.sectionLink}>See all</Text></TouchableOpacity>}
          </View>
          <View style={styles.seasonalList}>
            {attention.map(item=>{
              const row=attentionRow(item.nextMove)
              return <NavRow theme={theme} key={`${item.entityType}:${item.entityId}`} icon={row.icon} title={item.title} subtitle={row.subtitle}
                accessibilityLabel={`${item.title}. ${row.subtitle}`} onPress={()=>openAttentionItem(item)}/>
            })}
          </View>
        </View>}

        {/* On the go (My Work): same label and NavRows as My Property. */}
        {!propertyMode && onTheGo.total > 0 && <View style={styles.goSection}>
          <View style={styles.seasonalHeader}>
            <Text style={[styles.activityHeading, { marginBottom: 0 }]}>On the go</Text>
            {onTheGo.more > 0 && <TouchableOpacity onPress={()=>navigation.getParent()?.navigate('Activity')} accessibilityRole="button" accessibilityLabel={`See all ${onTheGo.total} in Activity`}>
              <Text style={styles.sectionLink}>See all</Text></TouchableOpacity>}
          </View>
          <View style={styles.seasonalList}>
            {onTheGo.shown.map(item=><NavRow theme={theme} key={`${item.entityType}:${item.entityId}`} icon={item.row.icon} title={item.title} subtitle={item.row.subtitle}
              accessibilityLabel={`${item.title}. ${item.row.subtitle}`} onPress={()=>openAttentionItem(item)}/>)}
          </View>
        </View>}

        {!propertyMode && <View style={styles.networkRow}>
          {area.summary&&!area.summary.is_active
            ?<PatchPromptCard onPress={()=>navigation.getParent()?.navigate('Account',{screen:'AccountMain',params:{openSection:'skills'}})}/>
            :<PatchSummaryCard summary={area.summary} loading={area.loading} error={area.error} onRetry={area.reload}
              hasLocation={area.hasLocation}
              onOpenStat={kind=>navigation.getParent()?.navigate('Jobs',{screen:'JobsBoard',params:{patch:kind}})}
              onOpenSettings={()=>navigation.getParent()?.navigate('Account',{screen:'AccountMain',params:{openSection:'notifications'}})}/>}
        </View>}

        {optionalReviews.length>0&&<View style={styles.goSection}>
          <Text accessibilityRole="header" style={styles.activityHeading}>Optional reviews</Text>
          {optionalReviews.map(item=><NavRow key={item.id} theme={theme} icon="star-outline"
            title={item.title} subtitle={item.nextMove.detail} accessibilityLabel={item.nextMove.detail+' · '+item.title}
            onPress={()=>openAttentionItem(item)}/>)}
        </View>}
        {seasonalReminders.length > 0 && (
          <View style={styles.seasonalSection}>
            <View style={styles.seasonalHeader}>
              <Text style={[styles.activityHeading, { marginBottom: 0 }]}>Useful right now</Text>
              {seasonalReminders.length > 2 && !seasonalExpanded && (
                <TouchableOpacity
                  onPress={() => setSeasonalExpanded(true)}
                  accessibilityRole="button"
                  accessibilityLabel="See all reminders">
                  <Text style={styles.sectionLink}>See all</Text>
                </TouchableOpacity>
              )}
            </View>
            {/* Vertical stack, not a rail (docs/UI_PATTERNS.md). */}
            <View style={styles.seasonalList}>
              {visibleReminders.map(campaign => (
                <SeasonalReminderCard
                  key={campaign.id}
                  campaign={campaign}
                  onAction={openSeasonalAction}
                  onDismiss={dismissSeasonalReminder}
                />
              ))}
            </View>
          </View>
        )}

        {/* Last section: recently filled jobs, one chip per category. */}
        <FilledNearbySummary point={nearby.point} radius={nearby.radius ?? 'any'} />

      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  startup: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  // Room under the headline now that there is no subtitle (web has the same gap).
  // flexShrink 0: the heading must never give up height to content below it (Android clipped it).
  homeHeading: { marginTop: 4, marginBottom: spacing.xl, flexShrink: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingBottom: 10,
    backgroundColor: colors.background,
  },
  kicker:     { fontSize: 12, letterSpacing: 1.5, fontWeight: '700', color: colors.accent, textTransform: 'uppercase', marginBottom: 6 },
  title:      { fontSize: 28, lineHeight: 32, fontWeight: '700', color: colors.textPrimary, flexShrink: 1 },
  subtitle: { fontSize: 14, color: colors.textSecondary, marginTop: 6 },

  actionsGrid: { flexDirection: 'row', gap: 14, marginBottom: 15 },
  actionCard:  { flex: 1, borderRadius: 12, padding: 16, minHeight: 84 },
  actionCardCompact: { minHeight: 56, paddingVertical: 14, justifyContent: 'center', alignItems: 'center' },

  // Toggle colours come from each mode's own palette (MODE_THEMES), inline.
  modeSwitch:{flexDirection:'row',gap:8},
  modeButton:{flex:1,minHeight:48,flexDirection:'row',gap:6,alignItems:'center',justifyContent:'center',borderRadius:10,borderWidth:1},
  modeLabel:{fontWeight:'700'},
  workspaceHint:{fontSize:13,lineHeight:18,color:colors.textSecondary,marginTop:spacing.sm,marginBottom:4},
  networkRow:   { marginVertical: 12 },   // the row itself is NavRow
  goSection:    { marginBottom: 12 },
  networkPreview:{flexDirection:'row',alignItems:'center',gap:14,padding:14,backgroundColor:colors.primaryLight,borderRadius:16,marginVertical:12},
  networkArt:{width:96,height:106,position:'relative'},
  miniNode:{position:'absolute',width:23,height:23,marginLeft:-11.5,marginTop:-11.5,borderRadius:12,backgroundColor:colors.white,alignItems:'center',justifyContent:'center'},
  miniGap:{backgroundColor:colors.warningLight},
  miniCentre:{position:'absolute',left:'50%',top:'50%',marginLeft:-15,marginTop:-15,width:30,height:30,borderRadius:15,backgroundColor:colors.primaryDark,alignItems:'center',justifyContent:'center'},
  workSummary:{flexDirection:'row',flexWrap:'wrap',marginVertical:12,backgroundColor:colors.primaryLight,borderRadius:14},
  workEmpty:{marginVertical:12,color:colors.textSecondary,lineHeight:20},
  workMetric:{width:'50%',padding:12,minHeight:55},
  metricNumber:{fontSize:19,fontWeight:'800',color:colors.primaryDark},
  metricLabel:{fontSize:13,color:colors.textPrimary},
  // Mode colours (bg, border, text) are applied inline from useModeTheme().
  secondaryAction: { backgroundColor: colors.white, borderWidth: 1.5 },
  actionTitle:    { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  actionSubtitle: { fontSize: 12, lineHeight: 17 },
  primaryActionSub:    { opacity: 0.85 },
  secondaryActionText: { color: colors.textPrimary },
  secondaryActionSub:  { color: colors.textSecondary },

  section: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  sectionLink:  { fontSize: 13, fontWeight: '600', color: colors.primary },


  notifTime: { fontSize: 12, color: colors.textMuted, marginTop: 2 },

  seasonalSection: { marginTop: 1 },
  seasonalHeader:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  seasonalList:    { gap: 12 },
  activityHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
})
