package com.superfast.aiaccess;
import java.io.*;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Public synthetic data only. Tests the exact production chunk reader. */
public final class ChunkedReaderPublicTest {
  private static int checks;
  private static void check(boolean value) { checks++; if (!value) throw new AssertionError("PUBLIC_READER_CHECK"); }
  private static String repeat(String text, int count) { StringBuilder b=new StringBuilder(); for(int i=0;i<count;i++)b.append(text); return b.toString(); }
  private static final class Cancelled extends RuntimeException { }
  public static void main(String[] args) throws Exception {
    String text="{\"data\":[],\"padding\":\""+repeat("public-汉🌐",350000)+"\"}";
    byte[] bytes=text.getBytes(StandardCharsets.UTF_8);
    check(bytes.length>1048576);
    int[] visits={0};
    check(ChunkedUtf8Reader.read(new ByteArrayInputStream(bytes),()->visits[0]++).equals(text));
    check(visits[0]>100);
    byte[] before=bytes.clone();
    InputStream shortReads=new ByteArrayInputStream(bytes) { @Override public synchronized int read(byte[] b,int o,int n){return super.read(b,o,Math.min(n,37));} };
    check(ChunkedUtf8Reader.read(shortReads,()->{}).equals(text));
    check(Arrays.equals(bytes,before));
    check(ChunkedUtf8Reader.read(new ByteArrayInputStream(new byte[0]),()->{}).isEmpty());
    for(byte[] bad:new byte[][]{{(byte)0xc0,(byte)0x80},{(byte)0xe2,(byte)0x82},{(byte)0xed,(byte)0xa0,(byte)0x80}}) {
      try {ChunkedUtf8Reader.read(new ByteArrayInputStream(bad),()->{});throw new AssertionError("UTF8_ACCEPTED");}
      catch(CharacterCodingException expected){checks++;}
    }
    int[] stage={0};
    try {ChunkedUtf8Reader.read(new ByteArrayInputStream(bytes),()->{if(++stage[0]==4)throw new Cancelled();});throw new AssertionError("CANCEL_IGNORED");}
    catch(Cancelled expected){checks++;}
    InputStream failed=new InputStream(){int left=20000; @Override public int read()throws IOException{if(--left<0)throw new IOException("PUBLIC_ONLY");return 97;}};
    try {ChunkedUtf8Reader.read(failed,()->{});throw new AssertionError("PARTIAL_RETURNED");}
    catch(IOException expected){checks++;}
    System.out.println("SUPERFAST_AI_CHUNK_READER:{\"checks\":"+checks+",\"bytes\":"+bytes.length+",\"publicOnly\":true}");
  }
}
