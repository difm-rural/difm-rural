import {Alert} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import {shrinkPhoto} from './shrinkPhoto'

function normalizeAsset(asset) {
  return {
    uri:      asset.uri,
    base64:   asset.base64 || null,
    mimeType: asset.mimeType || 'image/jpeg',
    fileName: asset.fileName || `job-photo-${Date.now()}.jpg`,
    width:    asset.width || null,
    height:   asset.height || null,
  }
}

export async function pickJobPhoto(camera=false) {
  try {
    const {status}=await (camera?ImagePicker.requestCameraPermissionsAsync():ImagePicker.requestMediaLibraryPermissionsAsync())
    if(status!=='granted'){
      Alert.alert('Permission needed',camera?'Please allow camera access.':'Please allow photo access.')
      return
    }
    const options={mediaTypes:['images'],base64:true,quality:0.7}
    const result=await (camera?ImagePicker.launchCameraAsync(options):ImagePicker.launchImageLibraryAsync(options))
    if(!result.canceled)return normalizeAsset(await shrinkPhoto(result.assets[0]))
  } catch {
    Alert.alert('Photo unavailable',camera?'Could not open the camera.':'Could not open photos.')
  }
}
