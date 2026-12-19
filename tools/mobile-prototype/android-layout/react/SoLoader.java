package com.facebook.soloader;

import java.io.File;

/** Loads React Native's Yoga, built for this Mac by yoga.sh. Android's other libraries have no Mac build. */
public class SoLoader {
  public static boolean loadLibrary(String name){return loadLibrary(name,0);}
  public static boolean loadLibrary(String name,int flags){
    if(!name.equals("yoga")){System.err.println("source SoLoader skipped "+name);return false;}
    System.load(new File(".local/android-react/libyoga.dylib").getAbsolutePath());
    System.err.println("source SoLoader yoga");
    return true;
  }
}
