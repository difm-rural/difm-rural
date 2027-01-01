import {BOOKING_COLUMNS} from '../../shared/selectColumns'
import {bookingRequestKey,savedTerms} from '../../shared/bookingRecovery'
import ExpectedDurationControl from '../components/ExpectedDurationControl'
import {bookingCost,durationPolicy,durationFields,durationEstimate,durationLabel,validateGrazingQuantity,mobilePricingSnapshot,DURATION_AGREEMENT} from '../../shared/bookingDuration'
import {saveGuestIntent} from '../lib/guestIntent'
import SignInPrompt from '../components/SignInPrompt'
import {listingAvailability, LISTING_AVAILABILITY_COLUMNS, ESTIMATED_TIMING_NOTE, PAUSED_REQUEST_MESSAGE, isPausedRequestError} from '../../shared/listingAvailability'
import {formatMoney as nzMoney,formatDate as nzDate} from '../../shared/formatting.js'
import {toLocalIsoDate} from '../../shared/dates'
import React, { useEffect, useState, useRef } from 'react'
import { CommonActions } from '@react-navigation/native'
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Animated,
  Dimensions,
} from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'
import Icon from '../components/Icon'
import Button from '../components/Button'
import AddressAutocomplete from '../components/AddressAutocomplete'
import {BOOKING_LOCATION_PRIVACY,BOOKING_NOTES_HINT,bookingLocationPolicy,bookingPublicArea,bookingLocationFields} from '../../shared/bookingLocation'
import {newJobId} from '../lib/draftId'
import {bookingSubmission,bookingSuccess,readableRate,quantityUnit} from '../../shared/findLocalHelp'
import {bookingOptionLabel,optionPrice,quantityPrompt} from '../../shared/listingPricing'
import { bookingRequestCopy } from '../lib/bookingRequestCopy'
import { listingEstimate, reviewBookingQuantity, BASE_ESTIMATE_EXPLANATION, EXTRA_CHARGES_EXPLANATION, bookingQuantityLimits } from '../lib/listingEstimate'

function formatDisplayDate(d) {
  return nzDate(d)
}

const { height: SCREEN_HEIGHT } = Dimensions.get('window')

const SCHEDULE_OPTIONS = [
  { id: 'asap',     label: 'As soon as possible', icon: 'flash-outline' },
  { id: 'specific', label: 'On a specific date',   icon: 'calendar-outline' },
  { id: 'flexible', label: "I'm flexible",          icon: 'happy-outline' },
]

function SummaryRow({ label, value, last }) {
  return (
    <View style={[styles.summaryRow, !last && styles.summaryRowBorder]}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  )
}

const MATERIALS_LABELS = {
  included:           'Included in price',
  estimate:           'Estimated, billed extra',
  requester_supplies: 'You supply',
}


export default function BookingConfirmScreen({ route, navigation }) {
  const insets = useSafeAreaInsets()
  const { service, quantity: initialQty, selectedOption } = route.params || {}
  const option = selectedOption || null
  const [freshAvailability, setFreshAvailability] = useState(null)
  const attemptedRequest = useRef(false)
  const availability = listingAvailability(freshAvailability || service || {})
  useEffect(() => {
    if (!service?.id) return
    let current = true
    supabase.from('services_public').select('availability,' + LISTING_AVAILABILITY_COLUMNS)
      .eq('id', service.id).maybeSingle().then(({data}) => {
        if (current && data) setFreshAvailability(data)
      })
    return () => { current = false }
  }, [service?.id])
  const isGrazing = service?.kind === 'grazing'
  const locationPolicy=bookingLocationPolicy(service?.kind)
  const [duration,setDuration]=useState(()=>durationPolicy({...service,...option}).quantityIsTime&&initialQty!=null?String(listingEstimate(service,option,initialQty).quantity):route.params?.initialDuration||'')
  const durationRate={...service,...(option?{...option,minimum_units:option.min_units}:{} )}
  const durationRules=durationPolicy(durationRate)
  const requestedQuantity=durationRules.quantityIsTime&&duration?Number(duration):initialQty
  const quantityLimits = bookingQuantityLimits(service, option)
  const review = reviewBookingQuantity(service, option, requestedQuantity ?? '')
  const estimate = listingEstimate(service, option, review.ok ? review.quantity : quantityLimits.minimum)
  const qty = review.ok ? review.quantity : initialQty
  const showPrice = review.ok && estimate.quantity === review.quantity
  const effectivePricingType = estimate.pricingType
  const isQuoteRequired = effectivePricingType === 'quote_required'
  const requestCopy = bookingRequestCopy(isQuoteRequired)
  const total = showPrice ? review.amount?.toFixed(2) : null
  const cost=bookingCost(durationRate,Number(qty),duration,durationRules.unit,estimate.baseAmount)
  const durationCost=durationEstimate(durationRate,Number(qty),duration,durationRules.unit)
  function quantityProblem() {
    if (showPrice) return ''
    return review.message || 'Enter a quantity within the available capacity.'
  }

  const unitLabel = effectivePricingType === 'hourly' ? 'hour'
    : effectivePricingType === 'day_rate' ? 'day'
    : (option ? (option.unit_label || 'unit') : (service?.unit_label || 'unit'))

  const [scheduleType,   setScheduleType]   = useState('asap')
  const [date,           setDate]           = useState(null)
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [location, setLocation] = useState('')
  const [latitude, setLatitude] = useState(null)
  const [longitude, setLongitude] = useState(null)
  const [locationNote, setLocationNote] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submission=useRef(bookingSubmission()).current
  const requestId=useRef(null)
  if(!requestId.current)requestId.current=newJobId()
  const [createdBooking,setCreatedBooking]=useState(route.params?.createdBooking || null)
  const [signIn, setSignIn] = useState(null)

  const [recovery,setRecovery]=useState(null)
  const checking = useRef(null)

  async function readRequest(uid,id) {
    const {data,error}=await supabase.from('bookings').select(BOOKING_COLUMNS)
      .eq('id',id).eq('requester_id',uid).eq('service_id',service.id).maybeSingle()
    if(error)throw error
    return data
  }

  async function checkPending(isCurrent=()=>true, attempted) {
    const token={}
    checking.current=token
    try {
      const {data:{session},error}=await supabase.auth.getSession()
      if(error)throw error
      const user=session?.user
      if(!user){if(isCurrent())setRecovery(attempted!=null?{failed:true,attempted}:null);return}
      const key=bookingRequestKey(user.id,service.id)
      const id=await AsyncStorage.getItem(key)
      if(!isCurrent())return
      if(!id){
        setRecovery(null)
        if(attempted!=null)Alert.alert('Request not sent','Could not save the request ID. Check device storage before trying again.')
        return
      }
      setRecovery({checking:true})
      const row=await readRequest(user.id,id)
      if(!isCurrent())return
      setRecovery(row?{row,key,attempted}:null)
      if(!row && attempted!=null)Alert.alert('No saved request found','Review the details before sending again.')
    } catch {
      if(isCurrent())setRecovery({failed:true,attempted})
    } finally {if(token===checking.current)checking.current=null}
  }

  useEffect(()=>{
    let current=true
    if(service?.id&&!createdBooking)void checkPending(()=>current)
    return ()=>{current=false}
  },[service?.id])

  const basePaymentExplanation = isGrazing
    ? 'Agree duration and payment schedule directly with the provider. Rural Connections doesn\'t handle payments.'
    : isQuoteRequired
    ? 'Pay the provider directly. Rural Connections doesn\'t handle payments.'
    : service?.payment_timing === 'upfront'
    ? 'The provider requests upfront payment. Pay them directly; Rural Connections doesn\'t handle payments.'
    : 'Pay the provider directly on completion. Rural Connections doesn\'t handle payments.'
  const paymentExplanation = (service?.kind||'service')==='service' && service?.materials === 'estimate'
    ? `${basePaymentExplanation} Materials are estimated and settled at actual cost on completion.`
    : basePaymentExplanation

  useEffect(() => {
    const result = route.params?.locationResult
    if (!result) return
    if(!locationPolicy.collectRequesterLocation){navigation.setParams({locationResult:null});return}
    if (result.address) setLocation(result.address)
    if (result.latitude != null) setLatitude(result.latitude)
    if (result.longitude != null) setLongitude(result.longitude)
    if (result.locationNote != null) setLocationNote(result.locationNote)
    navigation.setParams({ locationResult: null })
  }, [route.params?.locationResult])

  function buildBookingPayload(requesterId) {
    const problem = quantityProblem()
    if (problem) throw new Error(problem)
    validateGrazingQuantity(durationRate,qty)
    const expected=durationFields(durationRate,duration,duration?durationRules.unit:null,qty)
    return {
      ...expected, pricing_snapshot:mobilePricingSnapshot(service,option,qty),
      // The chosen rate, kept on the booking (Water test 4): "<title> — <option>".
      option_label:   bookingOptionLabel(service,option),
      option_price:   optionPrice(option?.rate ?? service.rate),
      id: requestId.current,
      service_id:     service.id,
      requester_id:   requesterId,
      provider_id:    service.provider_id,
      quantity:       estimate.quantity,
      total_amount:   cost.total ?? estimate.baseAmount ?? 0,
      payment_timing: service.payment_timing,
      status:         'pending',
      scheduled_date: scheduleType === 'specific' ? toLocalIsoDate(date) : scheduleType,
      ...bookingLocationFields(service.kind,{location,latitude,longitude,note:locationNote}),
      notes:          notes.trim() || null,
    }
  }

  function openPinPicker() {
    if (!location.trim()) {
      Alert.alert('Add address first', 'Start with an address or property location, then place the exact pin.')
      return
    }
    navigation.navigate('LocationPicker', {
      returnTo: 'BookingConfirm',
      returnParams: { service, quantity: qty, selectedOption: option },
      title: 'Pin service location',
      subtitle: 'Tap the map or drag the pin to the exact spot for this service',
      initialLatitude: latitude,
      initialLongitude: longitude,
      initialLocationNote: locationNote,
    })
  }

  if (!service) {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.kicker}>Booking</Text>
          <Text style={styles.headerTitle} accessibilityRole="header">Booking unavailable</Text>
        </View>
        <View style={styles.centerState}>
          <Text style={styles.centerTitle}>We couldn't reload this booking.</Text>
          <Text style={styles.centerBody}>Please go back to the service and start the booking again.</Text>
        </View>
      </View>
    )
  }

  // Guest: check the request again, then remember the listing for after sign-in
  // (only its ID; the request itself is reviewed and sent once signed in).
  async function saveGuestBooking() {
    const problem = quantityProblem()
    if (problem) { Alert.alert('Check quantity', problem); return false }
    try{bookingLocationFields(service.kind,{location,latitude,longitude,note:locationNote})}
    catch(error){Alert.alert('Check location',error.message);return false}
    await saveGuestIntent(AsyncStorage, 'booking', service.id, {service, quantity:estimate.quantity, option})
    return true
  }

  function navigateToServices() {
    const routeNames = navigation.getState()?.routeNames || []
    if (routeNames.includes('BrowseMain')) {
      navigation.dispatch(CommonActions.reset({
        index: 0,
        routes: [{ name: 'BrowseMain', params: { refresh: true } }],
      }))
      return
    }
    if (routeNames.includes('ServicesList')) {
      navigation.dispatch(CommonActions.reset({
        index: 0,
        routes: [{ name: 'ServicesList', params: { refresh: true } }],
      }))
      return
    }
    navigation.getParent()?.navigate('Browse', {
      screen: 'BrowseMain',
      params: { refresh: true },
    })
  }

  async function handleConfirm() {
    if(submitting||createdBooking)return
    if(checking.current){setRecovery({checking:true});return}
    if (availability.paused && !attemptedRequest.current) {
      Alert.alert('Requests paused', PAUSED_REQUEST_MESSAGE)
      return
    }
    const problem = quantityProblem()
    if (problem) { Alert.alert('Check quantity', problem); return }
    if(scheduleType==='specific'&&!date){Alert.alert('Choose a date','Select your preferred date.');return}
    let user
    try {
      const auth=await supabase.auth.getUser()
      if(auth.error && auth.error.name!=='AuthSessionMissingError')throw auth.error
      user=auth.data.user
    } catch {
      Alert.alert('Could not check your account','Reconnect and try again before sending.')
      return
    }
    try{bookingLocationFields(service.kind,{location,latitude,longitude,note:locationNote})}
    catch(error){Alert.alert('Check location',error.message);return}
    if (!user) {
      setSignIn({ title: requestCopy.authTitle, message: requestCopy.authMessage, save: saveGuestBooking })
      return
    }

    let payload
    try { payload=buildBookingPayload(user.id) }
    catch(error){Alert.alert('Check your request',error.message);return}
    if(!submission.start())return
    attemptedRequest.current = true
    setSubmitting(true)
    try {
      const key=bookingRequestKey(user.id,service.id)
      const prior=await AsyncStorage.getItem(key)
      if(prior){
        payload.id=prior
        setRecovery({checking:true})
        const row=await readRequest(user.id,prior)
        if(row){
          setRecovery({row,key,attempted:estimate.quantity})
          submission.finish(true)
          return
        }
        setRecovery(null)
      }
      await AsyncStorage.setItem(key,payload.id)
      const {error}=await supabase.from('bookings').upsert(payload,{onConflict:'id',ignoreDuplicates:true})
      if(error)throw error
      setRecovery({checking:true})
      const created=await readRequest(user.id,payload.id)
      if(!created)throw new Error('Unconfirmed request')
      submission.finish(true)
      if(Number(created.quantity)!==Number(payload.quantity) || created.scheduled_date!==payload.scheduled_date){
        setRecovery({row:created,key,attempted:estimate.quantity})
        return
      }
      await AsyncStorage.removeItem(key).catch(()=>{})
      setRecovery(null)
      const booking={...created,service}
      setCreatedBooking(booking)
      navigation.replace('ServiceBookingDetail',{booking,viewerRole:'requester',justSent:true})
    } catch(error){
      submission.finish(false)
      if (isPausedRequestError(error)) {
        attemptedRequest.current = false
        setRecovery(null)
        setFreshAvailability(current => ({...(current || service), availability_enabled: true, availability_status: 'paused'}))
        Alert.alert('Requests paused', PAUSED_REQUEST_MESSAGE)
      } else {
        setRecovery({checking:true})
        await checkPending(()=>true,estimate.quantity)
      }
    }
    finally{setSubmitting(false)}
  }

  if(recovery){
    const {row,key,attempted}=recovery
    return <View style={[styles.screen,{paddingTop:insets.top+20,padding:20}]}>
      <Text accessibilityRole="header" style={styles.headerTitle}>{row?'We found your saved request':recovery.failed?'Could not check your request':'Checking whether your request was sent…'}</Text>
      {row && <>
        <Text style={styles.centerBody}>{savedTerms(row,attempted)}</Text>
        <Button title="View saved request" onPress={async()=>{
          try {
            if(await AsyncStorage.getItem(key)===row.id)await AsyncStorage.removeItem(key)
          } catch { /* Opening the verified record is safe even if cleanup failed. */ }
          navigation.replace('ServiceBookingDetail',{booking:{...row,service},viewerRole:'requester'})
        }}/>
      </>}
      {recovery.failed && <Button title="Retry check" onPress={()=>checkPending(()=>true,attempted)}/>}
      <Button variant="secondary" title="Back to offerings" onPress={navigateToServices}/>
    </View>
  }
  if(createdBooking){const success=bookingSuccess(service.profile?.full_name);return <View style={[styles.screen,{paddingTop:insets.top+20,padding:20}]}><Text style={styles.headerTitle} accessibilityRole="header">{success.title}</Text><Text style={styles.centerBody}>{success.message}</Text><Text style={styles.cardLabel}>{service.title}</Text><Text style={styles.centerBody}>Waiting for provider response</Text><Button title="View booking" onPress={()=>navigation.replace('ServiceBookingDetail',{booking:createdBooking,viewerRole:'requester'})}/><Button variant="secondary" title="Back to offerings" onPress={navigateToServices}/></View>}

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
      enabled={Platform.OS === 'android'}>

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Text style={styles.backBtnText}><Icon name="chevron-back" size={14} color={colors.primary} /> Back</Text>
        </TouchableOpacity>
        <Text style={styles.kicker}>{isQuoteRequired ? 'Quote request' : 'Booking request'}</Text>
        <Text style={styles.headerTitle} accessibilityRole="header">Review your request</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 170 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={true}>

        {!!route.params?.resumeMessage && <Text accessibilityRole="alert" style={styles.centerBody}>{route.params.resumeMessage}</Text>}
        {/* Booking summary */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Request summary</Text>
          <SummaryRow label="Offering" value={service.title} />
          {!!availability.lead && !availability.paused && <Text style={styles.paymentInfoText}>{availability.lead}{availability.estimate ? '. ' + ESTIMATED_TIMING_NOTE : ''}</Text>}
          {availability.paused && <Text accessibilityRole="alert" style={styles.paymentInfoText}>{PAUSED_REQUEST_MESSAGE}</Text>}
          <SummaryRow label="Unit price" value={readableRate(effectivePricingType,option?.rate ?? service.rate,option?.unit_label ?? service.unit_label,option?.min_charge ?? service.min_charge)} />
          <SummaryRow label="Provider" value={service.profile?.full_name || 'Provider'} />
          {option?.label ? <SummaryRow label="Rate option" value={option.label} /> : null}
          {effectivePricingType !== 'fixed' && !isQuoteRequired && (
            <SummaryRow label={quantityPrompt(effectivePricingType, unitLabel) || 'Quantity'} value={showPrice ? `${qty} ${quantityUnit(unitLabel,qty)}` : `${Number.isFinite(Number(qty)) ? qty : '—'} ${quantityUnit(unitLabel, Number(qty) || 0)}`} />
          )}
          {!showPrice && !isQuoteRequired && <Text accessibilityRole="alert">{quantityProblem()}</Text>}
          <SummaryRow label={isQuoteRequired?'Price':durationCost.period?`Estimated ${durationCost.period==='week'?'weekly':durationCost.period==='month'?'monthly':durationCost.period==='day'?'daily':'hourly'} cost`:'Base estimate'} value={isQuoteRequired?'Awaiting quote':showPrice?nzMoney(durationCost.period?durationCost.periodAmount:total):'Unavailable until the quantity is valid'} />
          {durationRules.enabled&&cost.charges.length>0&&showPrice&&cost.subtotal!=null&&<SummaryRow label="Work before extras" value={nzMoney(cost.subtotal)}/>}
          {durationRules.enabled&&<><SummaryRow label="Expected duration" value={durationLabel(duration,durationRules.unit)}/><SummaryRow label="Estimated total" value={!showPrice?'Unavailable until the quantity is valid':cost.total===null?'To be agreed':nzMoney(cost.total)}/><Text style={styles.paymentInfoText}>{DURATION_AGREEMENT}</Text></>}
          {!isQuoteRequired && estimate.minimumCharge > 0 && (
            <SummaryRow label={durationRules.enabled?'Minimum charge':'Minimum charge included'} value={`${nzMoney(estimate.minimumCharge.toFixed(2))}`} />
          )}
          {(service.kind||'service')==='service' && service.materials ? (
            <SummaryRow label="Materials" value={MATERIALS_LABELS[service.materials] || service.materials} />
          ) : null}
          <SummaryRow
            label="Payment"
            value={isGrazing ? 'Agree with provider' : service.payment_timing === 'upfront' ? 'Upfront' : 'On completion'}
            last
          />
        </View>

        {Array.isArray(service.pricing_add_ons) && service.pricing_add_ons.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Extra charges</Text>
            <Text style={styles.paymentInfoText}>{EXTRA_CHARGES_EXPLANATION}</Text>
            {service.pricing_add_ons.map((charge, index) => (
              <SummaryRow key={index}
                label={cost.charges[index].label}
                value={cost.charges[index].detail} last={index === service.pricing_add_ons.length - 1} />
            ))}
          </View>
        )}
        {service.pricing_terms ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Terms &amp; conditions</Text>
            <Text style={styles.paymentInfoText}>{service.pricing_terms}</Text>
          </View>
        ) : null}

        {durationRules.enabled&&<View style={styles.card}><ExpectedDurationControl grazing={isGrazing} unit={durationRules.unit} value={duration} onChange={setDuration}/></View>}
        {/* Scheduling */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>When do you need this?</Text>
          {SCHEDULE_OPTIONS.map(opt => (
            <TouchableOpacity
              key={opt.id}
              style={[styles.scheduleOption, scheduleType === opt.id && styles.scheduleOptionActive]}
              onPress={() => setScheduleType(opt.id)}
              accessibilityRole="button"
              accessibilityLabel={opt.label}
              accessibilityState={{ selected: scheduleType === opt.id }}>
              <Icon name={opt.icon} size={18} color={colors.primary} />
              <Text style={[styles.scheduleLabel, scheduleType === opt.id && styles.scheduleLabelActive]}>
                {opt.label}
              </Text>
              <View style={[styles.radio, scheduleType === opt.id && styles.radioActive]}>
                {scheduleType === opt.id && <View style={styles.radioDot} />}
              </View>
            </TouchableOpacity>
          ))}
          {scheduleType === 'specific' && (
            <View style={styles.dateInputWrap}>
              <TouchableOpacity
                style={styles.datePickerBtn}
                onPress={() => setShowDatePicker(true)}
                accessibilityRole="button"
                accessibilityLabel="Select date">
                <Text style={date ? styles.datePickerValue : styles.datePickerPlaceholder}>
                  {date ? formatDisplayDate(date) : 'Select a date'}
                </Text>
                <Icon name="calendar-outline" size={18} color={colors.textMuted} />
              </TouchableOpacity>
              {showDatePicker && (
                <>
                  {Platform.OS === 'ios' && (
                    <TouchableOpacity accessibilityRole="button" style={styles.pickerDoneBtn} onPress={() => setShowDatePicker(false)}>
                      <Text style={styles.pickerDoneText}>Done</Text>
                    </TouchableOpacity>
                  )}
                  <DateTimePicker
                    value={date || new Date()}
                    mode="date"
                    minimumDate={new Date()}
                    onChange={(event, selected) => {
                      if (Platform.OS === 'android') setShowDatePicker(false)
                      if (event?.type !== 'dismissed' && selected) setDate(selected)
                    }}
                  />
                </>
              )}
            </View>
          )}
        </View>

        {locationPolicy.source!=='requester'&&<View style={styles.card}>
          <Text style={styles.cardLabel}>{locationPolicy.label}</Text>
          <Text style={[styles.paymentInfoText,{paddingHorizontal:16,paddingBottom:14}]}>{bookingPublicArea(service.location_name)}</Text>
          {isGrazing&&<Text style={[styles.paymentInfoText,{paddingHorizontal:16,paddingBottom:14}]}>{locationPolicy.help}</Text>}
        </View>}
        {/* Location */}
        {locationPolicy.collectRequesterLocation&&<View style={[styles.card, styles.locationCard]}>
          {!!route.params?.previousAddress && <Button variant="secondary" title="Use previous booking address"
            onPress={()=>{setLocation(route.params.previousAddress);setLatitude(null);setLongitude(null);setLocationNote('')}}/>}
          <Text style={styles.cardLabel}>{locationPolicy.required?'Where?':locationPolicy.inputLabel}</Text>
          {service.kind==='hire'&&<Text style={[styles.paymentInfoText,{paddingHorizontal:16,marginBottom:10}]}>{locationPolicy.help}</Text>}
          <Text style={[styles.paymentInfoText,{paddingHorizontal:16,marginBottom:10}]}>{BOOKING_LOCATION_PRIVACY}</Text>
          <View style={styles.inputWrap}>
            <AddressAutocomplete
              value={location}
              placeholder={locationPolicy.inputLabel}
              onChangeText={(text) => {
                setLocation(text)
                setLatitude(null)
                setLongitude(null)
              }}
              onSelect={({ address, latitude: lat, longitude: lng }) => {
                setLocation(address || '')
                setLatitude(lat ?? null)
                setLongitude(lng ?? null)
              }}
            />
          </View>
          <View style={styles.pinBox}>
            <View style={{ flex: 1 }}>
              <Text style={styles.pinTitle}>{latitude && longitude ? 'Exact pin set' : 'Add exact pin'}</Text>
              <Text style={styles.pinBody}>
                {latitude && longitude
                  ? `${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)}`
                  : 'Mark the gate, shed, tank, paddock, or work area.'}
              </Text>
              {!!locationNote && <Text style={styles.pinNote} numberOfLines={2}>{locationNote}</Text>}
            </View>
            <TouchableOpacity
              style={styles.pinBtn}
              onPress={openPinPicker}
              accessibilityRole="button"
              accessibilityLabel={latitude && longitude ? 'Edit exact pin' : 'Drop exact pin'}>
              <Text style={styles.pinBtnText}>{latitude && longitude ? 'Edit pin' : 'Drop pin'}</Text>
            </TouchableOpacity>
          </View>
        </View>}

        {/* Notes */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Notes for provider <Text style={styles.optional}>(optional)</Text></Text>
          <Text style={[styles.paymentInfoText,{paddingHorizontal:16,marginBottom:10}]}>{BOOKING_NOTES_HINT}</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={[styles.input, styles.multiline]}
              placeholder={isGrazing ? 'Livestock type and any specific requirements...' : 'Any specific requirements or details...'}
              placeholderTextColor={colors.textMuted}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              autoCapitalize="sentences"
              accessibilityLabel="Notes for provider, optional"
            />
          </View>
        </View>

        {/* Total + payment explanation */}
        <View style={styles.totalCard}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>{isQuoteRequired?'Price':durationRules.enabled||cost.charges.length?'Estimated total':'Total base estimate'}</Text>
            <Text style={styles.totalAmount}>{isQuoteRequired?'Quote':!showPrice?'—':durationRules.enabled?(cost.total===null?'To be agreed':nzMoney(cost.total)):nzMoney(cost.total)}</Text>
          </View>
          <View style={styles.paymentInfoBox}>
            <Text style={[styles.paymentInfoText, { marginBottom: 8 }]}>{requestCopy.nextStep}</Text>
            <Text style={[styles.paymentInfoText, { marginBottom: 8 }]}>{BASE_ESTIMATE_EXPLANATION}</Text>
            <Text style={styles.paymentInfoText}>{paymentExplanation}</Text>
          </View>
        </View>

      </ScrollView>

      {/* Send request */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Button
          title={requestCopy.action}
          onPress={handleConfirm}
          loading={submitting}
          disabled={!showPrice || (availability.paused && !attemptedRequest.current)}
          accessibilityLabel={requestCopy.action}
        />
      </View>

      {/* Auth wall */}
      <SignInPrompt prompt={signIn} navigation={navigation} onClose={() => setSignIn(null)} />
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  header: {
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  backBtn:     { marginBottom: 12, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  backBtnText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  kicker:      { fontSize: 13, fontWeight: '700', color: colors.accent, marginBottom: 8 },
  headerTitle: { fontSize: 34, lineHeight: 38, fontWeight: '700', color: colors.textPrimary },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  centerTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, textAlign: 'center', marginBottom: 8 },
  centerBody: { fontSize: 14, lineHeight: 21, color: colors.textSecondary, textAlign: 'center' },

  scroll:        { flex: 1 },
  scrollContent: { padding: 16 },

  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginBottom: 14,
    paddingTop: 14,
  },
  locationCard: { overflow: 'visible', zIndex: 20, elevation: 20 },
  cardLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  optional: { fontSize: 14, fontWeight: '400', color: colors.textMuted, textTransform: 'none' },

  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 44,
  },
  summaryRowBorder: { borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  summaryLabel: { flexShrink:1, fontSize: 14, color: colors.textMuted, fontWeight: '500' },
  summaryValue: { fontSize: 14, color: colors.textPrimary, fontWeight: '600', textAlign: 'right', flex: 1, marginLeft: 12 },

  scheduleOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f2f2',
    gap: 12,
    minHeight: 52,
  },
  scheduleOptionActive: { backgroundColor: '#f0faf5' },
  scheduleIcon:        { fontSize: 20 },
  scheduleLabel:       { flex: 1, fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  scheduleLabelActive: { color: colors.primary },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },

  dateInputWrap: { paddingHorizontal: 16, paddingBottom: 14, paddingTop: 10 },
  datePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 48,
  },
  datePickerValue:       { fontSize: 15, color: colors.textPrimary, flex: 1 },
  datePickerPlaceholder: { fontSize: 15, color: colors.textMuted, flex: 1 },
  datePickerIcon:        { fontSize: 18, marginLeft: 8 },
  pickerDoneBtn:         { minHeight:44, justifyContent:'center', alignSelf: 'flex-end', paddingHorizontal: 16, paddingVertical: 8 },
  pickerDoneText:        { fontSize: 16, fontWeight: '600', color: colors.primary },

  inputWrap:     { paddingHorizontal: 16, paddingBottom: 14 },
  input: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 13,
    fontSize: 15,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.textPrimary,
  },
  multiline: { height: 100, textAlignVertical: 'top' },
  pinBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#f2f2f2',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  pinTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: 3 },
  pinBody: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  pinNote: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 5 },
  pinBtn: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 42,
    justifyContent: 'center',
  },
  pinBtnText: { color: colors.primary, fontSize: 13, fontWeight: '700' },

  totalCard: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginBottom: 14,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  totalLabel:  { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  totalAmount: { fontSize: 22, fontWeight: 'bold', color: colors.primary },
  paymentInfoBox: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  paymentInfoText: { fontSize: 13, color: colors.primary, lineHeight: 20 },

  footer: {
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
})
