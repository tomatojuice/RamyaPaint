import React from "react";
import { Platform, View, Pressable, Text, Alert } from "react-native";
import { useLocales } from "expo-localization";
import type { AdsConsentInfo } from "react-native-google-mobile-ads";

const unit = process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID;
const sdk = Platform.OS === "android" && unit
  ? require("react-native-google-mobile-ads") as typeof import("react-native-google-mobile-ads")
  : null;
let initialization: Promise<unknown> | undefined;
const labels: Record<string,string> = {
  ja:"広告のプライバシー設定", en:"Ad privacy settings", zh:"广告隐私设置",
  ko:"광고 개인정보 설정", es:"Privacidad de anuncios", pt:"Privacidade dos anúncios",
  hi:"विज्ञापन की निजता सेटिंग", ru:"Конфиденциальность рекламы"
};

export default function GalleryAds({state, language}:{state:number;language:string}) {
  const system = useLocales()[0]?.languageTag || "en";
  const lang = (language && language !== "auto" ? language : system).split(/[-_]/)[0];
  const [privacy,setPrivacy] = React.useState(false);
  const [ready,setReady] = React.useState(false);
  const [width,setWidth] = React.useState(0);
  const [busy,setBusy] = React.useState(false);
  const [failed,setFailed] = React.useState(false);
  const started = React.useRef(false);
  async function update(info:AdsConsentInfo) {
    if (!sdk) return;
    setPrivacy(info.privacyOptionsRequirementStatus === sdk.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED);
    setReady(false);
    if (!info.canRequestAds) return;
    initialization ??= sdk.default().initialize().catch(e=>{ initialization=undefined; throw e; });
    await initialization;
    setReady(true);
  }
  React.useEffect(()=>{
    if (!sdk || !state || started.current) return;
    started.current=true;
    sdk.AdsConsent.gatherConsent().then(update).catch(e=>{
      console.warn("AdMob consent",e);
      started.current=false;
      setReady(false);
      void sdk.AdsConsent.getConsentInfo().then(i=>setPrivacy(i.privacyOptionsRequirementStatus==="REQUIRED")).catch(()=>{});
    });
  },[state]);
  React.useEffect(()=>setFailed(false),[state]);
  if (!sdk || !unit || !state) return null;
  const {AdsConsent,BannerAd,BannerAdSize}=sdk;
  async function options(){
    setBusy(true);
    setReady(false);
    try { await update(await AdsConsent.showPrivacyOptionsForm()); }
    catch { Alert.alert("RamyaPaint",lang==="ja"?"広告の設定を取得できませんでした":"Ad privacy options unavailable"); }
    finally { setBusy(false); }
  }
  return <View style={{backgroundColor:"#FFF5F8",alignItems:"center"}}
    onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
    {privacy && <Pressable onPress={options} disabled={busy} accessibilityRole="button"
      style={{minHeight:44,justifyContent:"center"}}><Text style={{color:"#873451"}}>{labels[lang]||labels.en}</Text></Pressable>}
    {state===2 && width>=320 && ready && !busy && !failed &&
      <View style={{paddingTop:20,paddingBottom:4,borderTopWidth:1,borderColor:"#eadce0",alignItems:"center",width:"100%"}}>
        <BannerAd size={BannerAdSize.BANNER} unitId={unit}
          onAdFailedToLoad={e=>{ console.warn("AdMob banner",e); setFailed(true); }}/>
      </View>}
  </View>;
}
