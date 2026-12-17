package com.superfastwallet

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.superfast.aiaccess.SuperfastAiAccessPackage
import com.superfast.aiaccess.WalletHttpProxy
import com.superfast.aiaccess.SuperfastSpeechPackage
import com.superfast.delivery.SuperfastTaskJournalPackage
import com.superfast.walletobservation.CustodyObservationPackage

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(SuperfastAiAccessPackage())
          add(SuperfastSpeechPackage())
          add(SuperfastTaskJournalPackage())
          add(CustodyObservationPackage())
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    WalletHttpProxy.install(this)
    loadReactNative(this)
  }
}
