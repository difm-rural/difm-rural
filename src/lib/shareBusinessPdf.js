import * as FS from 'expo-file-system/legacy'
import {Platform,Share} from 'react-native'
import {requireOptionalNativeModule} from 'expo-modules-core'
import {fromByteArray} from 'base64-js'
import {businessPdf,filename} from '../../shared/businessPdf'

export async function shareBusinessPdf(copy){
 return shareBusinessFile({content:businessPdf(copy),name:filename(copy),mime:'application/pdf'})
}

export async function shareBusinessFile({content,name,mime}){
 const csv=mime==='text/csv'
 const sharing=requireOptionalNativeModule('ExpoSharing')
 if(!sharing&&Platform.OS==='android'){
  // Preview binaries installed before expo-sharing can still save the file.
  const saf=FS.StorageAccessFramework
  const permission=await saf.requestDirectoryPermissionsAsync()
  if(!permission.granted)return
  const file=await saf.createFileAsync(permission.directoryUri,name,mime)
  await FS.writeAsStringAsync(file,fromByteArray(new TextEncoder().encode(content)),{encoding:FS.EncodingType.Base64})
  return 'File saved.'
 }
 const uri=FS.cacheDirectory+Date.now()+'-'+name
 await FS.writeAsStringAsync(uri,content)
 if(sharing){
  const {shareAsync}=await import('expo-sharing')
  await shareAsync(uri,{mimeType:mime,UTI:csv?'public.comma-separated-values-text':'com.adobe.pdf',dialogTitle:name})
 }else await Share.share({url:uri,title:name})
}
