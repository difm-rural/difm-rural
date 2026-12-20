import * as FS from 'expo-file-system/legacy'
import {Platform,Share} from 'react-native'
import {requireOptionalNativeModule} from 'expo-modules-core'
import {fromByteArray} from 'base64-js'
import {businessPdf,filename} from '../../shared/businessPdf'

export async function shareBusinessPdf(copy){
 const pdf=businessPdf(copy)
 const name=filename(copy)
 const sharing=requireOptionalNativeModule('ExpoSharing')
 if(!sharing&&Platform.OS==='android'){
  // Preview binaries installed before expo-sharing can still save the file.
  const saf=FS.StorageAccessFramework
  const permission=await saf.requestDirectoryPermissionsAsync()
  if(!permission.granted)return
  const file=await saf.createFileAsync(permission.directoryUri,name,'application/pdf')
  await FS.writeAsStringAsync(file,fromByteArray(new TextEncoder().encode(pdf)),{encoding:FS.EncodingType.Base64})
  return 'Saved. Attach the PDF to your email or message.'
 }
 const uri=FS.cacheDirectory+Date.now()+'-'+name
 await FS.writeAsStringAsync(uri,pdf)
 if(sharing){
  const {shareAsync}=await import('expo-sharing')
  await shareAsync(uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:name})
 }else await Share.share({url:uri,title:name})
}
