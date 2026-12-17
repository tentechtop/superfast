package com.superfast.delivery;

import androidx.annotation.Nullable;
import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;
import java.util.Collections;

/** Lazy RN package; asking for metadata performs no journal or native-library IO. */
public final class SuperfastTaskJournalPackage extends BaseReactPackage {
  @Override
  public @Nullable NativeModule getModule(String name, ReactApplicationContext context) {
    return SuperfastTaskJournalModule.NAME.equals(name)
        ? new SuperfastTaskJournalModule(context) : null;
  }

  @Override
  public ReactModuleInfoProvider getReactModuleInfoProvider() {
    return () -> Collections.singletonMap(SuperfastTaskJournalModule.NAME,
        new ReactModuleInfo(SuperfastTaskJournalModule.NAME,
            "com.superfast.delivery.SuperfastTaskJournalModule", false, false, false, false));
  }
}
