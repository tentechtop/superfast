package com.superfast.walletcustody;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
public final class OwnerPublicTest {
  static int checks;
  static void check(boolean v) { ++checks; if (!v) throw new AssertionError("public owner check="+checks); }
  public static void main(String[] args) throws Exception {
    SecretBuffer b=new SecretBuffer();String publicText=" é e\u0301 𑼀 \u0000 ";
    for(int cp:publicText.codePoints().toArray())check(b.append(cp));
    byte[] raw=b.utf8();check(Arrays.equals(raw,publicText.getBytes(StandardCharsets.UTF_8)));Arrays.fill(raw,(byte)0);
    b.backspace();b.clear();b.draw((chars,n)->{check(n==0);for(char c:chars)if(c!=0)throw new AssertionError("uncleared");});
    check(!b.append(0xd800));check(!b.append(0x110000));check(b.append(0x1f680));b.backspace();check(b.utf8().length==0);
    b.replaceUtf8("0".getBytes(StandardCharsets.UTF_8));check(b.unsignedNumber(10,2147483647L)==0);
    b.replaceUtf8("2147483647".getBytes(StandardCharsets.UTF_8));check(b.unsignedNumber(10,2147483647L)==2147483647L);
    b.append('8');check(b.unsignedNumber(10,2147483647L)==-1);b.clear();
    CustodyOwnerState s=new CustodyOwnerState(7,false);
    check(!s.move(8,CustodyOwnerState.Phase.PREPARING,CustodyOwnerState.Phase.PREVIEW));
    check(s.move(7,CustodyOwnerState.Phase.PREPARING,CustodyOwnerState.Phase.PREVIEW));
    s.revoke();check(!s.move(7,CustodyOwnerState.Phase.PREVIEW,CustodyOwnerState.Phase.BACKUP));check(!s.active());
    CustodyOwnerState newer=new CustodyOwnerState(8,true);check(!newer.accepts(7,CustodyOwnerState.Phase.INPUT));
    VaultPublicationResult r=new VaultPublicationResult(new byte[16],new byte[121]);r.finish(VaultPublicationResult.packed(VaultPublicationResult.DURABLE,0));
    r.revokeOwner();check(r.outcome()==VaultPublicationResult.DURABLE_REVOKED&&r.durableObserved()&&r.publishedIdentity()==null&&r.requiresObservation());
    VaultPublicationResult unknown=new VaultPublicationResult(new byte[16],new byte[121]);unknown.finish(VaultPublicationResult.packed(VaultPublicationResult.UNKNOWN,VaultPublicationResult.WRITE_UNKNOWN));unknown.revokeOwner();check(unknown.outcome()==VaultPublicationResult.UNKNOWN&&unknown.requiresObservation());
    System.out.println("PASS public owner buffers/epoch/late-result: checks="+checks+"; not Android UI or human backup/auth proof");
  }
}
