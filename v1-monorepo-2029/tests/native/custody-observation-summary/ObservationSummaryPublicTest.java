package com.superfast.walletcustody;

import java.io.IOException;
import java.util.Arrays;

/** Synthetic public outer packets only. No Android/native/keys/auth calls. */
public final class ObservationSummaryPublicTest {
  private static int checks, groups;
  private static void ok(boolean value) { ++checks; if (!value) throw new AssertionError("public check " + checks); }
  private static void put(byte[] b, int at, long value, int size) {
    for (int i = 0; i < size; ++i) b[at + i] = (byte)(value >>> (8 * i));
  }
  private static byte[] packet(int code, int flags, int record, int cipher) {
    byte[] b = new byte[232]; byte[] magic = {'C','O','O','B','S','0','1'};
    System.arraycopy(magic, 0, b, 0, magic.length);
    put(b,8,code,4); put(b,12,flags,4); put(b,16,record,4); put(b,20,cipher,4); return b;
  }
  private static CustodyObservationSummary summary(byte[] b) throws IOException {
    return CustodyObservationSummary.from(new CustodyObservation.Snapshot(b));
  }
  private static void noAuthority(CustodyObservationSummary s) {
    ok(!s.authenticated); ok(!s.backupConfirmed); ok(!s.creationComplete); ok(!s.fresh); ok(!s.fundsAuthorized);
  }
  private static void invalid(byte[] b) {
    try { new CustodyObservation.Snapshot(b); throw new AssertionError("invalid packet accepted"); }
    catch (IOException expected) { ++checks; }
  }
  private static boolean detail(CustodyObservationSummary s, String line) { return s.details.contains(line); }

  public static void main(String[] args) throws Exception {
    byte[] empty = packet(0,32,0,0);
    CustodyObservationSummary none = summary(empty);
    ok(none.headline.equals("未发现本地创建记录")); ok(none.note.isEmpty()); ok(!none.needsReview); noAuthority(none); ++groups;

    byte[] record = packet(0,1|2|8|32|64|128|256,1,1);
    put(record,24,2,8); Arrays.fill(record,48,225,(byte)0x5a); // opaque intentionally not an inner record decoder.
    CustodyObservation.Snapshot snapshot = new CustodyObservation.Snapshot(record);
    byte[] opaque = snapshot.publicRecordBytes(); opaque[0] = 0; record[48] = 0;
    ok(snapshot.publicRecordBytes()[0] == 0x5a);
    CustodyObservationSummary known = CustodyObservationSummary.from(snapshot);
    ok(known.headline.equals("本地状态待核查")); ok(known.note.contains("未认证"));
    ok(detail(known,"密文状态：匹配（未认证）")); ok(detail(known,"记录序号：2")); noAuthority(known);
    try { known.details.add("mutable"); throw new AssertionError(); } catch (UnsupportedOperationException expected) { ++checks; } ++groups;

    for (byte[] b : new byte[][] {packet(0,0,4,0),packet(8,32,0,0),packet(12,0,0,0),packet(0,0,0,0)}) {
      CustodyObservationSummary s = summary(b); ok(s.needsReview); ok(!s.headline.equals(none.headline)); noAuthority(s);
    }
    ok(summary(packet(8,32,0,0)).headline.equals("读取失败")); ++groups;

    CustodyObservationSummary pending = summary(packet(0,1|2|4|16|32|256,2,4));
    ok(pending.needsReview); ok(detail(pending,"未完成记录写入：存在")); ok(detail(pending,"未完成密文写入：存在")); noAuthority(pending); ++groups;

    byte[] orphan = packet(0,32|256,0,0); put(orphan,32,Long.MAX_VALUE,8); put(orphan,40,4,8);
    CustodyObservationSummary unowned = summary(orphan);
    ok(unowned.headline.equals("发现未归属数据")); ok(detail(unowned,"未归属密钥：9223372036854775807"));
    ok(detail(unowned,"未归属文件：4")); noAuthority(unowned); ++groups;

    invalid(null); invalid(new byte[231]); invalid(new byte[233]);
    for (int at : new int[] {0,7,225,231}) { byte[] b=empty.clone(); b[at]=99; invalid(b); }
    for (int[] change : new int[][] {{8,17},{12,512},{16,5},{20,5}}) {byte[] b=empty.clone();put(b,change[0],change[1],4);invalid(b);}
    for (int at : new int[] {24,32,40}) {byte[] b=empty.clone();put(b,at,-1,8);invalid(b);}
    for (CustodyObservationSummary.Failure failure : CustodyObservationSummary.Failure.values()) {
      CustodyObservationSummary s=CustodyObservationSummary.failure(failure); ok(s.needsReview); noAuthority(s);
    } ++groups;

    CustodyObservationRequest r=new CustodyObservationRequest(); ok(r.begin()==0); r.setActive(true);
    long first=r.begin(); ok(first!=0); ok(r.begin()==0); ok(r.state().busy);
    ok(!r.complete(first+1,none)); ok(r.state().busy); ok(r.complete(first,known)); ok(!r.state().busy); ok(r.state().summary==known); ++groups;

    long second=r.begin(); r.setActive(false); ok(r.state().stale); ok(r.state().busy); ok(r.begin()==0);
    r.setActive(true); ok(r.begin()==0); ok(!r.complete(second,none)); ok(r.state().summary==known); ok(r.state().stale);
    long third=r.begin(); ok(third!=0&&third!=second); ok(!r.complete(second,none)); ok(r.state().busy);
    ok(r.complete(third,none)); ok(!r.state().stale); ok(r.state().summary==none); ++groups;

    long fourth=r.begin(); r.close(); r.close(); r.setActive(true); ok(r.state().closed); ok(!r.state().active);
    ok(r.state().busy); ok(r.state().stale); ok(!r.complete(fourth,known)); ok(!r.state().busy); ok(r.state().summary==none); ok(r.begin()==0); ++groups;

    CustodyObservationRequest late=new CustodyObservationRequest(); late.setActive(true); long token=late.begin();
    late.setActive(false); ok(!late.complete(token,known)); ok(late.state().summary==null);
    late.setActive(true); long next=late.begin(); ok(late.complete(next,null)); ok(late.state().summary.needsReview);
    noAuthority(late.state().summary); late.close(); ++groups;
    int originalGroups=groups, originalChecks=checks;
    for (byte[] b : new byte[][] {packet(0,32|128,0,0),packet(0,32|2,1,0),packet(0,32|4,0,0)}) {
      CustodyObservationSummary contradictory=summary(b);
      ok(contradictory.headline.equals("本地状态未知")); ok(contradictory.needsReview); noAuthority(contradictory);
    }
    byte[] positiveRevision=empty.clone();put(positiveRevision,24,1,8);
    CustodyObservationSummary contradiction=summary(positiveRevision);
    ok(contradiction.needsReview);ok(contradiction.headline.equals("本地状态未知"));ok(detail(contradiction,"记录序号：1"));++groups;

    byte[] partial=packet(8,1|2|8|32|64|128|256,1,1);put(partial,32,3,8);put(partial,24,2,8);
    CustodyObservationSummary partialFacts=summary(partial);
    ok(detail(partialFacts,"记录目录：存在"));ok(detail(partialFacts,"记录文件：存在"));ok(detail(partialFacts,"密文文件：存在"));
    ok(detail(partialFacts,"未完成记录写入：未确认"));ok(detail(partialFacts,"未完成密文写入：未确认"));
    ok(detail(partialFacts,"未归属密钥：3（已观察部分）"));ok(detail(partialFacts,"未归属文件：未确认"));
    ok(detail(partialFacts,"关联密钥：存在"));ok(detail(partialFacts,"记录序号：2"));noAuthority(partialFacts);
    CustodyObservationSummary interrupted=summary(packet(6,1|4|32|256,2,4));
    ok(detail(interrupted,"未完成记录写入：存在"));ok(detail(interrupted,"记录文件：未确认"));
    ok(detail(interrupted,"记录序号：未取得"));
    CustodyObservationSummary keyBeforeCipher=summary(packet(0,1|2|32|64|128|256,1,0));
    ok(keyBeforeCipher.headline.equals("本地状态待核查"));ok(detail(keyBeforeCipher,"关联密钥：存在"));noAuthority(keyBeforeCipher);++groups;

    CustodyObservationRequest undeliverable=new CustodyObservationRequest();undeliverable.setActive(true);long ut=undeliverable.begin();
    int[] resources={0,0};
    CustodyObservationRequest.Delivery cleanup=new CustodyObservationRequest.Delivery(undeliverable,()->++resources[0],()->++resources[1]);
    cleanup.guard(()->false);
    ok(undeliverable.state().closed);ok(!undeliverable.state().busy);ok(undeliverable.state().failed);ok(!undeliverable.state().active);
    ok(!undeliverable.complete(ut,known));undeliverable.setActive(true);ok(undeliverable.begin()==0);
    cleanup.fail();cleanup.close();cleanup.guard(()->{throw new AssertionError("closed attempt ran");});
    ok(resources[0]==1&&resources[1]==1);ok(!cleanup.cleanupFailed());++groups;

    for (boolean allocation : new boolean[] {false,true}) {
      CustodyObservationRequest fault=new CustodyObservationRequest();fault.setActive(true);long ft=fault.begin();int[] released={0,0};
      CustodyObservationRequest.Delivery disposer=new CustodyObservationRequest.Delivery(fault,()->++released[0],()->++released[1]);
      if (allocation) {
        OutOfMemoryError synthetic=new OutOfMemoryError("public synthetic allocation failure");
        try {disposer.guard(()->{throw synthetic;});throw new AssertionError();}catch(OutOfMemoryError expected){ok(expected==synthetic);}
      } else {
        IllegalStateException synthetic=new IllegalStateException("public synthetic post failure");
        try {disposer.guard(()->{throw synthetic;});throw new AssertionError();}catch(IllegalStateException expected){ok(expected==synthetic);}
      }
      ok(released[0]==1&&released[1]==1);ok(fault.state().closed&&!fault.state().busy&&fault.state().failed);
      ok(!fault.complete(ft,none));ok(fault.begin()==0);
    }++groups;

    CustodyObservationRequest cleanupFault=new CustodyObservationRequest();cleanupFault.setActive(true);cleanupFault.begin();int[] attempted={0,0};
    CustodyObservationRequest.Delivery failingCleanup=new CustodyObservationRequest.Delivery(cleanupFault,
        ()->{++attempted[0];throw new IllegalStateException("public cleanup failure");},
        ()->{++attempted[1];throw new AssertionError("public second cleanup failure");});
    failingCleanup.guard(()->false);ok(attempted[0]==1&&attempted[1]==1);ok(failingCleanup.cleanupFailed());
    ok(cleanupFault.state().closed&&!cleanupFault.state().busy);failingCleanup.close();ok(attempted[0]==1&&attempted[1]==1);++groups;

    CustodyObservationRequest delivered=new CustodyObservationRequest();delivered.setActive(true);long dt=delivered.begin();int[] normalCleanup={0,0};
    CustodyObservationRequest.Delivery normal=new CustodyObservationRequest.Delivery(delivered,()->++normalCleanup[0],()->++normalCleanup[1]);
    normal.guard(()->true);ok(delivered.state().busy);ok(normalCleanup[0]==0&&normalCleanup[1]==0);
    ok(delivered.complete(dt,known));ok(!delivered.state().failed);long queued=delivered.begin();normal.close();
    ok(delivered.state().closed&&!delivered.state().busy);ok(!delivered.state().failed);ok(normalCleanup[0]==1&&normalCleanup[1]==1);
    normal.guard(()->{throw new AssertionError("removed queued read ran");});ok(!delivered.complete(queued,none));
    normal.close();ok(delivered.state().summary==known);++groups;

    System.out.println("public observation summary/request: groups="+groups+" checks="+checks+"; no Android/native/auth execution");
    System.out.println("original="+originalGroups+"/"+originalChecks+" reused; added="+(groups-originalGroups)+"/"+(checks-originalChecks)+" public checks; synthetic failures are not Android/OOM runtime validation");
  }
}
