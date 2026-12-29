import React, { useCallback, useState } from 'react'
import { Alert, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase, supabaseUrl } from '../lib/supabase'
import { CONSENT_SUMMARY, connectedAssistants, connectedSince, assistantSetup, assistantExamples, connectionHelp, connectorPath, recentSuggestions, recentCalls, connectionCheck } from '../../shared/connectedAssistants'
import { colors } from '../theme/tokens'
import Icon from '../components/Icon'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'

// Account → Connected assistants: AI assistants the member allowed through the
// Supabase OAuth server (the rc-mcp connector). Disconnect revokes the grant,
// which ends the assistant's sessions; rc-mcp then refuses its tokens.
export default function ConnectedAssistantsScreen({ navigation }) {
  const insets = useSafeAreaInsets()
  const [account,setAccount]=useState('')
  const [items, setItems] = useState([])
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [calls,setCalls]=useState(null)
  const [showCalls,setShowCalls]=useState(false)
  const [recent,setRecent]=useState(null)
  const [guide,setGuide]=useState(null)
  const [failed,setFailed]=useState(false)
  const [busy, setBusy] = useState(null)

  useFocusEffect(useCallback(() => { load() }, []))

  async function load() {
    setLoading(true)
    setItems([])
    setFailed(false)
    setRecent(null)
    setCalls(null)
    setAccount('')
    setStatus(null)
    try {
      const [grants, state, summary, auth, activity] = await Promise.all([
        supabase.auth.oauth.listGrants(),
        supabase.rpc('ai_connector_status'),
        supabase.rpc('assistant_permission_summary'),
        supabase.auth.getUser(),
        supabase.rpc('assistant_activity',{include_recent:true}),
      ])
      if (grants.error) throw grants.error
      const user=auth.data?.user
      if(!user)throw new Error('Sign in again to check access.')
      setAccount(user.email||user.id)
      const assistants=connectedAssistants(grants.data)
      setItems(assistants.map(item=>({...item,check:connectionCheck(state.error?null:state.data,summary.error?null:summary.data,user.id,item.clientId)})))
      setCalls(recentCalls(activity.error?null:activity.data,user.id,assistants))
      setRecent(recentSuggestions(activity.error?null:activity.data,user.id,assistants))
      setStatus(state.error ? null : state.data)
    } catch (error) {
      setFailed(true)
      Alert.alert('Could not load connected assistants', error.message)
    } finally {
      setLoading(false)
    }
  }

  function disconnect(item) {
    Alert.alert(`Disconnect ${item.name}?`, 'It will no longer be able to search Rural Connections or read your activity.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Disconnect', style: 'destructive', onPress: async () => {
          setBusy(item.clientId)
          try {
            const { error } = await supabase.auth.oauth.revokeGrant({ clientId: item.clientId })
            if (error) throw error
            setItems(current => current.filter(row => row.clientId !== item.clientId))
          } catch (error) {
            Alert.alert('Could not disconnect this assistant', error.message)
          } finally {
            setBusy(null)
          }
        },
      },
    ])
  }

  function renderItem({ item }) {
    return (
      <View style={styles.card}>
        <View style={styles.iconWrap}><Icon name="sparkles-outline" size={20} color={colors.primary} /></View>
        <View>
          <Text style={styles.name}>{item.name}</Text>
          <Text style={styles.description}>{connectedSince(item.connectedAt)}{item.website ? ` · ${item.website}` : ''}</Text>
          <Text style={styles.description}>Connection · {item.clientId.slice(-8)}</Text>
          {item.check.rows.map(row=><View key={row.label} style={{flexDirection:'row',gap:8,paddingVertical:5}}>
            <Text style={[styles.subtitle,{flex:1}]}>{row.label}</Text><Text style={styles.backText}>{row.value}</Text>
          </View>)}
          <Text style={styles.description}>{item.check.advice}</Text>
          {['Property','Business'].map(scope=><TouchableOpacity key={scope} accessibilityRole="button" accessibilityLabel={scope+' permissions · '+item.name+' · '+item.clientId.slice(-8)}
            style={{minHeight:44,justifyContent:'center'}}
            onPress={()=>navigation.getParent()?.navigate('Home',{screen:'My'+scope,params:{permissions:item.clientId}})}>
            <Text style={styles.backText}>{scope} permissions →</Text>
          </TouchableOpacity>)}
        </View>
        <TouchableOpacity
          style={styles.disconnect}
          disabled={busy === item.clientId}
          onPress={() => disconnect(item)}
          accessibilityRole="button"
          accessibilityLabel={`Disconnect ${item.name}`}>
          <Text style={styles.disconnectText}>{busy === item.clientId ? 'Disconnecting…' : 'Disconnect'}</Text>
        </TouchableOpacity>
      </View>
    )
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()} accessibilityRole="button">
          <Icon name="chevron-back" size={17} color={colors.primary} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.kicker}>Account</Text>
        <Text style={styles.title}>Connected assistants</Text>
      </View>
      {loading ? <Loading label="Loading connected assistants…" /> : (
        <FlatList
          ListHeaderComponent={<View style={styles.card}>
            {!!account&&<Text style={styles.name}>Signed in as {account}</Text>}
            <Text style={styles.description}>A connection lets an assistant {CONSENT_SUMMARY}. Private access starts off. Nothing is posted, booked or sent automatically.</Text>
            {status?.available===false&&<Text style={styles.notice}>{status.paused?'Assistant access is paused.':'Assistant access is unavailable for this account.'}</Text>}
            <TouchableOpacity accessibilityRole="button" style={styles.disconnect} disabled={!!busy} onPress={load}>
              <Text style={styles.backText}>Check access again</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:guide??!items.length}} style={styles.disconnect} onPress={()=>setGuide(!(guide??!items.length))}>
              <Text style={styles.backText}>Connect an assistant and test access</Text>
            </TouchableOpacity>
            {(guide??!items.length)&&<>
              {assistantSetup.map((step,i)=><Text key={step} style={styles.subtitle}>{i+1}. {step}</Text>)}
              <Text selectable style={styles.backText}>{supabaseUrl+connectorPath}</Text>
              <Text style={styles.description}>{connectionHelp}</Text>
              <Text style={styles.name}>Try asking your assistant</Text>
              {assistantExamples.map(example=><Text selectable key={example} style={styles.description}>{example}</Text>)}
            </>}
          </View>}
          ListFooterComponent={!failed?<View style={styles.card}>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:showCalls}} style={styles.disconnect} onPress={()=>setShowCalls(!showCalls)}>
              <Text style={styles.backText}>Recent assistant activity {showCalls?'−':'+'}</Text>
            </TouchableOpacity>
            {showCalls&&<>
              <Text style={styles.description}>Try a marketplace search from your assistant, then check access again to see the result here. Times are in New Zealand time.</Text>
              {calls?.length?calls.map((line,i)=><Text key={i} style={styles.description}>{line}</Text>):
                <Text style={styles.description}>{calls?'No recent activity.':'Could not check activity.'}</Text>}
            </>}
            <Text style={styles.name}>Recent suggestions</Text>
            <Text style={styles.description}>Review, edit or reject suggestions in each inbox. Only approved changes are saved.</Text>
            {['Property','Business'].map(scope=><TouchableOpacity accessibilityRole="button" key={scope} style={styles.disconnect}
              onPress={()=>navigation.getParent()?.navigate('Home',{screen:'My'+scope,params:{openInbox:true}})}>
              <Text style={styles.backText}>{scope} Inbox →</Text>
            </TouchableOpacity>)}
            {recent?.length?recent.map((line,i)=><Text key={i} style={styles.description}>{line}</Text>):
              <Text style={styles.description}>{recent?'No assistant suggestions yet.':'Could not check suggestion history.'}</Text>}
          </View>:null}
          data={items}
          renderItem={renderItem}
          keyExtractor={item => item.clientId}
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
          ListEmptyComponent={
            <EmptyState
              panel
              icon="sparkles-outline"
              title={failed?'Could not check connections':'No assistants connected'}
              body={failed?'Check your connection and try again.':'Follow the steps above to get started.'}
            />
          }
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 16, paddingBottom: 16, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border },
  back: { flexDirection: 'row', alignItems: 'center', marginBottom: 9 },
  backText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  kicker: { color: colors.accent, fontSize: 12, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase', marginBottom: 4 },
  title: { color: colors.textPrimary, fontSize: 26, fontWeight: '700' },
  subtitle: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 4 },
  notice: { color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 10, backgroundColor: colors.warningLight, borderRadius: 8, padding: 9 },
  card: { alignItems: 'stretch', gap: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, marginBottom: 12 },
  iconWrap: { width: 38, height: 38, borderRadius: 10, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 3 },
  description: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  disconnect: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 9 },
  disconnectText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
})
